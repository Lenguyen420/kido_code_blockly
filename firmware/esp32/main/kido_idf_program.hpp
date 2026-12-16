#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <limits>
#include <string_view>

#include "driver/gpio.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"
#include "kido_ble_program.hpp"
#include "kido_live_io.hpp"

using std::max;
using std::min;

constexpr bool kido_available_pin(int pin) {
    return kido_live::available_pin(pin);
}

template<int Pin, gpio_mode_t Mode>
void kido_mode() {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "GPIO cannot be used by this ESP32 program");
    static_assert(Mode == GPIO_MODE_INPUT || GPIO_IS_VALID_OUTPUT_GPIO(Pin), "GPIO does not support output");
    kido_live::persistent_io(Mode == GPIO_MODE_INPUT ? kido_live::input : kido_live::output, Pin);
}

template<int Pin>
bool kido_read() {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "GPIO cannot be used by this ESP32 program");
    return kido_live::persistent_io(kido_live::read, Pin) != 0;
}

template<int Pin>
double kido_adc_read() {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "GPIO cannot be used by this ESP32 program");
    return kido_live::persistent_io(kido_live::adc, Pin);
}

template<int Pin>
double kido_light_percent() { return kido_adc_read<Pin>() * 100.0 / 4095.0; }

template<int Pin>
void kido_write(bool value) {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "GPIO does not support output");
    kido_live::persistent_io(kido_live::write, Pin, value);
}

template<int Pin, kido_live::Operation Operation, int Reverse = Pin>
void kido_signal(double value) {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "GPIO does not support output");
    static_assert(Operation != kido_live::motor || (Pin != Reverse && kido_available_pin(Reverse) && GPIO_IS_VALID_OUTPUT_GPIO(Reverse)),
                  "Motor requires two different output GPIOs");
    if (!std::isfinite(value)) return;
    constexpr int lower = Operation == kido_live::motor ? -100 : 0;
    constexpr int upper = Operation == kido_live::servo ? 180 : 100;
    kido_live::persistent_io(Operation, Pin, std::lround(std::clamp(value, double(lower), double(upper)) * 100), Reverse);
}

inline void kido_delay(double milliseconds) {
    if (!(milliseconds > 0)) return;
    const auto bounded = static_cast<uint64_t>(min(milliseconds, 86'400'000.0));
    auto ticks = max<TickType_t>(1, static_cast<TickType_t>((bounded * configTICK_RATE_HZ + 999) / 1000));
    const auto interval = pdMS_TO_TICKS(25) + 1;
    while (ticks && kido_live::persistent_enabled()) {
        const auto sleep = min(ticks, interval);
        vTaskDelay(sleep);
        ticks -= sleep;
    }
}

inline int kido_repeat_count(double count) {
    if (!(count > 0)) return 0;
    return static_cast<int>(min(count, static_cast<double>(std::numeric_limits<int>::max())));
}

inline void kido_log(bool value) { std::puts(value ? "true" : "false"); }
inline void kido_log(double value) { std::printf("%g\n", value); }
inline void kido_log(std::string_view value) {
    std::fwrite(value.data(), 1, value.size(), stdout);
    std::putchar('\n');
}
