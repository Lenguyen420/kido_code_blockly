#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cstdlib>
#include "driver/ledc.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "kido_live_io.hpp"

namespace kido_live {
constexpr size_t request_size = 9, response_size = 3;
constexpr uint32_t usb_source = 0x10000;
constexpr int64_t lease_us = 2'500'000;
using Response = std::array<uint8_t, response_size>;
enum Status : uint8_t { ok, invalid, busy, expired, invalid_pin, hardware_error };
enum PinMode : uint8_t { unused, digital_input, digital_output, pulse_output, analog_input };
struct Pin { PinMode mode{}; int channel = -1; int timer = -1; bool output_level = false; };
constexpr const char* live_tag = "kido_live";

std::array<Pin, GPIO_NUM_MAX> pins{};
std::array<bool, LEDC_CHANNEL_MAX> channels{};
std::array<adc_oneshot_unit_handle_t, SOC_ADC_PERIPH_NUM> adc_units{};
std::array<bool, 3> timers{};
std::atomic<bool> boot_program_enabled{true};
StaticSemaphore_t mutex_state{};
SemaphoreHandle_t mutex;
uint32_t owner = 0, token = 0;
int64_t expires = 0;

struct Guard {
    Guard() { xSemaphoreTake(mutex, portMAX_DELAY); }
    ~Guard() { xSemaphoreGive(mutex); }
};

bool valid(int pin, bool needs_output = false) {
    return pin >= 0 && pin < GPIO_NUM_MAX && available_pin(pin) && GPIO_IS_VALID_GPIO(pin) &&
        (!needs_output || GPIO_IS_VALID_OUTPUT_GPIO(pin));
}

void detach(int pin) {
    auto& state = pins[pin];
    if (state.channel < 0) return;
    ledc_stop(LEDC_LOW_SPEED_MODE, static_cast<ledc_channel_t>(state.channel), 0);
    channels[state.channel] = false;
    state.channel = -1;
}

esp_err_t digital(int pin, PinMode mode, int value = 0) {
    const auto gpio = static_cast<gpio_num_t>(pin);
    if (pins[pin].mode == pulse_output || pins[pin].mode == analog_input) {
        detach(pin);
        const auto reset_status = gpio_reset_pin(gpio);
        if (reset_status != ESP_OK) return reset_status;
        gpio_pullup_dis(gpio);
    }
    if (mode == digital_output) {
        const auto status = gpio_set_level(gpio, value);
        if (status != ESP_OK) return status;
    }
    const auto result = gpio_set_direction(gpio, mode == digital_input ? GPIO_MODE_INPUT : GPIO_MODE_OUTPUT);
    if (result == ESP_OK) {
        pins[pin].mode = mode;
        pins[pin].output_level = mode == digital_output && value != 0;
    }
    return result;
}

void safe_outputs() {
    for (size_t pin = 0; pin < pins.size(); ++pin) {
        if (pins[pin].mode == digital_output || pins[pin].mode == pulse_output) digital(pin, digital_output, 0);
        pins[pin] = {};
    }
    for (auto& unit : adc_units) {
        if (unit && adc_oneshot_del_unit(unit) == ESP_OK) unit = nullptr;
    }
    token = 0;
    expires = 0;
}

esp_err_t analog(int pin, int& value) {
    if (pins[pin].mode == digital_output || pins[pin].mode == pulse_output) return ESP_ERR_INVALID_STATE;
    adc_unit_t unit{};
    adc_channel_t channel{};
    auto result = adc_oneshot_io_to_channel(pin, &unit, &channel);
    if (result != ESP_OK) return result;
    auto& handle = adc_units[unit];
    if (!handle) {
        adc_oneshot_unit_init_cfg_t config{};
        config.unit_id = unit;
        result = adc_oneshot_new_unit(&config, &handle);
        if (result != ESP_OK) return result;
    }
    if (pins[pin].mode != analog_input) {
        const adc_oneshot_chan_cfg_t config{.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
        result = adc_oneshot_config_channel(handle, channel, &config);
        if (result != ESP_OK) return result;
        pins[pin].mode = analog_input;
    }
    return adc_oneshot_read(handle, channel, &value);
}

esp_err_t pulse(int pin, bool is_servo, int hundredths, int frequency = 0) {
    constexpr int period = 1 << 13;
    const int index = frequency ? 2 : is_servo ? 1 : 0;
    const auto timer = static_cast<ledc_timer_t>(index);
    if (!timers[index]) {
        ledc_timer_config_t config{};
        config.speed_mode = LEDC_LOW_SPEED_MODE;
        config.duty_resolution = frequency ? LEDC_TIMER_8_BIT : LEDC_TIMER_13_BIT;
        config.timer_num = timer;
        config.freq_hz = frequency ? frequency : is_servo ? 50 : 1000;
        config.clk_cfg = LEDC_AUTO_CLK;
        const auto result = ledc_timer_config(&config);
        if (result != ESP_OK) return result;
        timers[index] = true;
    } else if (frequency) {
        const auto result = ledc_set_freq(LEDC_LOW_SPEED_MODE, timer, frequency);
        if (result != ESP_OK) return result;
    }
    const int duty = frequency ? 128 : is_servo ? (4500 + std::clamp(hundredths, 0, 18000)) * period / 180000
                              : std::clamp(hundredths, 0, 10000) * (period - 1) / 10000;
    auto& state = pins[pin];
    if (state.channel >= 0 && state.timer != index) {
        const auto result = digital(pin, digital_output, 0);
        if (result != ESP_OK) return result;
    }
    if (state.channel < 0) {
        const auto free = std::find(channels.begin(), channels.end(), false);
        if (free == channels.end()) return ESP_ERR_NO_MEM;
        const auto channel = static_cast<ledc_channel_t>(free - channels.begin());
        ledc_channel_config_t config{};
        config.gpio_num = pin;
        config.speed_mode = LEDC_LOW_SPEED_MODE;
        config.channel = channel;
        config.timer_sel = timer;
        config.duty = duty;
        auto result = ledc_channel_config(&config);
        if (result == ESP_OK) result = gpio_input_enable(static_cast<gpio_num_t>(pin));
        if (result != ESP_OK) {
            ledc_stop(LEDC_LOW_SPEED_MODE, channel, 0);
            digital(pin, digital_output, 0);
            return result;
        }
        state = {pulse_output, channel, index};
        *free = true;
        return ESP_OK;
    }
    return ledc_set_duty_and_update(LEDC_LOW_SPEED_MODE, static_cast<ledc_channel_t>(state.channel), duty, 0);
}

Status execute_io(Operation operation, int pin, int value, int reverse, int& result) {
    const bool needs_output = operation == output || operation == write || operation == pwm || operation == servo || operation == motor;
    if (!valid(pin, needs_output) || (operation == motor && (!valid(reverse, true) || pin == reverse))) return invalid_pin;
    esp_err_t status = ESP_OK;
    switch (operation) {
        case input: status = digital(pin, digital_input); break;
        case output: status = digital(pin, digital_output); break;
        case write:
            status = pins[pin].mode == digital_input ? ESP_ERR_INVALID_STATE : digital(pin, digital_output, value != 0);
            break;
        case read:
            if (pins[pin].mode == digital_output) {
                // gpio_get_level reads the input buffer, not the OUTPUT latch.
                result = pins[pin].output_level;
            } else {
                if (pins[pin].mode == unused || pins[pin].mode == analog_input) status = digital(pin, digital_input);
                if (status == ESP_OK) result = gpio_get_level(static_cast<gpio_num_t>(pin));
            }
            break;
        case adc: status = analog(pin, result); break;
        case pwm: case servo:
            status = pins[pin].mode == digital_input ? ESP_ERR_INVALID_STATE : pulse(pin, operation == servo, value);
            break;
        case motor: {
            if (pins[pin].mode == digital_input || pins[reverse].mode == digital_input) return hardware_error;
            const int active = value < 0 ? reverse : pin;
            const int inactive = value < 0 ? pin : reverse;
            status = digital(inactive, digital_output, 0);
            if (status == ESP_OK) status = value ? pulse(active, false, std::abs(value)) : digital(active, digital_output, 0);
            if (status != ESP_OK) {
                digital(pin, digital_output, 0);
                digital(reverse, digital_output, 0);
            }
            break;
        }
        default: return invalid;
    }
    return status == ESP_OK ? ok : hardware_error;
}

void initialize() { mutex = xSemaphoreCreateMutexStatic(&mutex_state); }

bool persistent_enabled() { return boot_program_enabled.load(); }

void stop_persistent(const char* reason) {
    if (boot_program_enabled.exchange(false)) ESP_LOGI(live_tag, "Standalone Blockly stopped: %s", reason);
}

int persistent_io(Operation operation, int pin, int value, int reverse) {
    const Guard guard;
    int result = 0;
    if (persistent_enabled()) {
        const auto status = execute_io(operation, pin, value, reverse, result);
        if (status != ok) ESP_LOGW(live_tag, "Standalone GPIO %d operation %u failed: %u", pin, operation, status);
        else if (operation == output || operation == write) ESP_LOGD(live_tag, "GPIO %d OUTPUT=%d", pin, pins[pin].output_level);
    }
    return result;
}

void persistent_tone(int pin, int frequency) {
    const Guard guard;
    if (!persistent_enabled() || !valid(pin, true)) return;
    if (frequency <= 0 || pulse(pin, false, 0, std::clamp(frequency, 30, 5000)) != ESP_OK) {
        digital(pin, digital_output, 0);
    }
}

void disconnected(uint32_t source) {
    const Guard guard;
    if (token && owner == source) safe_outputs();
}

void watchdog(void*) {
    while (true) {
        {
            const Guard guard;
            if (token && esp_timer_get_time() >= expires) safe_outputs();
        }
        vTaskDelay(pdMS_TO_TICKS(25) + 1);
    }
}

Response command(uint32_t source, const uint8_t* request) {
    const auto operation = static_cast<Operation>(request[0]);
    const uint32_t requested = uint32_t(request[1]) | (uint32_t(request[2]) << 8) |
        (uint32_t(request[3]) << 16) | (uint32_t(request[4]) << 24);
    const int value = static_cast<int16_t>(request[7] | (uint16_t(request[8]) << 8));
    const Guard guard;
    const auto now = esp_timer_get_time();
    if (token && now >= expires) safe_outputs();
    if (token && (source != owner || requested != token)) return {busy};
    if (operation == begin) {
        if (!requested) return {invalid};
        if (!token) {
            stop_persistent("live session");
            safe_outputs();
            owner = source;
            token = requested;
        }
    } else if (operation == stop || operation == reset) {
        if (token || requested == 0) {
            stop_persistent(operation == stop ? "stop command" : "reset command");
            safe_outputs();
        }
        return {ok};
    } else if (!token) return {expired};
    expires = now + lease_us;
    if (operation == begin || operation == heartbeat) return {ok};
    int result = 0;
    const auto status = execute_io(operation, request[5], value, request[6], result);
    if (status != ok) safe_outputs();
    return {status, static_cast<uint8_t>(result & 0xff), static_cast<uint8_t>(result >> 8)};
}
} // namespace kido_live
