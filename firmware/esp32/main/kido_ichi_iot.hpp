#pragma once

#include <cstdint>
#include <atomic>
#include <string>
#include <string_view>

// Shared generator contract for the ESP-IDF project and its PlatformIO wrapper.
namespace kido_ichi_iot {

// NimBLE must never wait for Wi-Fi or MQTT teardown inside a GATT callback.
inline std::atomic<bool> ota_active{false};

enum class DataType { boolean, integer, floating, string };

struct Configuration {
    std::string ssid;
    std::string wifi_password;
    std::string broker_host;
    std::uint16_t broker_port = 0;
    std::string device_id;
    std::string device_token;
    std::string broker_ca_pem;
    std::string ntp_server = "pool.ntp.org";
    std::uint16_t heartbeat_seconds = 30;
    // Explicit opt-in for a test broker on a trusted local network.
    bool allow_plaintext = false;
};

// Read the board's provisioned configuration from encrypted NVS.
bool load_configuration(Configuration& config);

void connect_wifi();
void connect();
bool connected();
void update();
void disconnect();

void listen(std::uint8_t pin, DataType type);
bool take_connected();
// The callback reads the requested value until finish_received records the result.
bool take_received(std::uint8_t pin, DataType type);
void finish_received(bool applied = true);
// Optional feedback for handlers that apply a different value than requested.
void report_applied_boolean(bool value);
void report_applied_number(double value);
void report_applied_string(std::string_view value);

bool read_boolean(std::uint8_t pin);
double read_integer(std::uint8_t pin);
double read_float(std::uint8_t pin);
std::string_view read_string(std::uint8_t pin);

void publish_boolean(std::uint8_t pin, bool value);
// Reject non-finite, fractional and out-of-range values at the runtime boundary.
void publish_integer(std::uint8_t pin, double value);
void publish_float(std::uint8_t pin, double value);
void publish_string(std::uint8_t pin, std::string_view value);

}
