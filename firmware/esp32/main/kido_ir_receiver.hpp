#pragma once

#include <array>
#include "driver/rmt_rx.h"
#include "esp_attr.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "kido_nec.hpp"
#include "soc/soc_caps.h"

class KidoIrReceiver {
    struct Capture {
        const rmt_symbol_word_t* symbols;
        size_t count;
    };

    static constexpr const char* tag = "kido_ir";
    std::array<rmt_symbol_word_t, kido_nec::capture_symbols> symbols{};
    rmt_channel_handle_t channel = nullptr;
    QueueHandle_t captures = nullptr;
    QueueHandle_t commands = nullptr;
    SemaphoreHandle_t workerDone = nullptr;
    gpio_num_t pin = GPIO_NUM_NC;
    bool enabled = false;
    bool workerRunning = false;
    int code = -1;

    static bool IRAM_ATTR complete(rmt_channel_handle_t, const rmt_rx_done_event_data_t* result, void* context) {
        BaseType_t wake = pdFALSE;
        const Capture capture{result->received_symbols, result->num_symbols};
        xQueueSendFromISR(static_cast<QueueHandle_t>(context), &capture, &wake);
        return wake == pdTRUE;
    }

    bool report(esp_err_t status, const char* operation) const {
        if (status == ESP_OK) return true;
        ESP_LOGE(tag, "GPIO %d %s: %s", pin, operation, esp_err_to_name(status));
        return false;
    }

    esp_err_t arm() {
        rmt_receive_config_t config{};
        config.signal_range_min_ns = kido_nec::glitch_filter_ns;
        config.signal_range_max_ns = kido_nec::idle_timeout_ns;
        return rmt_receive(channel, symbols.data(), sizeof(symbols), &config);
    }

    void deliver(const kido_nec::Frame& frame, size_t count) {
        switch (frame.kind) {
            case kido_nec::Kind::command: {
                const int command = frame.command();
                ESP_LOGI(tag, "GPIO %d NEC raw=0x%08lX addr=0x%04X%s cmd=0x%02X",
                    pin, static_cast<unsigned long>(frame.raw), static_cast<unsigned>(frame.address()),
                    frame.extended() ? " (extended)" : "", static_cast<unsigned>(command));
                if (xQueueSend(commands, &command, 0) != pdTRUE) ESP_LOGW(tag, "GPIO %d command queue full", pin);
                break;
            }
            case kido_nec::Kind::repeat:
                // Match the reference receiver: holding a button must not repeat a toggle.
                ESP_LOGD(tag, "GPIO %d ignored NEC repeat", pin);
                break;
            case kido_nec::Kind::bad_command:
                ESP_LOGW(tag, "GPIO %d invalid NEC command inverse, raw=0x%08lX", pin, static_cast<unsigned long>(frame.raw));
                break;
            case kido_nec::Kind::invalid:
                ESP_LOGD(tag, "GPIO %d ignored %u RMT symbols", pin, static_cast<unsigned>(count));
                break;
        }
    }

    static void worker(void* context) {
        auto& receiver = *static_cast<KidoIrReceiver*>(context);
        bool armed = true;
        while (true) {
            Capture capture{};
            const bool ready = xQueueReceive(receiver.captures, &capture,
                armed ? portMAX_DELAY : pdMS_TO_TICKS(50) + 1) == pdTRUE;
            if (ready && !capture.symbols) break;
            // Decode before reusing the RMT buffer. Re-arm before logs or Blockly handlers run.
            const auto frame = ready ? kido_nec::decode(capture.symbols, capture.count) : kido_nec::Frame{};
            const auto status = receiver.arm();
            if (armed || status == ESP_OK) receiver.report(status, "RMT re-arm");
            armed = status == ESP_OK;
            if (ready) receiver.deliver(frame, capture.count);
        }
        xSemaphoreGive(receiver.workerDone);
        vTaskDelete(nullptr);
    }

    void end() {
        if (workerRunning) {
            const Capture stop{};
            xQueueOverwrite(captures, &stop);
            xSemaphoreTake(workerDone, portMAX_DELAY);
            workerRunning = false;
        }
        if (enabled) {
            report(rmt_disable(channel), "RMT disable");
            enabled = false;
        }
        if (channel) {
            report(rmt_del_channel(channel), "RMT delete");
            channel = nullptr;
        }
        if (workerDone) { vSemaphoreDelete(workerDone); workerDone = nullptr; }
        if (commands) { vQueueDelete(commands); commands = nullptr; }
        if (captures) { vQueueDelete(captures); captures = nullptr; }
        code = -1;
    }

public:
    KidoIrReceiver() = default;
    KidoIrReceiver(const KidoIrReceiver&) = delete;
    KidoIrReceiver& operator=(const KidoIrReceiver&) = delete;
    ~KidoIrReceiver() { end(); }

    bool begin(gpio_num_t gpio) {
        if (enabled) return gpio == pin;
        pin = gpio;
        captures = xQueueCreate(1, sizeof(Capture));
        commands = xQueueCreate(4, sizeof(int));
        workerDone = xSemaphoreCreateBinary();
        if (!captures || !commands || !workerDone) {
            report(ESP_ERR_NO_MEM, "RMT queues");
            end();
            return false;
        }

        rmt_rx_channel_config_t config{};
        config.gpio_num = pin;
        config.clk_src = RMT_CLK_SRC_DEFAULT;
        config.resolution_hz = kido_nec::resolution_hz;
        config.mem_block_symbols = SOC_RMT_MEM_WORDS_PER_CHANNEL;
        rmt_rx_event_callbacks_t callbacks{};
        callbacks.on_recv_done = complete;
        if (!report(rmt_new_rx_channel(&config, &channel), "RMT create") ||
            !report(rmt_rx_register_event_callbacks(channel, &callbacks, captures), "RMT callback") ||
            !report(rmt_enable(channel), "RMT enable")) {
            end();
            return false;
        }
        enabled = true;
        if (!report(arm(), "RMT initial receive") ||
            !report(xTaskCreate(worker, "kido_ir", 4096, this, 5, nullptr) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM, "RMT worker")) {
            end();
            return false;
        }
        workerRunning = true;
        ESP_LOGI(tag, "GPIO %d ready: RX %lu Hz, filter %lu ns, idle %lu ns", pin,
            static_cast<unsigned long>(kido_nec::resolution_hz), static_cast<unsigned long>(kido_nec::glitch_filter_ns),
            static_cast<unsigned long>(kido_nec::idle_timeout_ns));
        return true;
    }

    int get() {
        int command;
        if (commands && xQueueReceive(commands, &command, 0) == pdTRUE) code = command;
        return code;
    }
    void clear() { code = -1; }
};
