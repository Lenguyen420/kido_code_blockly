#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <charconv>
#include <cstring>
#include <memory>
#include <new>
#include "miniz.h"
#include "esp_app_format.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_system.h"
#include "psa/crypto.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "kido_ota_permission.hpp"
#include "kido_ichi_iot.hpp"
#include "kido_ichi_provisioning.hpp"

extern "C" {
#include "host/ble_hs.h"
#include "os/os_mbuf.h"
}

namespace kido_ble_ota {
constexpr char tag[] = "kido_ota";
constexpr uint8_t version = 2;
constexpr uint16_t packet_limit = 244;
constexpr uint16_t sector_size = 4096;
constexpr uint8_t end_of_sector = 0xff;
constexpr uint16_t no_owner = BLE_HS_CONN_HANDLE_NONE;
enum Command : uint8_t { begin = 1, hash_first, hash_second, verify, activate, cancel };
enum State : uint8_t { idle, receiving, verified, scheduled };

// All transfer state is owned by the NimBLE host task.
ble_gatt_chr_def characteristics[6]{};
std::array<uint8_t, 3> provision_reply{};
uint16_t reply_owner = no_owner;
const esp_partition_t* destination = nullptr;
esp_ota_handle_t writer = 0;
psa_hash_operation_t sha = PSA_HASH_OPERATION_INIT;
std::array<uint8_t, 32> expected{};
uint16_t owner = no_owner;
uint8_t target = 0;
uint8_t bootloader_major = 0;
uint8_t hash_parts = 0;
uint8_t sequence = 0;
uint16_t sector_bytes = 0;
std::array<uint8_t, sector_size> sector_buffer{};
struct InflateBuffer {
    tinfl_decompressor decoder;
    std::array<uint8_t, sector_size> output;
};
std::unique_ptr<InflateBuffer> inflate;
std::atomic<bool> startup_ready{false};
std::atomic<bool> advertising_ready{false};
uint32_t declared_size = 0;
uint32_t written = 0;
State state = idle;
ble_npl_callout timeout{};
int64_t transfer_deadline = 0;
int64_t last_activity = 0;

uint8_t idf_major(const char (&version_text)[32]) {
    const char* start = version_text + (version_text[0] == 'v');
    const char* end = version_text + sizeof(version_text);
    unsigned value = 0;
    const auto parsed = std::from_chars(start, end, value);
    return parsed.ec == std::errc{} && parsed.ptr != end && *parsed.ptr == '.' && value > 0 && value <= 255 ? value : 0;
}

uint32_t read_u32(const uint8_t* input) {
    return static_cast<uint32_t>(input[0]) | (static_cast<uint32_t>(input[1]) << 8) |
           (static_cast<uint32_t>(input[2]) << 16) | (static_cast<uint32_t>(input[3]) << 24);
}

void write_u32(uint8_t* output, uint32_t value) {
    for (unsigned i = 0; i < 4; ++i) output[i] = value >> (8 * i);
}

uint16_t read_u16(const uint8_t* input) {
    return input[0] | (static_cast<uint16_t>(input[1]) << 8);
}

uint16_t crc16(const uint8_t* bytes, size_t count) {
    // CRC-16/XMODEM with the same initial value as the Espressif BLE OTA example.
    uint16_t crc = 0;
    for (size_t i = 0; i < count; ++i) {
        crc ^= static_cast<uint16_t>(bytes[i]) << 8;
        for (int bit = 0; bit < 8; ++bit) crc = (crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0);
    }
    return crc;
}

const esp_partition_t* update_slot() {
    const auto* running = esp_ota_get_running_partition();
    const auto* slot = esp_ota_get_next_update_partition(nullptr);
    if (!running || !slot || slot->address == running->address ||
        !esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_OTA, nullptr)) return nullptr;
    return slot;
}

bool has_supported_layout() {
    const auto* ota0 = esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_0, nullptr);
    const auto* ota1 = esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_1, nullptr);
    const auto* otadata = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_OTA, nullptr);
    return ota0 && ota0->address == 0x10000 && ota0->size == 0x1c0000 &&
           ota1 && ota1->address == 0x1d0000 && ota1->size == 0x1c0000 &&
           otadata && otadata->address == 0x390000 && otadata->size == 0x2000;
}

