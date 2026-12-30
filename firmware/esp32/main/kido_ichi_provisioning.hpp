#pragma once

#include <mutex>
#include "esp_ota_ops.h"
#include "esp_partition.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "nvs_flash.h"
#include "kido_ichi_provisioning_protocol.hpp"

namespace kido_ichi_provisioning {
constexpr char partition_name[] = "ichi_nvs";
constexpr char keys_name[] = "ichi_keys";
constexpr char namespace_name[] = "ichi_iot";
constexpr char education_namespace[] = "ichi_edu";
constexpr char config_key[] = "config_v1";
std::mutex lock;
Transfer transfer;
esp_timer_handle_t restart_timer = nullptr;
bool secure_initialized = false, restarting = false;

StorageMode storage_mode() {
#if !defined(CONFIG_MQTT_PROTOCOL_5)
    return unavailable;
#else
    // ESP-IDF always marks the running app partition encrypted when Flash Encryption is active.
    const auto* app = esp_ota_get_running_partition();
    return app ? (app->encrypted ? secure : education) : unavailable;
#endif
}

const esp_partition_t* key_partition() {
    if (!esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, partition_name)) return nullptr;
    const auto* keys = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS_KEYS, keys_name);
    // ESP-IDF reports this flag only with hardware Flash Encryption enabled.
    return keys && keys->encrypted ? keys : nullptr;
}

bool initialize(StorageMode mode, bool create) {
    if (mode == education) return true;  // app_main initializes the default NVS partition.
    if (mode != secure) return false;
    if (secure_initialized) return true;
    const auto* keys = key_partition();
    if (!keys) return false;
    nvs_sec_cfg_t security{};
    auto result = nvs_flash_read_security_cfg(keys, &security);
    if (result == ESP_ERR_NVS_KEYS_NOT_INITIALIZED && create) result = nvs_flash_generate_keys(keys, &security);
    if (result == ESP_OK) result = nvs_flash_secure_init_partition(partition_name, &security);
    clear_memory(&security, sizeof(security));
    secure_initialized = result == ESP_OK;
    return secure_initialized;
}

esp_err_t open_config(StorageMode mode, nvs_open_mode_t access, nvs_handle_t* handle) {
    if (mode == education) return nvs_open(education_namespace, access, handle);
    if (mode == secure) return nvs_open_from_partition(partition_name, namespace_name, access, handle);
    return ESP_ERR_INVALID_STATE;
}

esp_err_t read_saved(StorageMode mode, kido_ichi_iot::Configuration& config) {
    nvs_handle_t handle;
    auto result = open_config(mode, NVS_READONLY, &handle);
    if (result != ESP_OK) return result;
    std::array<uint8_t, max_config> bytes{};
    size_t size = bytes.size();
    result = nvs_get_blob(handle, config_key, bytes.data(), &size);
    nvs_close(handle);
    if (result == ESP_OK && !decode(bytes.data(), size, config)) result = ESP_ERR_INVALID_STATE;
    clear_memory(bytes.data(), bytes.size());
    return result;
}

void expire() {
    std::lock_guard guard(lock);
    transfer.expire(esp_timer_get_time());
}

void disconnected(uint32_t source) {
    std::lock_guard guard(lock);
    if (transfer.total && transfer.owner == source) transfer.reset();
}

bool matches(uint8_t op) { return op >= begin && op <= probe; }

Result command(StorageMode mode, uint32_t source, const uint8_t* message, size_t length = 9) {
    std::lock_guard guard(lock);
    transfer.expire(esp_timer_get_time());
    if (restarting) return busy;
    if (mode == unavailable || (mode == secure && !key_partition())) return storage_unavailable;
    if (message[0] == probe) {
        if (!initialize(mode, true)) return storage_error;
        nvs_handle_t handle;
        const auto result = open_config(mode, NVS_READWRITE, &handle);
        if (result == ESP_OK) nvs_close(handle);
        return result == ESP_OK ? ok : storage_error;
    }
    const auto now = esp_timer_get_time();
    if (message[0] == begin) return transfer.start(source, u16(message + 1), now);
    if (message[0] == chunk) return transfer.append(source, u16(message + 1), message + 3, now, length - 3);
    if (transfer.total && transfer.owner != source) return busy;

    if (!restart_timer) {
        esp_timer_create_args_t args{};
        args.callback = [](void*) { esp_restart(); };
        args.name = "ichi_reboot";
        if (esp_timer_create(&args, &restart_timer) != ESP_OK) return storage_error;
    }
    esp_err_t result;
    if (message[0] == erase) {
        transfer.reset();
        if (!initialize(mode, true)) return storage_error;
        nvs_handle_t handle;
        result = open_config(mode, NVS_READWRITE, &handle);
        if (result == ESP_OK) {
            result = nvs_erase_key(handle, config_key);
            if (result == ESP_ERR_NVS_NOT_FOUND) result = ESP_OK;
            else if (result == ESP_OK) result = nvs_commit(handle);
            nvs_close(handle);
        }
    } else {
        if (!transfer.total || transfer.received != transfer.total) return invalid;
        kido_ichi_iot::Configuration configuration;
        const bool valid = decode(transfer.bytes.data(), transfer.total, configuration, true);
        const bool needs_token = configuration.device_token.empty();
        if (!valid || !initialize(mode, true)) {
            clear_memory(configuration.wifi_password.data(), configuration.wifi_password.size());
            clear_memory(configuration.device_token.data(), configuration.device_token.size());
            transfer.reset();
            return valid ? storage_error : invalid;
        }
        {
            kido_ichi_iot::Configuration saved;
            const auto read = read_saved(mode, saved);
            const bool reuse = read == ESP_OK && same_broker(configuration, saved);
            const bool unchanged = reuse && configuration.ssid == saved.ssid &&
                configuration.wifi_password == saved.wifi_password &&
                (needs_token || configuration.device_token == saved.device_token);
            clear_memory(configuration.wifi_password.data(), configuration.wifi_password.size());
            clear_memory(configuration.device_token.data(), configuration.device_token.size());
            if (unchanged) {
                clear_memory(saved.wifi_password.data(), saved.wifi_password.size());
                clear_memory(saved.device_token.data(), saved.device_token.size());
                transfer.reset();
                return ok;
            }
            if (needs_token && reuse) {
                std::memcpy(transfer.bytes.data() + transfer.total, saved.device_token.data(), saved.device_token.size());
                transfer.total += saved.device_token.size();
            }
            clear_memory(saved.wifi_password.data(), saved.wifi_password.size());
            clear_memory(saved.device_token.data(), saved.device_token.size());
            if (needs_token && !reuse) {
                transfer.reset();
                return read == ESP_OK || read == ESP_ERR_NVS_NOT_FOUND ? credential_required : storage_error;
            }
        }
        nvs_handle_t handle;
        result = open_config(mode, NVS_READWRITE, &handle);
        if (result == ESP_OK) {
            result = nvs_set_blob(handle, config_key, transfer.bytes.data(), transfer.total);
            if (result == ESP_OK) result = nvs_commit(handle);
            nvs_close(handle);
        }
        transfer.reset();
    }
    if (result != ESP_OK) return storage_error;
    restarting = esp_timer_start_once(restart_timer, 500'000) == ESP_OK;
    return ok;
}
}

bool kido_ichi_iot::load_configuration(Configuration& config) {
    using namespace kido_ichi_provisioning;
    std::lock_guard guard(lock);
    const auto mode = storage_mode();
    return initialize(mode, false) && read_saved(mode, config) == ESP_OK;
}
