#include "sdkconfig.h"

#if defined(CONFIG_MQTT_PROTOCOL_5)

#include "kido_ichi_iot_protocol.hpp"

#include <atomic>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <memory>
#include <mutex>
#include <type_traits>
#include <sys/time.h>

#include "cJSON.h"
#include "esp_crt_bundle.h"
#include "esp_event.h"
#include "esp_idf_version.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#if ESP_IDF_VERSION_MAJOR >= 6
#include "psa/crypto.h"
#else
#include "mbedtls/sha256.h"
#endif
#include "mqtt_client.h"
#include "kido_live_io.hpp"

namespace kido_ichi_iot {


namespace {
using namespace protocol;
using Json = std::unique_ptr<cJSON, decltype(&cJSON_Delete)>;
constexpr char tag[] = "ichi_iot";
constexpr Millis network_timeout = 10000;
constexpr Millis sntp_timeout = 12000;
constexpr Millis minimum_wall_time = 1704067200000LL;
constexpr char fallback_ntp_server[] = "162.159.200.1";  // Cloudflare NTP over IPv4.
constexpr std::size_t command_size = 2048;

Millis monotonic() { return esp_timer_get_time() / 1000; }
Millis wall_time() {
    timeval value{};
    gettimeofday(&value, nullptr);
    return value.tv_sec * 1000LL + value.tv_usec / 1000;
}

std::string hex(const std::uint8_t* bytes, std::size_t size) {
    constexpr char digits[] = "0123456789abcdef";
    std::string result(size * 2, '0');
    for (std::size_t i = 0; i < size; ++i) {
        result[i * 2] = digits[bytes[i] >> 4];
        result[i * 2 + 1] = digits[bytes[i] & 15];
    }
    return result;
}

std::string uuid() {
    std::uint8_t bytes[16]{};
    esp_fill_random(bytes, sizeof(bytes));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    auto id = hex(bytes, sizeof(bytes));
    for (const auto index : {20, 16, 12, 8}) id.insert(index, 1, '-');
    return id;
}

bool sha256(std::string_view input, std::uint8_t (&bytes)[32]) {
#if ESP_IDF_VERSION_MAJOR >= 6
    std::size_t written = 0;
    return psa_crypto_init() == PSA_SUCCESS &&
        psa_hash_compute(PSA_ALG_SHA_256, reinterpret_cast<const std::uint8_t*>(input.data()), input.size(), bytes, sizeof(bytes), &written) == PSA_SUCCESS && written == sizeof(bytes);
#else
    return mbedtls_sha256(reinterpret_cast<const unsigned char*>(input.data()), input.size(), bytes, 0) == 0;
#endif
}

std::string credential_version(std::string_view token) {
    std::uint8_t bytes[32]{};
    if (!sha256(token, bytes)) return {};
    const auto input = "ichi-presence:sha256:" + hex(bytes, sizeof(bytes));
    if (!sha256(input, bytes)) return {};
    return hex(bytes, sizeof(bytes));
}

std::string utc(Millis time) {
    const std::time_t seconds = time / 1000;
    std::tm parts{};
    if (!gmtime_r(&seconds, &parts)) return {};
    char date[32]{}, result[40]{};
    if (!std::strftime(date, sizeof(date), "%Y-%m-%dT%H:%M:%S", &parts)) return {};
    std::snprintf(result, sizeof(result), "%s.%03uZ", date, static_cast<unsigned>(time % 1000));
    return result;
}

bool valid_configuration(const Configuration& config) {
    const auto valid_host = [](const std::string& host) {
        return !host.empty() && host.size() <= 253 && std::none_of(host.begin(), host.end(), [](unsigned char c) {
            return c <= ' ' || c == '/' || c == '@' || c == '?' || c == '#' || c == '\\';
        });
    };
    if (config.device_id.size() != 41 || config.device_id.compare(0, 5, "ichi-") != 0 ||
        config.device_token.empty() || config.device_token.size() > 256 || !valid_host(config.broker_host) ||
        !valid_host(config.ntp_server) || config.ssid.empty() || config.ssid.size() > 32 || config.wifi_password.size() > 64 ||
        config.heartbeat_seconds == 0 || config.heartbeat_seconds > 300) return false;
    for (std::size_t i = 5; i < config.device_id.size(); ++i) {
        const char c = config.device_id[i];
        if (i == 13 || i == 18 || i == 23 || i == 28) { if (c != '-') return false; }
        else if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
    }
    return config.device_token.find('\0') == std::string::npos && config.ssid.find('\0') == std::string::npos &&
        config.wifi_password.find('\0') == std::string::npos;
}

std::string wire(const cJSON* json) {
    std::unique_ptr<char, decltype(&cJSON_free)> buffer(cJSON_PrintUnformatted(json), cJSON_free);
    return buffer ? buffer.get() : "";
}

bool add_value(cJSON* json, const Value& value) {
    if (auto boolean = std::get_if<bool>(&value)) return cJSON_AddBoolToObject(json, "value", *boolean) != nullptr;
    if (auto number = std::get_if<double>(&value)) return cJSON_AddNumberToObject(json, "value", *number) != nullptr;
    return cJSON_AddStringToObject(json, "value", std::get<std::string>(value).c_str()) != nullptr;
}

std::optional<Command> parse_command(const std::string& payload) {
    if (!flat_payload(payload)) return {};
    const Json json(cJSON_ParseWithLengthOpts(payload.c_str(), payload.size() + 1, nullptr, true), cJSON_Delete);
    if (!cJSON_IsObject(json.get()) || cJSON_GetArraySize(json.get()) != 4) return {};
    const auto field = [&](const char* key) { return cJSON_GetObjectItemCaseSensitive(json.get(), key); };
    const auto id = cJSON_GetStringValue(field("commandId"));
    const auto pin_text = cJSON_GetStringValue(field("virtualPin"));
    const auto expiry_text = cJSON_GetStringValue(field("expiresAt"));
    if (!id || !command_id(id) || !pin_text || !expiry_text) return {};
    const auto pin = virtual_pin(pin_text);
    const auto expiry = iso_time(expiry_text);
    if (!pin || !expiry) return {};
    const auto value = field("value");
    if (cJSON_IsBool(value)) return Command{id, *pin, cJSON_IsTrue(value) != 0, *expiry};
    if (cJSON_IsNumber(value) && std::isfinite(value->valuedouble)) return Command{id, *pin, value->valuedouble, *expiry};
    if (const auto text = cJSON_GetStringValue(value); text && std::strlen(text) <= 300) return Command{id, *pin, std::string(text), *expiry};
    return {};
}

std::string pin_name(std::uint8_t pin) { return "V" + std::to_string(pin); }

std::string ack_payload(const Record& record) {
    const Json json(cJSON_CreateObject(), cJSON_Delete);
    const bool success = record.result == Result::applied;
    if (!json || !cJSON_AddStringToObject(json.get(), "commandId", record.command.id.c_str()) ||
        !cJSON_AddStringToObject(json.get(), "virtualPin", pin_name(record.command.pin).c_str()) ||
        !cJSON_AddStringToObject(json.get(), "status", success ? "acknowledged" : "failed")) return {};
    if (success ? !add_value(json.get(), record.command.value) : !cJSON_AddStringToObject(json.get(), "error",
        record.result == Result::wrong_pin_or_type ? "No matching handler for this Virtual Pin or data type." : "Command handler did not apply the value.")) return {};
    return wire(json.get());
}

struct Sample { std::uint8_t pin; Value value; };

std::string telemetry_payload(const std::deque<Sample>& samples) {
    const Json json(cJSON_CreateObject(), cJSON_Delete);
    if (!json || !cJSON_AddStringToObject(json.get(), "messageId", uuid().c_str())) return {};
    auto* array = cJSON_AddArrayToObject(json.get(), "values");
    if (!array) return {};
    for (const auto& sample : samples) {
        Json reading(cJSON_CreateObject(), cJSON_Delete);
        if (!reading || !cJSON_AddStringToObject(reading.get(), "virtualPin", pin_name(sample.pin).c_str()) ||
            !add_value(reading.get(), sample.value) || !cJSON_AddItemToArray(array, reading.get())) return {};
        reading.release();
    }
    return wire(json.get());
}

struct Signal {
    enum Kind { connected, disconnected, subscribed, published, data } kind;
    int packet = 0;
    bool ok = true;
    std::string payload;
};

class Runtime {
    enum class Phase { idle, connecting, subscribing, announcing, online, closing, disconnecting };
    Configuration config;
    TaskHandle_t worker = nullptr;
    std::atomic<bool> started{false}, wanted{false}, ip_ready{false}, ready{false}, connected_event{false};
    std::atomic<bool> wifi_connecting{false};
    std::mutex program_mutex, event_mutex, task_mutex;
    Commands commands;
    std::deque<Sample> samples;
    std::deque<Signal> signals;
    std::string fragment;
    int fragment_size = 0;
    bool events_lost = false;
    esp_mqtt_client_handle_t client = nullptr;
    Phase phase = Phase::idle;
    std::string status_topic, command_topic, telemetry_topic, ack_topic, session, version, started_at, will;
    std::uint32_t sequence = 0;
    int packet = -1;
    Millis deadline = 0, drain_until = 0, previous_start = 0, wifi_retry = 0, sntp_retry = 0, mqtt_retry = 0, heartbeat = 0, telemetry = 0;
    Millis wifi_backoff = 1000, mqtt_backoff = 1000;
    bool sntp_started = false, try_fallback_ntp = false, clock_ready_logged = false;
    bool wifi_paused = false;

