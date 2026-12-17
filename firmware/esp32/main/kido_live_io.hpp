#pragma once

#include <cstdint>
#include "driver/gpio.h"
#include "sdkconfig.h"

namespace kido_live {
enum Operation : uint8_t {
    begin = 1, heartbeat, stop, reset, input, output, write, read, adc, pwm, servo, motor,
};

constexpr bool available_pin(int pin) {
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

bool persistent_enabled();
int persistent_io(Operation operation, int pin, int value = 0, int reverse = 0);
void persistent_tone(int pin, int frequency);
} // namespace kido_live
