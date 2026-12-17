#pragma once

#include <array>
#include <atomic>
#include <cstdio>
#include "driver/i2c_master.h"
#include "driver/rmt_rx.h"
#include "kido_rgb_strip.hpp"

template<int Pin>
class KidoHomebitRgb {
    KidoRgbStrip<Pin, 4> strip;
    std::array<uint32_t, 4> pixels{};
public:
    bool begin() { return strip.begin(); }
    void show(int pixel, uint32_t color) {
        if (!pixel) pixels.fill(color);
        else if (pixel >= 1 && pixel <= 4) pixels[pixel - 1] = color;
        strip.show(pixels);
    }
};

template<int Sda, int Scl, int LcdAddress>
class KidoHomebitI2c {
    static_assert(kido_available_pin(Sda) && kido_available_pin(Scl) && GPIO_IS_VALID_OUTPUT_GPIO(Sda) &&
                  GPIO_IS_VALID_OUTPUT_GPIO(Scl) && Sda != Scl, "Choose two available I2C GPIOs for HOME:BIT");
    i2c_master_bus_handle_t bus = nullptr;
    i2c_master_dev_handle_t dht = nullptr;
    i2c_master_dev_handle_t lcd = nullptr;
    bool lit = true;
    double temperature = std::numeric_limits<double>::quiet_NaN();
    double humidity = std::numeric_limits<double>::quiet_NaN();

    bool add(uint16_t address, i2c_master_dev_handle_t& handle) {
        if (i2c_master_probe(bus, address, 50) != ESP_OK) return false;
        i2c_device_config_t config{};
        config.dev_addr_length = I2C_ADDR_BIT_LEN_7;
        config.device_address = address;
        config.scl_speed_hz = 100000;
        return i2c_master_bus_add_device(bus, &config, &handle) == ESP_OK;
    }

    static uint8_t crc(const std::array<uint8_t, 7>& data) {
        uint8_t value = 0xff;
        for (unsigned i = 0; i < data.size() - 1; ++i) {
            value ^= data[i];
            for (int bit = 0; bit < 8; ++bit) value = (value & 0x80) ? (value << 1) ^ 0x31 : value << 1;
        }
        return value;
    }

    void write_lcd(uint8_t value, bool character = false, bool nibble_only = false) {
        const uint8_t control = (lit ? 0x08 : 0) | (character ? 1 : 0);
        const uint8_t high = (value & 0xf0) | control;
        const uint8_t low = (value << 4) | control;
        const uint8_t pulse[] = {uint8_t(high | 4), high, uint8_t(low | 4), low};
        if (lcd) i2c_master_transmit(lcd, pulse, nibble_only ? 2 : 4, 50);
    }

    void initialize_lcd() {
        kido_delay(50);
        for (int i = 0; i < 3; ++i) {
            write_lcd(0x30, false, true);
            kido_delay(5);
        }
        write_lcd(0x20, false, true);
        write_lcd(0x28);
        write_lcd(0x0c);
        write_lcd(0x06);
        clear();
    }

public:
    KidoHomebitI2c() = default;
    KidoHomebitI2c(const KidoHomebitI2c&) = delete;
    KidoHomebitI2c& operator=(const KidoHomebitI2c&) = delete;
    ~KidoHomebitI2c() {
        if (lcd) i2c_master_bus_rm_device(lcd);
        if (dht) i2c_master_bus_rm_device(dht);
        if (bus) i2c_del_master_bus(bus);
    }

    bool begin(bool needDht, bool needLcd) {
        i2c_master_bus_config_t config{};
        config.i2c_port = I2C_NUM_0;
        config.sda_io_num = static_cast<gpio_num_t>(Sda);
        config.scl_io_num = static_cast<gpio_num_t>(Scl);
        config.clk_source = I2C_CLK_SRC_DEFAULT;
        config.glitch_ignore_cnt = 7;
        config.flags.enable_internal_pullup = true;
        if (i2c_new_master_bus(&config, &bus) != ESP_OK) return false;
        kido_delay(100);
        if (needDht && !add(0x38, dht)) return false;
        if (needLcd) {
            if (!add(LcdAddress, lcd)) return false;
            initialize_lcd();
        }
        return true;
    }