    static void wifi_event(void* context, esp_event_base_t event, std::int32_t id, void*) {
        auto& runtime = *static_cast<Runtime*>(context);
        if (event == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
            runtime.ip_ready = true;
            runtime.wifi_connecting = false;
        }
        if ((event == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) || (event == IP_EVENT && id == IP_EVENT_STA_LOST_IP)) {
            runtime.ip_ready = false;
            runtime.wifi_connecting = false;
            runtime.ready = false;
        }
        runtime.wake();
    }

    static void mqtt_event(void* context, esp_event_base_t, std::int32_t id, void* data) {
        auto& runtime = *static_cast<Runtime*>(context);
        const auto& event = *static_cast<esp_mqtt_event_t*>(data);
        {
            std::lock_guard lock(runtime.event_mutex);
            if (runtime.signals.size() >= 32) { runtime.events_lost = true; return; }
            switch (id) {
            case MQTT_EVENT_CONNECTED: runtime.signals.push_back({Signal::connected, 0, true, {}}); break;
            case MQTT_EVENT_DISCONNECTED: runtime.signals.push_back({Signal::disconnected, 0, true, {}}); break;
            case MQTT_EVENT_SUBSCRIBED:
                runtime.signals.push_back({Signal::subscribed, event.msg_id,
                    event.data && event.data_len == 1 && static_cast<unsigned char>(event.data[0]) == 1, {}});
                break;
            case MQTT_EVENT_PUBLISHED:
                runtime.signals.push_back({Signal::published, event.msg_id,
                    !event.data || !event.data_len || static_cast<unsigned char>(event.data[0]) < 0x80, {}});
                break;
            case MQTT_EVENT_DATA: runtime.receive_fragment(event); break;
            default: return;
            }
        }
        runtime.wake();
    }

