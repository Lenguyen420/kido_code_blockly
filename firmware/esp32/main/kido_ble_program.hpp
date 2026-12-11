#pragma once

#include <array>
#include <cstddef>
#include <string_view>

// One BLE characteristic value at the default 23-byte ATT MTU.
inline constexpr size_t kido_ble_text_limit = 20;

struct KidoBleMessage {
    std::array<char, kido_ble_text_limit> data{};
    size_t size = 0;
    std::string_view text() const { return {data.data(), size}; }
};

void kido_ble_start();
bool kido_ble_connected();
bool kido_ble_receive(KidoBleMessage& message);
bool kido_ble_send(std::string_view text);
