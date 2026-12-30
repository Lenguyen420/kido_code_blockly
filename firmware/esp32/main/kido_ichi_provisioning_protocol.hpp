#pragma once

#include <algorithm>
#include <array>
#include <cstring>
#include "kido_ichi_iot.hpp"

namespace kido_ichi_provisioning {
constexpr uint8_t begin = 0x70, chunk = 0x71, commit = 0x72, erase = 0x73, probe = 0x74;
constexpr size_t max_config = 8 + 32 + 64 + 41 + 253 + 256;
constexpr size_t chunk_size = 6;
constexpr int64_t timeout_us = 10'000'000;
enum Result : uint8_t { ok, invalid, busy, storage_unavailable, storage_error, credential_required };
enum StorageMode : uint8_t { unavailable, education, secure };

inline void clear_memory(void* memory, size_t size) {
    auto* bytes = static_cast<volatile uint8_t*>(memory);
    while (size--) *bytes++ = 0;
}

inline uint16_t u16(const uint8_t* bytes) {
    return bytes[0] | (static_cast<uint16_t>(bytes[1]) << 8);
}

inline bool same_broker(const kido_ichi_iot::Configuration& config, const kido_ichi_iot::Configuration& saved) {
    return saved.device_id == config.device_id && saved.broker_host == config.broker_host &&
           saved.broker_port == config.broker_port && saved.allow_plaintext == config.allow_plaintext;
}

inline bool decode(const uint8_t* data, size_t size, kido_ichi_iot::Configuration& config, bool allow_missing_token = false) {
    if (size < 8 || data[0] != 1 || data[1] > 1) return false;
    const size_t ssid = data[4], password = data[5], host = data[6], token = size - 8;
    constexpr size_t id = 41;
    const size_t prefix = ssid + password + host + id;
    if (data[7] != 0 || token < prefix || (!allow_missing_token && token == prefix) || token - prefix > 256 || !ssid || ssid > 32 ||
        password > 64 || !host || host > 253 || !u16(data + 2) || std::memchr(data + 8, 0, token)) return false;
    const auto* fields = reinterpret_cast<const char*>(data + 8);
    if (password && password < 8) return false;
    if (password == 64 && !std::all_of(fields + ssid, fields + ssid + password, [](char c) {
        return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    })) return false;
    const auto* device = fields + ssid + password;
    if (std::memcmp(device, "ichi-", 5) != 0) return false;
    for (size_t i = 5; i < id; ++i) {
        const char c = device[i];
        if (i == 13 || i == 18 || i == 23 || i == 28) { if (c != '-') return false; }
        else if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
    }
    const auto* broker = device + id;
    if (!std::all_of(broker, broker + host, [](char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
               c == '-' || c == '.' || c == ':';
    })) return false;
    config.ssid.assign(fields, ssid);
    config.wifi_password.assign(fields + ssid, password);
    config.device_id.assign(device, id);
    config.broker_host.assign(broker, host);
    config.device_token.assign(broker + host, token - prefix);
    config.broker_port = u16(data + 2);
    config.allow_plaintext = data[1] != 0;
    return true;
}

struct Transfer {
    std::array<uint8_t, max_config> bytes{};
    uint32_t owner = 0;
    int64_t expires = 0;
    size_t total = 0, received = 0;

    void reset() {
        clear_memory(bytes.data(), bytes.size());
        owner = expires = total = received = 0;
    }

    void expire(int64_t now) { if (total && now >= expires) reset(); }

    Result start(uint32_t source, size_t size, int64_t now) {
        if (total && owner != source) return busy;
        if (size < 8 || size > bytes.size()) return invalid;
        reset();
        owner = source;
        total = size;
        expires = now + timeout_us;
        return ok;
    }

    Result append(uint32_t source, size_t offset, const uint8_t* data, int64_t now, size_t available = chunk_size) {
        if (!total || owner != source || offset != received || offset >= total) return invalid;
        const auto length = std::min(available, total - received);
        std::memcpy(bytes.data() + offset, data, length);
        received += length;
        expires = now + timeout_us;
        return ok;
    }
};
}