    void receive_fragment(const esp_mqtt_event_t& event) {
        if (event.current_data_offset == 0) {
            fragment.clear();
            fragment_size = 0;
            if (!event.topic || event.topic_len <= 0 || event.qos != 1 || event.retain ||
                event.total_data_len <= 0 || event.total_data_len > static_cast<int>(command_size) ||
                std::string_view(event.topic, event.topic_len) != command_topic) return;
            fragment_size = event.total_data_len;
        }
        if (!fragment_size || !event.data || event.data_len <= 0 || event.current_data_offset != static_cast<int>(fragment.size()) ||
            event.data_len > fragment_size - event.current_data_offset) { fragment_size = 0; return; }
        fragment.append(event.data, event.data_len);
        if (static_cast<int>(fragment.size()) == fragment_size) {
            signals.push_back({Signal::data, 0, true, std::move(fragment)});
            fragment_size = 0;
        }
    }

    bool start_wifi() {
        const auto netif = esp_netif_init();
        const auto loop = esp_event_loop_create_default();
        if ((netif != ESP_OK && netif != ESP_ERR_INVALID_STATE) || (loop != ESP_OK && loop != ESP_ERR_INVALID_STATE)) return false;
        if (!esp_netif_create_default_wifi_sta()) return false;
        wifi_init_config_t defaults = WIFI_INIT_CONFIG_DEFAULT();
        if (esp_wifi_init(&defaults) != ESP_OK || esp_wifi_set_storage(WIFI_STORAGE_RAM) != ESP_OK) return false;
        wifi_config_t wifi{};
        std::memcpy(wifi.sta.ssid, config.ssid.data(), config.ssid.size());
        std::memcpy(wifi.sta.password, config.wifi_password.data(), config.wifi_password.size());
        if (!config.wifi_password.empty()) wifi.sta.threshold.authmode = WIFI_AUTH_WPA2_PSK;
        const bool started_wifi = esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_STA_DISCONNECTED, wifi_event, this) == ESP_OK &&
            esp_event_handler_register(IP_EVENT, ESP_EVENT_ANY_ID, wifi_event, this) == ESP_OK &&
            esp_wifi_set_mode(WIFI_MODE_STA) == ESP_OK && esp_wifi_set_config(WIFI_IF_STA, &wifi) == ESP_OK &&
            esp_wifi_start() == ESP_OK;
        if (started_wifi && esp_wifi_set_ps(WIFI_PS_NONE) != ESP_OK) ESP_LOGW(tag, "Wi-Fi power saving remains enabled");
        return started_wifi;
    }

