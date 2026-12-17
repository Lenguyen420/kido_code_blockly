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
#include "esp_timer.h"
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
struct KidoButton {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "Button requires a GPIO with internal pull-up");
    bool pressed = false;
    bool sampled = false;
    bool pending = false;
    int count = 0;
    int64_t changed_at = 0;

    void begin() {
        kido_mode<Pin, GPIO_MODE_INPUT>();
        gpio_set_pull_mode(static_cast<gpio_num_t>(Pin), GPIO_PULLUP_ONLY);
    }

    bool poll() {
        const bool raw = !kido_read<Pin>();
        const auto now = esp_timer_get_time();
        if (raw != sampled) {
            sampled = raw;
            changed_at = now;
        }
        if (now - changed_at < 20000 || raw == pressed) return false;
        pressed = raw;
        if (pressed) {
            pending = true;
            if (count < std::numeric_limits<int>::max()) ++count;
        }
        return pressed;
    }

    bool down() { poll(); return pressed; }
    double take() { poll(); const auto value = count; count = 0; return value; }
    bool take_press() { poll(); const auto value = pending; pending = false; return value; }
};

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

template<int Pin>
void kido_play_tone(double frequency, double duration) {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "Buzzer requires an output GPIO");
    if (frequency > 0) kido_live::persistent_tone(Pin, static_cast<int>(std::clamp(frequency, 30.0, 5000.0)));
    kido_delay(std::clamp(duration, 1.0, 1000.0));
    kido_live::persistent_tone(Pin, 0);
}

inline double kido_note_hz(std::string_view note) {
    constexpr int tones[] = {9, 11, 0, 2, 4, 5, 7};
    if (note.size() != 2 && (note.size() != 3 || note[1] != '#')) return 0;
    const auto letter = note[0] >= 'a' && note[0] <= 'g' ? note[0] - 'a' : note[0] - 'A';
    if (letter < 0 || letter > 6 || note.back() < '2' || note.back() > '7') return 0;
    const auto midi = (note.back() - '0' + 1) * 12 + tones[letter] + (note.size() == 3);
    return 440.0 * std::pow(2.0, (midi - 69) / 12.0);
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
