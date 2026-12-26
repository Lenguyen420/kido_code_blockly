#include <cassert>
#include <vector>
#include "kido_ichi_provisioning_protocol.hpp"

int main() {
    using namespace kido_ichi_provisioning;
    const std::string fields = "Home" "test-wifi" "ichi-12345678-1234-1234-1234-123456789abc" "broker.example" "test-token";
    std::vector<uint8_t> payload{1, 0, 180, 34, 4, 9, 14, 0};
    payload.insert(payload.end(), fields.begin(), fields.end());
    Transfer incoming;
    assert(incoming.start(3, max_config + 1, 0) == invalid);
    assert(incoming.start(3, payload.size(), 0) == ok);
    assert(incoming.start(4, payload.size(), 0) == busy);
    assert(incoming.append(4, 0, payload.data(), 0) == invalid);
    assert(incoming.append(3, 6, payload.data(), 0) == invalid);
    for (size_t offset = 0; offset < payload.size(); offset += chunk_size) {
        assert(incoming.append(3, offset, payload.data() + offset, offset) == ok);
    }
    kido_ichi_iot::Configuration config;
    assert(incoming.received == payload.size());
    assert(decode(incoming.bytes.data(), incoming.total, config));
    assert(config.ssid == "Home" && config.wifi_password == "test-wifi" && config.broker_port == 8884);
    assert(config.broker_host == "broker.example" && config.device_token == "test-token" && !config.allow_plaintext);
    kido_ichi_iot::Configuration wifi_update;
    const auto without_token = incoming.total - config.device_token.size();
    assert(!decode(incoming.bytes.data(), without_token, wifi_update));
    assert(decode(incoming.bytes.data(), without_token, wifi_update, true));
    assert(wifi_update.device_token.empty() && same_broker(wifi_update, config));
    wifi_update.allow_plaintext = true;
    assert(!same_broker(wifi_update, config));
    wifi_update.allow_plaintext = false;
    wifi_update.device_id = "another-device";
    assert(!same_broker(wifi_update, config));
    assert(!decode(incoming.bytes.data(), 9, config));
    incoming.bytes[6] = 250;
    assert(!decode(incoming.bytes.data(), incoming.total, config));
    incoming.expire(2 * timeout_us);
    assert(incoming.total == 0 && incoming.received == 0);
    assert(std::all_of(incoming.bytes.begin(), incoming.bytes.end(), [](uint8_t byte) { return byte == 0; }));
}
