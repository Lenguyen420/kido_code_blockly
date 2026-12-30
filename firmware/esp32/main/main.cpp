#include <algorithm>
#include <array>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "esp_err.h"
#include "driver/uart.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_mac.h"
#include "esp_timer.h"
#include "nvs_flash.h"
#include "sdkconfig.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "kido_ble_program_runtime.hpp"
#include "kido_ble_ota.hpp"
#include "kido_live_runtime.hpp"
#include "kido_ichi_provisioning.hpp"

#ifdef KIDO_HAS_PROGRAM
void kido_run_program();
#endif

extern "C" {
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "os/os_mbuf.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"
void ble_store_config_init(void);
}

namespace {
// Wire format and canonical UUIDs are recorded in docs/BLE-PROTOCOL.md.
constexpr char tag[] = "kido_ble";
char name[sizeof("KIDO-ESP32-001122334455")] = "KIDO-ESP32";
constexpr size_t frame_size = 20;
constexpr size_t header_size = 8;
constexpr size_t max_payload = 256;
constexpr size_t nonce_size = 16;
constexpr int64_t fragment_timeout_us = 3'000'000;
constexpr uint8_t version = 1, ping = 1, pong = 2, nack = 127;
constexpr uint8_t live_request = 3, live_response = 4, live_probe = 5, live_capabilities = 6;
constexpr uint16_t no_connection = 0xffff;
constexpr char usb_ping[] = "KIDO/1 PING ";
constexpr size_t usb_nonce_length = nonce_size * 2;
constexpr size_t usb_request_length = sizeof(usb_ping) - 1 + usb_nonce_length;
constexpr char usb_live[] = "KIDO/1 LIVE ";
constexpr size_t usb_live_length = sizeof(usb_live) - 1 + 5 + 2 * kido_live::request_size;

#if defined(CONFIG_IDF_TARGET_ESP32)
constexpr uint8_t board_code = 1;
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
constexpr uint8_t board_code = 2;
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
constexpr uint8_t board_code = 3;
#else
#error Choose esp32, esp32s3 or esp32c3 with idf.py set-target.
#endif

void answer_usb_ping(const char* line, size_t length) {
    if (length != usb_request_length || std::memcmp(line, usb_ping, sizeof(usb_ping) - 1) != 0) return;
    const char* nonce = line + sizeof(usb_ping) - 1;
    if (!std::all_of(nonce, nonce + usb_nonce_length, [](char ch) {
        return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f');
    })) return;
    std::array<char, 64> response{};
    const int size = std::snprintf(response.data(), response.size(), "\nKIDO/1 PONG %.*s %u\n",
                                   static_cast<int>(usb_nonce_length), nonce, static_cast<unsigned>(board_code));
    uart_write_bytes(UART_NUM_0, response.data(), size);
}

int hex_value(char ch) {
    if (ch >= '0' && ch <= '9') return ch - '0';
    if (ch >= 'a' && ch <= 'f') return ch - 'a' + 10;
    return -1;
}

std::array<uint8_t, kido_live::response_size> live_or_provision(uint32_t source, const uint8_t* request) {
    if (!kido_ichi_provisioning::matches(request[0])) return kido_live::command(source, request);
    const auto mode = kido_ichi_provisioning::storage_mode();
    return {kido_ichi_provisioning::command(mode, source, request), mode, 0};
}

void answer_usb_live(const char* line, size_t length) {
    if (length != usb_live_length || std::memcmp(line, usb_live, sizeof(usb_live) - 1) != 0) return;
    const char* id = line + sizeof(usb_live) - 1;
    if (!std::all_of(id, id + 4, [](char ch) { return hex_value(ch) >= 0; }) || id[4] != ' ') return;
    std::array<uint8_t, kido_live::request_size> request{};
    for (size_t i = 0; i < request.size(); ++i) {
        const int high = hex_value(id[5 + i * 2]), low = hex_value(id[6 + i * 2]);
        if (high < 0 || low < 0) return;
        request[i] = high * 16 + low;
    }
    const auto result = live_or_provision(kido_live::usb_source, request.data());
    kido_ichi_provisioning::clear_memory(request.data(), request.size());
    char response[32];
    const auto size = std::snprintf(response, sizeof(response), "\nKIDO/1 ACK %.4s %02x%02x%02x\n", id,
                                   unsigned(result[0]), unsigned(result[1]), unsigned(result[2]));
    uart_write_bytes(UART_NUM_0, response, size);
}

void usb_task(void*) {
    std::array<char, std::max(usb_request_length, usb_live_length)> line{};
    size_t length = 0;
    bool overflow = false;
    uint8_t bytes[64];
    while (true) {
        const int count = uart_read_bytes(UART_NUM_0, bytes, sizeof(bytes), pdMS_TO_TICKS(250));
        kido_ichi_provisioning::expire();
        for (int i = 0; i < count; ++i) {
            const uint8_t byte = bytes[i];
            if (byte == '\n' || byte == '\r') {
                if (!overflow) {
                    answer_usb_ping(line.data(), length);
                    answer_usb_live(line.data(), length);
                }
                kido_ichi_provisioning::clear_memory(line.data(), length);
                length = 0;
                overflow = false;
            } else if (length == line.size()) {
                overflow = true;
            } else {
                line[length++] = static_cast<char>(byte);
            }
        }
        if (count > 0) kido_ichi_provisioning::clear_memory(bytes, count);
    }
}

constexpr ble_uuid128_t uuid(uint8_t part) {
    return {{BLE_UUID_TYPE_128}, {0x7e, 0x2f, 0x46, 0xec, 0x6b, 0x2f, 0x49, 0xb1,
                                 0x62, 0x46, 0xb8, 0x4d, part, 0x00, 0xa1, 0x7d}};
}
const auto service_uuid = uuid(1);
const auto receive_uuid = uuid(2);
const auto notify_uuid = uuid(3);
const auto pairing_uuid = uuid(4);
const auto program_service_uuid = uuid(17);
const auto program_receive_uuid = uuid(18);
const auto program_notify_uuid = uuid(19);
const auto ota_service_uuid = uuid(33);
const auto ota_control_uuid = uuid(34);
const auto ota_data_uuid = uuid(35);
const auto ota_status_uuid = uuid(36);
const auto ota_identity_uuid = uuid(37);
const auto ota_permission_uuid = uuid(40);
ble_gatt_chr_def characteristics[4]{};
ble_gatt_svc_def services[4]{};
uint16_t notify_handle = 0;
uint16_t connection = no_connection;
uint8_t address_type = 0;
bool notifications = false;

struct Incoming {
    uint16_t id = 0;
    uint16_t total = 0;
    uint16_t received = 0;
    uint8_t opcode = 0;
    int64_t expires_at = 0;
    std::array<uint8_t, max_payload> payload{};
};
Incoming incoming;

uint16_t get_u16(const uint8_t* value) {
    return value[0] | (static_cast<uint16_t>(value[1]) << 8);
}

void put_u16(uint8_t* target, uint16_t value) {
    target[0] = value & 0xff;
    target[1] = value >> 8;
}

int read_pairing_mode(uint16_t, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (context->op != BLE_GATT_ACCESS_OP_READ_CHR) return BLE_ATT_ERR_WRITE_NOT_PERMITTED;
    constexpr uint8_t direct_gatt = 2;
    return os_mbuf_append(context->om, &direct_gatt, sizeof(direct_gatt)) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

void respond(uint16_t handle, uint8_t opcode, uint16_t id, const uint8_t* payload, uint16_t length) {
    for (uint16_t offset = 0; offset < length;) {
        std::array<uint8_t, frame_size> frame{version, opcode};
        const auto count = std::min<size_t>(length - offset, frame_size - header_size);
        put_u16(frame.data() + 2, id);
        put_u16(frame.data() + 4, length);
        put_u16(frame.data() + 6, offset);
        std::memcpy(frame.data() + header_size, payload + offset, count);
        auto* packet = ble_hs_mbuf_from_flat(frame.data(), header_size + count);
        if (!packet) {
            ESP_LOGW(tag, "Notification allocation failed");
            return;
        }
        const int result = ble_gatts_notify_custom(handle, notify_handle, packet);
        if (result != 0) {
            ESP_LOGW(tag, "GATT notify failed: %d", result);
            return;
        }
        offset += count;
    }
}

int receive(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (context->op != BLE_GATT_ACCESS_OP_WRITE_CHR) return BLE_ATT_ERR_READ_NOT_PERMITTED;
    if (handle != connection) return BLE_ATT_ERR_UNLIKELY;
    if (!notifications) return BLE_ATT_ERR_UNLIKELY;
    const size_t length = OS_MBUF_PKTLEN(context->om);
    if (length <= header_size || length > frame_size) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    std::array<uint8_t, frame_size> frame{};
    if (os_mbuf_copydata(context->om, 0, length, frame.data()) != 0) return BLE_ATT_ERR_UNLIKELY;

    const uint16_t id = get_u16(frame.data() + 2);
    const uint16_t total = get_u16(frame.data() + 4);
    const uint16_t offset = get_u16(frame.data() + 6);
    const size_t count = length - header_size;
    if (!id) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    const auto reject = [handle, id](uint8_t reason) {
        incoming = {};
        respond(handle, nack, id, &reason, 1);
        return 0;
    };
    if (frame[0] != version) return reject(1);
    if (!total || total > max_payload || offset + count > total) return reject(2);
    if (frame[1] == live_probe) {
        if (total != 1 || count != 1 || offset != 0 || frame[header_size] != version) return reject(2);
        respond(handle, live_capabilities, id, &version, 1);
        return 0;
    }
    if (frame[1] != ping) return reject(3);
    if (total != nonce_size) return reject(2);
    const int64_t now = esp_timer_get_time();
    if (now >= incoming.expires_at) incoming = {};
    if (offset == 0 && incoming.id == 0) {
        incoming.id = id;
        incoming.total = total;
        incoming.opcode = frame[1];
    }
    if (incoming.id != id || incoming.opcode != frame[1] || incoming.total != total || incoming.received != offset) return reject(2);
    std::memcpy(incoming.payload.data() + offset, frame.data() + header_size, count);
    incoming.received += count;
    incoming.expires_at = now + fragment_timeout_us;
    if (incoming.received == incoming.total) {
        incoming.payload[nonce_size] = board_code;
        respond(handle, pong, id, incoming.payload.data(), nonce_size + 1);
        ESP_LOGI(tag, "PING/PONG id=%u target=%s", id, CONFIG_IDF_TARGET);
        incoming = {};
    }
    return 0;
}

int receive_live(uint16_t handle, const uint8_t* frame, size_t size) {
    if (handle != connection || !notifications) return BLE_ATT_ERR_UNLIKELY;
    if (size != header_size + kido_live::request_size) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    const auto id = get_u16(frame + 2);
    if (frame[0] != version || frame[1] != live_request || !id || get_u16(frame + 4) != kido_live::request_size ||
        get_u16(frame + 6) != 0) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    const auto result = live_or_provision(handle, frame + header_size);
    respond(handle, live_response, id, result.data(), result.size());
    return 0;
}

bool advertise();

int gap_event(ble_gap_event* event, void*) {
    kido_ble_program::gap(*event);
    switch (event->type) {
        case BLE_GAP_EVENT_CONNECT:
            if (event->connect.status == 0) connection = event->connect.conn_handle;
            else advertise();
            break;
        case BLE_GAP_EVENT_DISCONNECT:
            kido_ichi_provisioning::disconnected(event->disconnect.conn.conn_handle);
            kido_live::disconnected(event->disconnect.conn.conn_handle);
            ESP_LOGI(tag, "BLE disconnected, reason=%d", event->disconnect.reason);
            kido_ota_permission::finish_security(event->disconnect.conn.conn_handle);
            kido_ota_permission::reset();
            kido_ble_ota::reset();
            connection = no_connection;
            incoming = {};
            notifications = false;
            if (kido_ble_ota::state != kido_ble_ota::scheduled) advertise();
            break;
        case BLE_GAP_EVENT_ADV_COMPLETE:
            if (connection == no_connection) advertise();
            break;
        case BLE_GAP_EVENT_SUBSCRIBE:
            if (event->subscribe.conn_handle == connection && event->subscribe.attr_handle == notify_handle) {
                notifications = event->subscribe.cur_notify;
                if (!notifications) {
                    incoming = {};
                    kido_live::disconnected(event->subscribe.conn_handle);
                }
            }
            break;
        case BLE_GAP_EVENT_ENC_CHANGE:
            kido_ota_permission::security_changed(event->enc_change.conn_handle, event->enc_change.status);
            if (!kido_ble_program::authenticated(event->enc_change.conn_handle)) kido_live::disconnected(event->enc_change.conn_handle);
            break;
        case BLE_GAP_EVENT_REPEAT_PAIRING:
            if (!event->repeat_pairing.cur_authenticated && event->repeat_pairing.new_authenticated) {
                ble_gap_conn_desc peer{};
                if (ble_gap_conn_find(event->repeat_pairing.conn_handle, &peer) == 0 &&
                    ble_store_util_delete_peer(&peer.peer_id_addr) == 0) return BLE_GAP_REPEAT_PAIRING_RETRY;
            }
            return BLE_GAP_REPEAT_PAIRING_IGNORE;
        case BLE_GAP_EVENT_PASSKEY_ACTION:
            if (event->passkey.conn_handle == connection && event->passkey.params.action == BLE_SM_IOACT_DISP) {
                ble_sm_io passkey{};
                passkey.action = BLE_SM_IOACT_DISP;
                passkey.passkey = esp_random() % 1'000'000;
                ESP_LOGI(tag, "Mã ghép đôi Bluetooth: %06lu", static_cast<unsigned long>(passkey.passkey));
                ble_sm_inject_io(connection, &passkey);
            }
            break;
        default: break;
    }
    return 0;
}

bool advertise() {
    ble_hs_adv_fields fields{};
    fields.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
    fields.uuids128 = &service_uuid;
    fields.num_uuids128 = 1;
    fields.uuids128_is_complete = 1;
    ble_hs_adv_fields response{};
    response.name = reinterpret_cast<const uint8_t*>(name);
    response.name_len = std::strlen(name);
    response.name_is_complete = 1;
    ble_gap_adv_params parameters{};
    parameters.conn_mode = BLE_GAP_CONN_MODE_UND;
    parameters.disc_mode = BLE_GAP_DISC_MODE_GEN;
    // Short advertising intervals help Windows rediscover the board after OTA.
    parameters.itvl_min = 32;
    parameters.itvl_max = 48;
    if (ble_gap_adv_set_fields(&fields) != 0 || ble_gap_adv_rsp_set_fields(&response) != 0 ||
        ble_gap_adv_start(address_type, nullptr, BLE_HS_FOREVER, &parameters, gap_event, nullptr) != 0) {
        ESP_LOGE(tag, "Could not advertise Kido BLE service");
        return false;
    }
    return true;
}

void sync_host() {
    if (ble_hs_util_ensure_addr(0) == 0 && ble_hs_id_infer_auto(0, &address_type) == 0) {
        kido_ble_ota::advertising_ready = advertise();
    } else ESP_LOGE(tag, "BLE address setup failed");
}

void host_task(void*) {
    nimble_port_run();
    nimble_port_freertos_deinit();
}

void check_host(int result) {
    if (result != 0) {
        ESP_LOGE(tag, "NimBLE setup failed: %d", result);
        std::abort();
    }
}

#ifdef KIDO_HAS_PROGRAM
void program_task(void*) {
    ESP_LOGI(tag, "Starting standalone Blockly program, enabled=%d", kido_live::persistent_enabled());
    kido_run_program();
    ESP_LOGI(tag, "Standalone Blockly program exited, enabled=%d", kido_live::persistent_enabled());
    vTaskDelete(nullptr);
}
#endif
} // namespace

static void init_ble();

extern "C" void app_main() {
    if (!kido_ble_ota::has_supported_layout()) {
        ESP_LOGE(tag, "Incompatible OTA partitions. Install the full firmware over USB.");
        esp_ota_img_states_t state;
        if (esp_ota_get_state_partition(esp_ota_get_running_partition(), &state) == ESP_OK &&
            state == ESP_OTA_IMG_PENDING_VERIFY) {
            esp_ota_mark_app_invalid_rollback_and_reboot();
        }
        return;
    }
    const auto nvs_result = nvs_flash_init();
    if (nvs_result == ESP_OK) kido_ble_ota::load_ticket();
    kido_ble_ota::check_running_image();
    kido_live::initialize();
    ESP_ERROR_CHECK(xTaskCreate(kido_live::watchdog, "kido_live", 3072, nullptr, 6, nullptr) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM);
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 512, 0, 0, nullptr, 0));
    ESP_ERROR_CHECK(uart_set_baudrate(UART_NUM_0, 115200));
    ESP_ERROR_CHECK(xTaskCreate(usb_task, "kido_usb", 3072, nullptr, 5, nullptr) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM);
    if (nvs_result != ESP_OK) {
        ESP_LOGE(tag, "BLE unavailable: %s", esp_err_to_name(nvs_result));
    } else {
        init_ble();
    }