    std::string presence(const char* status, Millis time, bool offline = false) const {
        const Json json(cJSON_CreateObject(), cJSON_Delete);
        if (!json || !cJSON_AddStringToObject(json.get(), "status", status) || !cJSON_AddStringToObject(json.get(), "sessionId", session.c_str()) ||
            !cJSON_AddStringToObject(json.get(), "startedAt", started_at.c_str()) || !cJSON_AddStringToObject(json.get(), "credentialVersion", version.c_str())) return {};
        if (!offline && (!cJSON_AddNumberToObject(json.get(), "sequence", sequence) || !cJSON_AddStringToObject(json.get(), "sentAt", utc(time).c_str()))) return {};
        return wire(json.get());
    }

    bool start_mqtt(Millis now) {
        session = uuid();
        previous_start = std::max(wall_time(), previous_start + 1);
        started_at = utc(previous_start);
        sequence = 0;
        will = presence("offline", 0, true);
        if (will.empty()) return false;
        esp_mqtt_client_config_t mqtt{};
        mqtt.broker.address.hostname = config.broker_host.c_str();
        mqtt.broker.address.transport = config.allow_plaintext ? MQTT_TRANSPORT_OVER_TCP : MQTT_TRANSPORT_OVER_SSL;
        mqtt.broker.address.port = config.broker_port ? config.broker_port : config.allow_plaintext ? 1883 : 8883;
        if (!config.allow_plaintext) {
            if (config.broker_ca_pem.empty()) mqtt.broker.verification.crt_bundle_attach = esp_crt_bundle_attach;
            else mqtt.broker.verification.certificate = config.broker_ca_pem.c_str();
        }
        mqtt.credentials.client_id = config.device_id.c_str();
        mqtt.credentials.username = config.device_id.c_str();
        mqtt.credentials.authentication.password = config.device_token.c_str();
        mqtt.session.protocol_ver = MQTT_PROTOCOL_V_5;
        mqtt.session.keepalive = 30;
        mqtt.session.last_will.topic = status_topic.c_str();
        mqtt.session.last_will.msg = will.c_str();
        mqtt.session.last_will.msg_len = will.size();
        mqtt.session.last_will.qos = 1;
        mqtt.network.disable_auto_reconnect = true;
        mqtt.network.timeout_ms = 4000;
        mqtt.outbox.limit = 8192;
        client = esp_mqtt_client_init(&mqtt);
        if (!client) return false;
        const esp_mqtt5_connection_property_config_t properties{};
        if (esp_mqtt5_client_set_connect_property(client, &properties) != ESP_OK ||
            esp_mqtt_client_register_event(client, MQTT_EVENT_ANY, mqtt_event, this) != ESP_OK || esp_mqtt_client_start(client) != ESP_OK) return false;
        phase = Phase::connecting;
        deadline = now + network_timeout;
        return true;
    }

