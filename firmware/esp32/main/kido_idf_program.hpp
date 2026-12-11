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

using std::max;
using std::min;

constexpr bool kido_available_pin(int pin) {
#if defined(CONFIG_IDF_TARGET_ESP32)
    return pin != 1 && pin != 3 && (pin < 6 || pin > 11);
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
    return pin != 43 && pin != 44 && (pin < 26 || pin > 37);
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
    return pin != 20 && pin != 21 && (pin < 12 || pin > 17);
#else
    return false;
#endif
}

template<int Pin, gpio_mode_t Mode>
void kido_mode() {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "GPIO cannot be used by this ESP32 program");
    static_assert(Mode == GPIO_MODE_INPUT || GPIO_IS_VALID_OUTPUT_GPIO(Pin), "GPIO does not support output");
    ESP_ERROR_CHECK(gpio_set_direction(static_cast<gpio_num_t>(Pin),
                                      Mode == GPIO_MODE_OUTPUT ? GPIO_MODE_INPUT_OUTPUT : Mode));
}

template<int Pin>
bool kido_read() {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_GPIO(Pin), "GPIO cannot be used by this ESP32 program");
    return gpio_get_level(static_cast<gpio_num_t>(Pin)) != 0;
}

template<int Pin>
double kido_light_percent() {
    struct LightInput {
        adc_oneshot_unit_handle_t handle{};
        adc_channel_t channel{};
        int last_raw = 4095;

        LightInput() {
            adc_unit_t unit{};
            ESP_ERROR_CHECK(adc_oneshot_io_to_channel(Pin, &unit, &channel));
            adc_oneshot_unit_init_cfg_t unit_config{};
            unit_config.unit_id = unit;
            unit_config.ulp_mode = ADC_ULP_MODE_DISABLE;
            ESP_ERROR_CHECK(adc_oneshot_new_unit(&unit_config, &handle));
            const adc_oneshot_chan_cfg_t channel_config{
                .atten = ADC_ATTEN_DB_12,
                .bitwidth = ADC_BITWIDTH_12,
            };
            ESP_ERROR_CHECK(adc_oneshot_config_channel(handle, channel, &channel_config));
        }
    };

    static LightInput input;
    int raw = 0;
    if (adc_oneshot_read(input.handle, input.channel, &raw) == ESP_OK) {
        input.last_raw = std::clamp(raw, 0, 4095);
    }
    return input.last_raw * 100.0 / 4095.0;
}

template<int Pin>
void kido_write(bool value) {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "GPIO does not support output");
    ESP_ERROR_CHECK(gpio_set_level(static_cast<gpio_num_t>(Pin), value));
    kido_mode<Pin, GPIO_MODE_OUTPUT>();
}

inline void kido_delay(double milliseconds) {
    if (!(milliseconds > 0)) return;
    const auto bounded = static_cast<uint64_t>(min(milliseconds, 86'400'000.0));
    const auto ticks = static_cast<TickType_t>((bounded * configTICK_RATE_HZ + 999) / 1000);
    vTaskDelay(max<TickType_t>(1, ticks));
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