#ifdef KIDO_HAS_PROGRAM
    ESP_ERROR_CHECK(xTaskCreate(program_task, "kido_program", 4096, nullptr, 4, nullptr) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM);
#endif
    kido_ble_ota::startup_ready = true;
}

static void init_ble() {
    ESP_ERROR_CHECK(nimble_port_init());
    ble_svc_gap_init();
    ble_svc_gatt_init();
    uint8_t mac[6]{};
    ESP_ERROR_CHECK(esp_read_mac(mac, ESP_MAC_BT));
    constexpr char hex[] = "0123456789ABCDEF";
    constexpr size_t prefix = sizeof("KIDO-ESP32-") - 1;
    name[prefix - 1] = '-';
    for (size_t i = 0; i < sizeof(mac); ++i) {
        name[prefix + i * 2] = hex[mac[i] >> 4];
        name[prefix + i * 2 + 1] = hex[mac[i] & 15];
    }
    check_host(ble_svc_gap_device_name_set(name));

    characteristics[0].uuid = &receive_uuid.u;
    characteristics[0].access_cb = receive;
    // This public endpoint handles PING and capability discovery. Live commands use the protected application channel.
    characteristics[0].flags = BLE_GATT_CHR_F_WRITE;
    characteristics[1].uuid = &notify_uuid.u;
    characteristics[1].flags = BLE_GATT_CHR_F_NOTIFY;
    characteristics[1].val_handle = &notify_handle;
    characteristics[1].access_cb = receive;
    characteristics[2].uuid = &pairing_uuid.u;
    characteristics[2].flags = BLE_GATT_CHR_F_READ;
    characteristics[2].access_cb = read_pairing_mode;
    services[0].type = BLE_GATT_SVC_TYPE_PRIMARY;
    services[0].uuid = &service_uuid.u;
    services[0].characteristics = characteristics;
    kido_ble_program::setup(services[1], &program_service_uuid.u, &program_receive_uuid.u, &program_notify_uuid.u, receive_live);
    kido_ble_ota::setup(services[2], &ota_service_uuid.u, &ota_control_uuid.u, &ota_data_uuid.u,
                       &ota_status_uuid.u, &ota_identity_uuid.u, &ota_permission_uuid.u, board_code);
    check_host(ble_gatts_count_cfg(services));
    check_host(ble_gatts_add_svcs(services));

    ble_hs_cfg.sync_cb = sync_host;
    ble_hs_cfg.sm_io_cap = BLE_HS_IO_DISPLAY_ONLY;
    ble_hs_cfg.sm_sc = 1;
    ble_hs_cfg.sm_mitm = 1;
    ble_hs_cfg.sm_bonding = 1;
    ble_hs_cfg.sm_our_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
    ble_hs_cfg.sm_their_key_dist = BLE_SM_PAIR_KEY_DIST_ENC | BLE_SM_PAIR_KEY_DIST_ID;
    ble_hs_cfg.store_status_cb = ble_store_util_status_rr;
    ble_store_config_init();
    nimble_port_freertos_init(host_task);
}