    void close(Millis now) {
        ready = false;
        connected_event = false;
        phase = Phase::idle;
        drain_until = 0;
        if (client) {
            esp_mqtt_client_destroy(client);
            client = nullptr;
        }
        {
            std::lock_guard lock(event_mutex);
            signals.clear();
            fragment.clear();
            fragment_size = 0;
            events_lost = false;
        }
        {
            std::lock_guard lock(program_mutex);
            commands.resend();
            samples.clear();
        }
        mqtt_retry = now + mqtt_backoff;
        mqtt_backoff = std::min<Millis>(30000, mqtt_backoff * 2);
    }

    int enqueue(const std::string& topic, const std::string& payload) const {
        return !payload.empty() && client ? esp_mqtt_client_enqueue(client, topic.c_str(), payload.c_str(), payload.size(), 1, 0, true) : -1;
    }

    void handle_signal(const Signal& signal, Millis now) {
        switch (signal.kind) {
        case Signal::connected: {
            if (phase != Phase::connecting) break;
            esp_mqtt5_subscribe_property_config_t options{};
            options.retain_as_published_flag = true;
            options.retain_handle = 2;
            packet = esp_mqtt5_client_set_subscribe_property(client, &options) == ESP_OK
                ? esp_mqtt_client_subscribe_single(client, command_topic.c_str(), 1) : -1;
            if (packet < 0) { close(now); break; }
            phase = Phase::subscribing;
            deadline = now + network_timeout;
            break;
        }
        case Signal::disconnected: close(now); break;
        case Signal::subscribed:
            if (phase != Phase::subscribing || packet != signal.packet) break;
            if (!signal.ok || (packet = enqueue(status_topic, presence("online", wall_time()))) < 0) { close(now); break; }
            ++sequence;
            phase = Phase::announcing;
            deadline = now + network_timeout;
            break;
        case Signal::published:
            if (packet != signal.packet) break;
            if (phase == Phase::closing) {
                if (!signal.ok || esp_mqtt_client_disconnect(client) != ESP_OK) { close(now); break; }
                phase = Phase::disconnecting;
                deadline = now + 5000;
                break;
            }
            if (phase == Phase::announcing) {
                if (!signal.ok) { close(now); break; }
                phase = Phase::online;
                mqtt_backoff = 1000;
                heartbeat = now + config.heartbeat_seconds * 1000;
                ready = true;
                connected_event = true;
            }
            break;
        case Signal::data:
            if (phase == Phase::online && wanted) {
                if (auto command = parse_command(signal.payload)) {
                    std::lock_guard lock(program_mutex);
                    commands.accept(std::move(*command), wall_time());
                }
            }
            break;
        }
    }

    bool queue_ack() {
        std::optional<Record> ack;
        {
            std::lock_guard lock(program_mutex);
            ack = commands.next_ack(wall_time());
        }
        if (!ack) return false;
        if (enqueue(ack_topic, ack_payload(*ack)) >= 0) {
            std::lock_guard lock(program_mutex);
            commands.queued(ack->command.id);
        }
        return true;
    }

    void poll_online(Millis now) {
        if (now >= heartbeat && enqueue(status_topic, presence("heartbeat", wall_time())) >= 0) {
            ++sequence;
            heartbeat = now + config.heartbeat_seconds * 1000;
        }
        queue_ack();
        std::deque<Sample> batch;
        const bool can_send_samples = now >= telemetry && esp_mqtt_client_get_outbox_size(client) < 4096;
        {
            std::lock_guard lock(program_mutex);
            if (can_send_samples) {
                while (batch.size() < 4 && !samples.empty()) {
                    batch.push_back(std::move(samples.front()));
                    samples.pop_front();
                }
            }
        }
        if (!batch.empty()) {
            enqueue(telemetry_topic, telemetry_payload(batch));
            telemetry = now + 1000;
        }
    }