uint8_t slot_index(const esp_partition_t* partition) {
    if (!partition || partition->subtype < ESP_PARTITION_SUBTYPE_APP_OTA_MIN ||
        partition->subtype >= ESP_PARTITION_SUBTYPE_APP_OTA_MAX) return 0xff;
    return partition->subtype - ESP_PARTITION_SUBTYPE_APP_OTA_MIN;
}

void reset() {
    reply_owner = no_owner;
    if (state == scheduled) return;
    kido_ichi_iot::ota_active = false;
    if (state == receiving) {
        esp_ota_abort(writer);
        psa_hash_abort(&sha);
    }
    state = idle;
    owner = no_owner;
    destination = nullptr;
    inflate.reset();
    declared_size = written = hash_parts = 0;
    sequence = sector_bytes = 0;
    ble_npl_callout_stop(&timeout);
}

int failed(const char* operation, esp_err_t error) {
    ESP_LOGE(tag, "%s: %s", operation, esp_err_to_name(error));
    reset();
    return BLE_ATT_ERR_UNLIKELY;
}

void renew_timeout() {
    last_activity = esp_timer_get_time();
}

void check_timeout(ble_npl_event*) {
    if (state != receiving && state != verified) return;
    const auto now = esp_timer_get_time();
    if (now >= transfer_deadline || now - last_activity >= 20'000'000) {
        reset();
        return;
    }
    ble_npl_callout_reset(&timeout, ble_npl_time_ms_to_ticks32(1000));
}