    void measure() {
        const uint8_t trigger[] = {0xac, 0x33, 0};
        if (!dht || i2c_master_transmit(dht, trigger, sizeof(trigger), 50) != ESP_OK) return;
        kido_delay(80);
        std::array<uint8_t, 7> data{};
        for (int retry = 0; retry < 4 && kido_live::persistent_enabled(); ++retry) {
            if (i2c_master_receive(dht, data.data(), data.size(), 50) != ESP_OK) return;
            if (data[0] & 0x80) { kido_delay(10); continue; }
            if ((data[0] & 0x08) == 0 || crc(data) != data.back()) return;
            const uint32_t rh = (data[1] << 12) | (data[2] << 4) | (data[3] >> 4);
            const uint32_t t = ((data[3] & 0xf) << 16) | (data[4] << 8) | data[5];
            humidity = rh * (100.0 / 1048576.0);
            temperature = t * (200.0 / 1048576.0) - 50.0;
            return;
        }
    }
    double read_temperature() const { return temperature; }
    double read_humidity() const { return humidity; }
    void clear() { write_lcd(0x01); kido_delay(5); }
    void backlight(bool on) {
        lit = on;
        const uint8_t control = on ? 8 : 0;
        if (lcd) i2c_master_transmit(lcd, &control, 1, 50);
    }
    void display(double x, double y, std::string_view text) {
        int column = static_cast<int>(fmax(0, fmin(15, x)));
        int row = static_cast<int>(fmax(0, fmin(1, y)));
        write_lcd(0x80 | row * 0x40 | column);
        for (const unsigned char value : text.substr(0, 64)) {
            if (!kido_live::persistent_enabled()) return;
            if ((value & 0xc0) == 0x80) continue;
            if (value != '\n') write_lcd(value < 0x80 ? value : '?', true);
            if (value == '\n' || ++column == 16) {
                if (row == 1) return;
                row = 1;
                column = 0;
                write_lcd(0xc0);
            }
        }
    }
    void display(double x, double y, double value) {
        char buffer[32]{};
        std::snprintf(buffer, sizeof(buffer), "%.8g", value);
        display(x, y, std::string_view(buffer));
    }
    void display(double x, double y, bool value) { display(x, y, std::string_view(value ? "true" : "false")); }
};

template<int Pin>
class KidoHomebitIr {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "Choose a valid input GPIO for HOME:BIT infrared");
    std::array<rmt_symbol_word_t, 48> symbols{};
    std::atomic<size_t> received{0};
    rmt_channel_handle_t channel = nullptr;
    bool enabled = false;
    int code = -1;
    int previousCode = -1;
    int64_t previousAt = 0;

    static bool complete(rmt_channel_handle_t, const rmt_rx_done_event_data_t* result, void* data) {
        static_cast<KidoHomebitIr*>(data)->received.store(result->num_symbols + 1);
        return false;
    }

    bool arm() {
        rmt_receive_config_t capture{};
        capture.signal_range_min_ns = 100000;
        capture.signal_range_max_ns = 12000000;
        return rmt_receive(channel, symbols.data(), sizeof(symbols), &capture) == ESP_OK;
    }

    void poll() {
        const auto completion = received.exchange(0);
        if (!completion) return;
        const auto size = completion - 1;
        const auto start = symbols[0];
        if (size && !start.level0 && start.level1 && start.duration0 >= 8000 && start.duration0 <= 10000) {
            if (size >= 33 && start.duration1 >= 3500 && start.duration1 <= 5500) {
                uint32_t frame = 0;
                bool valid = true;
                for (unsigned bit = 0; bit < 32; ++bit) {
                    const auto pulse = symbols[bit + 1];
                    if (pulse.level0 || !pulse.level1 || pulse.duration0 < 300 || pulse.duration0 > 850 ||
                        pulse.duration1 < 300 || pulse.duration1 > 2200) { valid = false; break; }
                    if (pulse.duration1 > 1100) frame |= uint32_t(1) << bit;
                }
                const auto command = (frame >> 16) & 0xff;
                if (valid && (command ^ (frame >> 24)) == 0xff) {
                    code = previousCode = command;
                    previousAt = esp_timer_get_time();
                }
            } else if (start.duration1 >= 1800 && start.duration1 <= 2800 && esp_timer_get_time() - previousAt < 200000) {
                code = previousCode;
                previousAt = esp_timer_get_time();
            }
        }
        arm();
    }

public:
    ~KidoHomebitIr() {
        if (enabled) rmt_disable(channel);
        if (channel) rmt_del_channel(channel);
    }
    bool begin() {
        rmt_rx_channel_config_t config{};
        config.gpio_num = static_cast<gpio_num_t>(Pin);
        config.clk_src = RMT_CLK_SRC_DEFAULT;
        config.resolution_hz = 1000000;
        config.mem_block_symbols = SOC_RMT_MEM_WORDS_PER_CHANNEL;
        if (rmt_new_rx_channel(&config, &channel) != ESP_OK) return false;
        rmt_rx_event_callbacks_t callbacks{};
        callbacks.on_recv_done = complete;
        enabled = rmt_rx_register_event_callbacks(channel, &callbacks, this) == ESP_OK && rmt_enable(channel) == ESP_OK;
        return enabled && arm();
    }
    int get() { poll(); return code; }
    void clear() { code = -1; }
};