    void tick(Millis now) {
        if (ota_active) {
            if (!wifi_paused) {
                if (client) close(now);
                wifi_paused = esp_wifi_stop() == ESP_OK;
                ip_ready = false;
                wifi_connecting = false;
            }
            return;
        }
        if (wifi_paused) {
            if (esp_wifi_start() != ESP_OK) return;
            wifi_paused = false;
            wifi_retry = mqtt_retry = now;
            esp_wifi_set_ps(WIFI_PS_NONE);
        }
        if (!ip_ready) {
            if (client) close(now);
            // Recover if association succeeded but DHCP never supplied an address.
            if (wifi_connecting && now >= wifi_retry + 30000) {
                esp_wifi_disconnect();
                wifi_connecting = false;
                wifi_retry = now + 1000;
            }
            if (now >= wifi_retry && !wifi_connecting.exchange(true)) {
                if (esp_wifi_connect() != ESP_OK) wifi_connecting = false;
                wifi_retry = now + wifi_backoff;
                wifi_backoff = std::min<Millis>(8000, wifi_backoff * 2);
            }
            return;
        }
        wifi_backoff = 1000;
        const bool clock_ready = wall_time() >= minimum_wall_time;
        if ((!sntp_started || !clock_ready) && now >= sntp_retry) {
            if (sntp_started) {
                esp_netif_sntp_deinit();
                ESP_LOGW(tag, "NTP sync timed out; trying another server");
            }
            // A local broker still needs a valid timestamp. Avoid waiting for DNS on first boot.
            const bool prefer_ipv4 = config.allow_plaintext && config.ntp_server == "pool.ntp.org";
            const char* server = try_fallback_ntp != prefer_ipv4 ? fallback_ntp_server : config.ntp_server.c_str();
            esp_sntp_config_t sntp = ESP_NETIF_SNTP_DEFAULT_CONFIG(server);
            sntp_started = esp_netif_sntp_init(&sntp) == ESP_OK;
            try_fallback_ntp = !try_fallback_ntp;
            sntp_retry = now + (sntp_started ? sntp_timeout : 5000);
        }
        if (clock_ready && !clock_ready_logged) {
            clock_ready_logged = true;
            ESP_LOGI(tag, "Clock synchronized; MQTT connection enabled");
        }
        std::deque<Signal> events;
        bool overflow;
        {
            std::lock_guard lock(event_mutex);
            overflow = events_lost;
            events.swap(signals);
        }
        if (overflow && client) close(now);
        for (const auto& signal : events) {
            if (!client) break;
            handle_signal(signal, now);
        }
        if ((!wanted || !kido_live::persistent_enabled()) && phase != Phase::closing && phase != Phase::disconnecting) {
            if (phase == Phase::online || phase == Phase::announcing) {
                ready = false;
                connected_event = false;
                if (!drain_until) drain_until = now + 2500;
                if (phase == Phase::online && now < drain_until) {
                    if (queue_ack()) return;
                    std::lock_guard lock(program_mutex);
                    if (commands.executing()) return;
                }
                packet = enqueue(status_topic, will);
                phase = Phase::closing;
                deadline = now + 3000;
            } else if (client) close(now);
            return;
        }
        if (phase == Phase::online) poll_online(now);
        else if (phase != Phase::idle && now >= deadline) close(now);
        else if (phase == Phase::idle && now >= mqtt_retry && clock_ready) {
            if (!start_mqtt(now)) close(now);
        }
    }