int status(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    const auto* slot = update_slot();
    const uint16_t mtu = ble_att_mtu(handle);
    const uint16_t packet = mtu > 23 ? std::min<uint16_t>(mtu - 3, packet_limit) : 20;
    // New clients read this capability bit before begin. Legacy clients only
    // inspect the state after begin, where the original values are preserved.
    const uint8_t flags = state == idle ? 0xc0 : state;
    uint8_t response[17]{version, flags, static_cast<uint8_t>(packet), static_cast<uint8_t>(packet >> 8)};
    write_u32(response + 4, written);
    write_u32(response + 8, slot ? slot->size : 0);
    response[12] = kido_ota_permission::secured(handle);
    response[13] = bootloader_major;
    response[14] = slot_index(destination ? destination : slot);
    const auto checksum = crc16(response, 15);
    response[15] = checksum;
    response[16] = checksum >> 8;
    return os_mbuf_append(context->om, response, sizeof(response)) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

int control(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    std::array<uint8_t, 19> frame{};
    const auto frame_length = OS_MBUF_PKTLEN(context->om);
    if (frame_length < 3 || frame_length > frame.size() ||
        os_mbuf_copydata(context->om, 0, frame_length, frame.data()) != 0) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    const auto length = frame_length - 2;
    if (crc16(frame.data(), length) != read_u16(frame.data() + length)) return BLE_ATT_ERR_UNLIKELY;

    if (frame[0] == begin) {
        if (length != 6 || frame[5] != target || state == scheduled ||
            state != idle) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
        const auto* slot = update_slot();
        const auto size = read_u32(frame.data() + 1);
        if (!bootloader_major || !slot || size < 288 || size > slot->size) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
        if (!kido_ota_permission::consume(handle)) return BLE_ATT_ERR_UNLIKELY;
        const auto result = esp_ota_begin(slot, OTA_WITH_SEQUENTIAL_WRITES, &writer);
        if (result != ESP_OK) return failed("Begin", result);
        owner = handle;
        destination = slot;
        declared_size = size;
        state = receiving;
        kido_ichi_iot::ota_active = true;
        transfer_deadline = esp_timer_get_time() + 600'000'000;
        renew_timeout();
        check_timeout(nullptr);
        const ble_gap_upd_params params{
            .itvl_min = 6, .itvl_max = 12, .latency = 0, .supervision_timeout = 400, .min_ce_len = 0, .max_ce_len = 0,
        };
        ble_gap_update_params(handle, &params);
        ble_gap_set_data_len(handle, 251, 2120);
#if CONFIG_BT_NIMBLE_LL_CFG_FEAT_LE_2M_PHY
        ble_gap_set_prefered_le_phy(handle, BLE_GAP_LE_PHY_2M_MASK, BLE_GAP_LE_PHY_2M_MASK, 0);
#endif
        return psa_crypto_init() == PSA_SUCCESS && psa_hash_setup(&sha, PSA_ALG_SHA_256) == PSA_SUCCESS
            ? 0 : failed("SHA-256 init", ESP_FAIL);
    }
    if (handle != owner || state == scheduled || !kido_ota_permission::encrypted(handle)) return BLE_ATT_ERR_UNLIKELY;
    if (esp_timer_get_time() >= transfer_deadline) { reset(); return BLE_ATT_ERR_UNLIKELY; }
    if (frame[0] == hash_first || frame[0] == hash_second) {
        if (state != receiving || length != 17) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
        const int part = frame[0] - hash_first;
        std::memcpy(expected.data() + 16 * part, frame.data() + 1, 16);
        hash_parts |= 1 << part;
        renew_timeout();
        return 0;
    }
    if (length != 1) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    switch (frame[0]) {
        case verify: {
            if (state != receiving || written != declared_size || hash_parts != 3) return BLE_ATT_ERR_UNLIKELY;
            std::array<uint8_t, 32> actual{};
            size_t hash_size = 0;
            if (psa_hash_finish(&sha, actual.data(), actual.size(), &hash_size) != PSA_SUCCESS ||
                hash_size != actual.size() || actual != expected) return failed("SHA-256 mismatch", ESP_FAIL);
            state = idle;  // esp_ota_end frees the writer even on error.
            const auto result = esp_ota_end(writer);
            if (result != ESP_OK) return failed("Image verification", result);
            esp_app_desc_t app{};
            if (esp_ota_get_partition_description(destination, &app) != ESP_OK ||
                idf_major(app.idf_ver) != bootloader_major) return failed("Incompatible app SDK", ESP_ERR_INVALID_VERSION);
            state = verified;
            renew_timeout();
            return 0;
        }
        case activate: {
            if (state != verified) return BLE_ATT_ERR_UNLIKELY;
            const auto restart = [](void*) {
                ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
                vTaskDelay(pdMS_TO_TICKS(250));
                esp_restart();
            };
            TaskHandle_t task;
            if (xTaskCreate(restart, "kido_ota_reboot", 2048, nullptr, 1, &task) != pdPASS) return failed("Restart task", ESP_ERR_NO_MEM);
            const auto result = esp_ota_set_boot_partition(destination);
            if (result != ESP_OK) {
                vTaskDelete(task);
                return failed("Set boot partition", result);
            }
            state = scheduled;
            xTaskNotifyGive(task);
            return 0;
        }
        case cancel:
            reset();
            return 0;
        default:
            return BLE_ATT_ERR_REQ_NOT_SUPPORTED;
    }
}

int data(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (state != receiving || handle != owner || !kido_ota_permission::encrypted(handle)) return BLE_ATT_ERR_UNLIKELY;
    if (esp_timer_get_time() >= transfer_deadline) { reset(); return BLE_ATT_ERR_UNLIKELY; }
    std::array<uint8_t, packet_limit> frame{};
    const auto length = OS_MBUF_PKTLEN(context->om);
    if (length <= 3 || length > frame.size() || written >= declared_size ||
        os_mbuf_copydata(context->om, 0, length, frame.data()) != 0 || read_u16(frame.data()) != written / sector_size) {
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    }
    const auto limit = std::min<uint32_t>(sector_size, declared_size - written);
    const uint8_t packet = frame[2];
    if (packet == 0) sequence = sector_bytes = 0;
    if (packet != end_of_sector) {
        if (packet != sequence || sector_bytes + length - 3 > limit) {
            sequence = sector_bytes = 0;
            return BLE_ATT_ERR_UNLIKELY;
        }
        std::memcpy(sector_buffer.data() + sector_bytes, frame.data() + 3, length - 3);
        sector_bytes += length - 3;
        ++sequence;
        renew_timeout();
        return 0;
    }
    const uint8_t* bytes = sector_buffer.data();
    if (length == 7 && sector_bytes < limit && sector_bytes == read_u16(frame.data() + 5)) {
        if (!inflate) inflate.reset(new (std::nothrow) InflateBuffer);
        if (!inflate) return failed("Inflate allocation", ESP_ERR_NO_MEM);
        tinfl_init(&inflate->decoder);
        size_t input = sector_bytes, output = limit;
        bytes = inflate->output.data();
        const auto result = tinfl_decompress(&inflate->decoder, sector_buffer.data(), &input,
            inflate->output.data(), inflate->output.data(), &output, TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF);
        if (result != TINFL_STATUS_DONE || input != sector_bytes || output != limit) {
            sequence = sector_bytes = 0;
            return BLE_ATT_ERR_UNLIKELY;
        }
    } else if (length != 5 || sector_bytes != limit) {
        sequence = sector_bytes = 0;
        return BLE_ATT_ERR_UNLIKELY;
    }
    if (crc16(bytes, limit) != read_u16(frame.data() + 3)) {
        sequence = sector_bytes = 0;
        return BLE_ATT_ERR_UNLIKELY;
    }
    if (written == 0) {
        esp_image_header_t header{};
        std::memcpy(&header, bytes, sizeof(header));
        if (header.magic != ESP_IMAGE_HEADER_MAGIC || header.chip_id != CONFIG_IDF_FIRMWARE_CHIP_ID) {
            return failed("Image header", ESP_ERR_INVALID_VERSION);
        }
    }
    const auto result = esp_ota_write(writer, bytes, limit);
    if (result != ESP_OK) return failed("Flash write", result);
    if (psa_hash_update(&sha, bytes, limit) != PSA_SUCCESS) return failed("SHA-256 update", ESP_FAIL);
    written += limit;
    renew_timeout();
    sequence = sector_bytes = 0;
    return 0;
}

std::array<uint8_t, 19> running_identity() {
    // Keep this read within a single ATT response, even at the minimum MTU.
    std::array<uint8_t, 19> response{version};
    const auto* running = esp_ota_get_running_partition();
    response[2] = slot_index(running);
    esp_ota_img_states_t image_state;
    if (esp_ota_get_state_partition(running, &image_state) == ESP_OK) {
        if (image_state == ESP_OTA_IMG_PENDING_VERIFY) response[1] = 1;
        else if (image_state == ESP_OTA_IMG_VALID) response[1] = 2;
    }
    const auto* app = esp_app_get_description();
    std::memcpy(response.data() + 3, app->app_elf_sha256, response.size() - 3);
    return response;
}

int identity(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (!kido_ota_permission::secured(handle)) return BLE_ATT_ERR_UNLIKELY;
    const auto response = running_identity();
    return os_mbuf_append(context->om, response.data(), response.size()) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

int provision(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    using namespace kido_ichi_provisioning;
    if (state != idle || !kido_ota_permission::secured(handle)) return BLE_ATT_ERR_INSUFFICIENT_ENC;
    if (context->op == BLE_GATT_ACCESS_OP_READ_CHR) {
        if (handle != reply_owner) return BLE_ATT_ERR_INSUFFICIENT_AUTHOR;
        reply_owner = no_owner;
        return os_mbuf_append(context->om, provision_reply.data(), provision_reply.size()) == 0
            ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    std::array<uint8_t, 9> frame{};
    if (OS_MBUF_PKTLEN(context->om) != frame.size() ||
        os_mbuf_copydata(context->om, 0, frame.size(), frame.data()) != 0) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    const auto op = frame[0];
    const auto purpose = op == erase ? kido_ota_permission::erase : kido_ota_permission::provision;
    if (!matches(op) || !kido_ota_permission::allowed(handle, purpose)) {
        clear_memory(frame.data(), frame.size());
        disconnected(handle);
        return BLE_ATT_ERR_INSUFFICIENT_AUTHOR;
    }
    const auto mode = storage_mode();
    const auto result = command(mode, handle, frame.data());
    clear_memory(frame.data(), frame.size());
    provision_reply = {result, mode, 0};
    reply_owner = handle;
    if (op == commit || op == erase || result != ok) {
        kido_ota_permission::reset();
        disconnected(handle);
    }
    return 0;
}

// Keep the existing GATT handles for Windows clients with a cached service table.
// A one-byte request only negotiates consent. Every credential frame and reply
// goes through the encrypted, connection-bound provisioning path above.
int permission(uint16_t handle, uint16_t attribute, ble_gatt_access_ctxt* context, void* arg) {
    if (context->op == BLE_GATT_ACCESS_OP_READ_CHR && reply_owner == handle)
        return provision(handle, attribute, context, arg);
    if (context->op == BLE_GATT_ACCESS_OP_WRITE_CHR) {
        if (state != idle) return BLE_ATT_ERR_UNLIKELY;
        if (OS_MBUF_PKTLEN(context->om) == 9) return provision(handle, attribute, context, arg);
        reply_owner = no_owner;
        kido_ichi_provisioning::disconnected(handle);
    }
    return kido_ota_permission::access(handle, attribute, context, arg);
}

void setup(ble_gatt_svc_def& service, const ble_uuid_t* service_uuid, const ble_uuid_t* control_uuid,
           const ble_uuid_t* data_uuid, const ble_uuid_t* status_uuid, const ble_uuid_t* identity_uuid,
           const ble_uuid_t* permission_uuid, uint8_t board) {
    target = board;
    kido_ota_permission::setup();
    ble_npl_callout_init(&timeout, nimble_port_get_dflt_eventq(), check_timeout, nullptr);
    esp_bootloader_desc_t bootloader{};
    if (esp_ota_get_bootloader_description(nullptr, &bootloader) == ESP_OK) bootloader_major = idf_major(bootloader.idf_ver);
    characteristics[0].uuid = control_uuid;
    characteristics[0].access_cb = control;
    characteristics[0].flags = BLE_GATT_CHR_F_WRITE;
    characteristics[1].uuid = data_uuid;
    characteristics[1].access_cb = data;
    characteristics[1].flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_WRITE_NO_RSP;
    characteristics[2].uuid = status_uuid;
    characteristics[2].access_cb = status;
    characteristics[2].flags = BLE_GATT_CHR_F_READ;
    characteristics[3].uuid = identity_uuid;
    characteristics[3].access_cb = identity;
    characteristics[3].flags = BLE_GATT_CHR_F_READ;
    characteristics[4].uuid = permission_uuid;
    characteristics[4].access_cb = permission;
    characteristics[4].flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_WRITE;
    service.type = BLE_GATT_SVC_TYPE_PRIMARY;
    service.uuid = service_uuid;
    service.characteristics = characteristics;
}

void check_running_image() {
    esp_ota_img_states_t running_state;
    if (esp_ota_get_state_partition(esp_ota_get_running_partition(), &running_state) == ESP_OK &&
        running_state == ESP_OTA_IMG_PENDING_VERIFY) {
        const auto validate = [](void*) {
            vTaskDelay(pdMS_TO_TICKS(500));
            for (unsigned i = 0; i < 26; ++i) {
                if (startup_ready && advertising_ready) {
                    const auto result = esp_ota_mark_app_valid_cancel_rollback();
                    if (result == ESP_OK) {
                        vTaskDelete(nullptr);
                        return;
                    }
                    ESP_LOGE(tag, "Confirm image: %s", esp_err_to_name(result));
                    break;
                }
                vTaskDelay(pdMS_TO_TICKS(500));
            }
            ESP_LOGE(tag, "Bluetooth OTA startup check failed; rolling back");
            const auto result = esp_ota_mark_app_invalid_rollback_and_reboot();
            ESP_LOGE(tag, "Rollback: %s", esp_err_to_name(result));
            vTaskDelete(nullptr);
        };
        if (xTaskCreate(validate, "kido_ota_check", 3072, nullptr, 3, nullptr) != pdPASS) esp_restart();
    }
}
} // namespace kido_ble_ota
