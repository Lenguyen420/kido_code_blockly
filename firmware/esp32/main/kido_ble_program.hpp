#pragma once

#include <array>
#include <cstddef>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string_view>

// One BLE characteristic value at the default 23-byte ATT MTU.
inline constexpr size_t kido_ble_text_limit = 20;

struct KidoBleMessage {
    std::array<char, kido_ble_text_limit> data{};
    size_t size = 0;
    std::string_view text() const { return {data.data(), size}; }
};

void kido_ble_start();
void kido_ble_disconnect();
bool kido_ble_connected();
bool kido_ble_receive(KidoBleMessage& message);
bool kido_ble_send(std::string_view text);

struct KidoBleValue {
    enum Type { text, number, pair } type = text;
    std::string_view name;
    double value = 0;
};

inline KidoBleValue kido_ble_value(std::string_view text) {
    const auto prefix = text.substr(0, 3);
    const auto pair = prefix == "~p:";
    if (!pair && prefix != "~n:") return {};
    const auto content = text.substr(3);
    const auto delimiter = pair ? content.find('=') : 0;
    if (pair && (delimiter == 0 || delimiter == std::string_view::npos)) return {};
    const auto raw = content.substr(pair ? delimiter + 1 : 0);
    if (raw.empty() || raw.size() > kido_ble_text_limit) return {};
    char buffer[kido_ble_text_limit + 1]{};
    raw.copy(buffer, raw.size());
    char* end = nullptr;
    const auto value = std::strtod(buffer, &end);
    if (end != buffer + raw.size() || !std::isfinite(value)) return {};
    return {pair ? KidoBleValue::pair : KidoBleValue::number, pair ? content.substr(0, delimiter) : std::string_view{}, value};
}

inline bool kido_ble_send_value(double value, std::string_view name = {}) {
    if (!std::isfinite(value) || name.size() > kido_ble_text_limit || name.find('=') != std::string_view::npos) return false;
    char buffer[kido_ble_text_limit + 1]{};
    const auto count = name.empty() ? std::snprintf(buffer, sizeof(buffer), "~n:%.8g", value)
        : std::snprintf(buffer, sizeof(buffer), "~p:%.*s=%.8g", static_cast<int>(name.size()), name.data(), value);
    return count > 0 && static_cast<size_t>(count) <= kido_ble_text_limit && kido_ble_send({buffer, static_cast<size_t>(count)});
}