    void run() {
        { std::lock_guard lock(task_mutex); worker = xTaskGetCurrentTaskHandle(); }
        if (load_configuration(config) && valid_configuration(config) && start_wifi()) {
            const auto prefix = "ichi/devices/" + config.device_id + "/";
            status_topic = prefix + "status";
            command_topic = prefix + "command";
            telemetry_topic = prefix + "telemetry";
            ack_topic = prefix + "ack";
            version = credential_version(config.device_token);
            if (!version.empty()) {
                for (;;) {
                    tick(monotonic());
                    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(50));
                }
            }
        }
        ESP_LOGW(tag, "Ichi IoT configuration unavailable or Wi-Fi initialization failed");
        { std::lock_guard lock(task_mutex); worker = nullptr; }
        vTaskDelete(nullptr);
    }

public:
    void wake() { std::lock_guard lock(task_mutex); if (worker) xTaskNotifyGive(worker); }
    void start(bool mqtt) {
        if (mqtt) wanted = true;
        if (!started.exchange(true)) {
            if (xTaskCreate([](void* context) { static_cast<Runtime*>(context)->run(); }, "ichi_iot", 8192, this, 3, nullptr) != pdPASS) started = false;
        }
        wake();
    }
    void stop() { wanted = false; ready = false; connected_event = false; wake(); }
    bool is_ready() const { return ready; }
    bool take_connection() { return ready && connected_event.exchange(false); }
    void listen(std::uint8_t pin, DataType type) { std::lock_guard lock(program_mutex); commands.listen(pin, type); }
    bool take(std::uint8_t pin, DataType type) { std::lock_guard lock(program_mutex); return ready && commands.take(pin, type, wall_time()); }
    void finish(bool value) { { std::lock_guard lock(program_mutex); commands.finish(value); } wake(); }
    void report(Value value) { std::lock_guard lock(program_mutex); commands.report(std::move(value)); }
    template<typename T> auto read(std::uint8_t pin, T fallback) {
        std::lock_guard lock(program_mutex);
        const auto value = commands.last(pin);
        if constexpr (std::is_same_v<T, std::string_view>) {
            const auto text = value ? std::get_if<std::string>(value) : nullptr;
            return text ? std::string_view(*text) : fallback;
        } else {
            const auto typed = value ? std::get_if<T>(value) : nullptr;
            return typed ? *typed : fallback;
        }
    }
    void publish(std::uint8_t pin, Value value, DataType type) {
        if (!ready || !matches(value, type)) return;
        {
            std::lock_guard lock(program_mutex);
            for (auto& sample : samples) {
                if (sample.pin == pin) { sample.value = std::move(value); return; }
            }
            if (samples.size() >= 32) return;
            samples.push_back({pin, std::move(value)});
        }
        wake();
    }
};

Runtime& runtime() { static Runtime instance; return instance; }
}

void connect_wifi() { runtime().start(false); }
void connect() { runtime().start(true); }
bool connected() { return runtime().is_ready(); }
void update() { runtime().wake(); }
void disconnect() { runtime().stop(); }
void listen(std::uint8_t pin, DataType type) { runtime().listen(pin, type); }
bool take_connected() { return runtime().take_connection(); }
bool take_received(std::uint8_t pin, DataType type) { return runtime().take(pin, type); }
void finish_received(bool applied) { runtime().finish(applied); }
void report_applied_boolean(bool value) { runtime().report(value); }
void report_applied_number(double value) { runtime().report(value); }
void report_applied_string(std::string_view value) { if (value.size() <= 300) runtime().report(std::string(value)); }
bool read_boolean(std::uint8_t pin) { return runtime().read(pin, false); }
double read_integer(std::uint8_t pin) { return runtime().read(pin, 0.0); }
double read_float(std::uint8_t pin) { return runtime().read(pin, 0.0); }
std::string_view read_string(std::uint8_t pin) { return runtime().read(pin, std::string_view{}); }
void publish_boolean(std::uint8_t pin, bool value) { runtime().publish(pin, value, DataType::boolean); }
void publish_integer(std::uint8_t pin, double value) { runtime().publish(pin, value, DataType::integer); }
void publish_float(std::uint8_t pin, double value) { runtime().publish(pin, value, DataType::floating); }
void publish_string(std::uint8_t pin, std::string_view value) { if (value.size() <= 300) runtime().publish(pin, std::string(value), DataType::string); }

}

#endif
