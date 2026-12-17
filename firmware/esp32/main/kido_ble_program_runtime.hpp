#pragma once

#include "kido_ble_program.hpp"
#include <atomic>
#include <cstring>
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

extern "C" {
#include "host/ble_hs.h"
#include "host/ble_sm.h"
#include "host/ble_store.h"
#include "nimble/nimble_port.h"
#include "os/os_mbuf.h"
}

namespace kido_ble_program {
constexpr size_t capacity = 4;
constexpr char tag[] = "kido_ble_app";
std::atomic<bool> enabled{false};
std::atomic<uint32_t> ready_session{0};
// These values are owned by the NimBLE host task.
uint32_t session = 0;
uint16_t connection = BLE_HS_CONN_HANDLE_NONE;
uint16_t notify_handle = 0;
bool subscribed = false;
QueueHandle_t inbox = nullptr;
StaticQueue_t inbox_state{};
alignas(KidoBleMessage) std::array<uint8_t, capacity * sizeof(KidoBleMessage)> inbox_storage{};

struct Outgoing {
    ble_npl_event event{};
    std::atomic<bool> busy{false};
    uint32_t session = 0;
    KidoBleMessage message{};
};
std::array<Outgoing, capacity> outbox{};
ble_npl_event disconnect_event{};
std::atomic<uint32_t> disconnect_session{0};

void terminate_connection(ble_npl_event*) {
    const auto target = disconnect_session.exchange(0);
    if (target && target == ready_session.load() && connection != BLE_HS_CONN_HANDLE_NONE) {
        ble_gap_terminate(connection, BLE_ERR_REM_USER_CONN_TERM);
    }
}

bool authenticated(uint16_t handle) {
    ble_gap_conn_desc peer{};
    return handle != BLE_HS_CONN_HANDLE_NONE && ble_gap_conn_find(handle, &peer) == 0 &&
        peer.sec_state.encrypted && peer.sec_state.authenticated;
}

bool has_authenticated_bond(uint16_t handle) {
    ble_gap_conn_desc peer{};
    if (ble_gap_conn_find(handle, &peer) != 0) return false;
    ble_store_key_sec lookup{};
    lookup.peer_addr = peer.peer_id_addr;
    ble_store_value_sec bond{};
    return ble_store_read_our_sec(&lookup, &bond) == 0 && bond.ltk_present && bond.authenticated;
}

void update_ready() {
    ready_session.store(subscribed && authenticated(connection) ? session : 0);
}

using LiveReceive = int (*)(uint16_t, const uint8_t*, size_t);
LiveReceive live_receive = nullptr;

int write_text(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (context->op != BLE_GATT_ACCESS_OP_WRITE_CHR) return BLE_ATT_ERR_WRITE_NOT_PERMITTED;
    const size_t size = OS_MBUF_PKTLEN(context->om);
    if (size == 0 || size > kido_ble_text_limit) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    KidoBleMessage message{};
    message.size = size;
    if (os_mbuf_copydata(context->om, 0, size, message.data.data()) != 0) return BLE_ATT_ERR_UNLIKELY;
    if (static_cast<uint8_t>(message.data[0]) == 0xff && live_receive) {
        if (handle != connection || !authenticated(handle)) return BLE_ATT_ERR_INSUFFICIENT_AUTHEN;
        return live_receive(handle, reinterpret_cast<const uint8_t*>(message.data.data()) + 1, size - 1);
    }
    if (!enabled.load()) return BLE_ATT_ERR_WRITE_NOT_PERMITTED;
    if (handle != connection || !authenticated(handle)) return BLE_ATT_ERR_INSUFFICIENT_AUTHEN;
    if (!subscribed) return BLE_ATT_ERR_UNLIKELY;
    return xQueueSend(inbox, &message, 0) == pdPASS ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

int read_enabled(uint16_t, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (context->op != BLE_GATT_ACCESS_OP_READ_CHR) return BLE_ATT_ERR_WRITE_NOT_PERMITTED;
    const uint8_t status = enabled.load() ? 1 : 0;
    return os_mbuf_append(context->om, &status, sizeof(status)) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

void notify(ble_npl_event* event) {
    auto& outgoing = *static_cast<Outgoing*>(ble_npl_event_get_arg(event));
    if (outgoing.session == ready_session.load() && authenticated(connection)) {
        auto* packet = ble_hs_mbuf_from_flat(outgoing.message.data.data(), outgoing.message.size);
        if (!packet || ble_gatts_notify_custom(connection, notify_handle, packet) != 0) {
            ESP_LOGW(tag, "Không gửi được thông báo BLE");
        }
    }
    outgoing.busy.store(false);
}

void setup(ble_gatt_svc_def& service, const ble_uuid_t* service_uuid,
           const ble_uuid_t* receive_uuid, const ble_uuid_t* notify_uuid, LiveReceive live) {
    live_receive = live;
    static ble_gatt_chr_def characteristics[3]{};
    inbox = xQueueCreateStatic(capacity, sizeof(KidoBleMessage), inbox_storage.data(), &inbox_state);
    for (auto& outgoing : outbox) ble_npl_event_init(&outgoing.event, notify, &outgoing);
    ble_npl_event_init(&disconnect_event, terminate_connection, nullptr);
    characteristics[0].uuid = receive_uuid;
    characteristics[0].access_cb = write_text;
    characteristics[0].flags = BLE_GATT_CHR_F_WRITE | BLE_GATT_CHR_F_WRITE_ENC | BLE_GATT_CHR_F_WRITE_AUTHEN;
    characteristics[1].uuid = notify_uuid;
    characteristics[1].access_cb = read_enabled;
    characteristics[1].flags = BLE_GATT_CHR_F_NOTIFY | BLE_GATT_CHR_F_READ;
    characteristics[1].val_handle = &notify_handle;
    service.type = BLE_GATT_SVC_TYPE_PRIMARY;
    service.uuid = service_uuid;
    service.characteristics = characteristics;
}

void gap(const ble_gap_event& event) {
    switch (event.type) {
        case BLE_GAP_EVENT_CONNECT:
            if (event.connect.status == 0) {
                connection = event.connect.conn_handle;
                if (++session == 0) ++session;
            }
            break;
        case BLE_GAP_EVENT_DISCONNECT:
            ready_session.store(0);
            connection = BLE_HS_CONN_HANDLE_NONE;
            subscribed = false;
            xQueueReset(inbox);
            break;
        case BLE_GAP_EVENT_SUBSCRIBE:
            if (event.subscribe.conn_handle == connection && event.subscribe.attr_handle == notify_handle) {
                subscribed = event.subscribe.cur_notify;
                if (!subscribed) xQueueReset(inbox);
                update_ready();
                if (subscribed && enabled.load() && ready_session.load() == 0 && has_authenticated_bond(connection)) {
                    const int result = ble_gap_security_initiate(connection);
                    if (result != 0 && result != BLE_HS_EALREADY) ESP_LOGW(tag, "Không khởi tạo được ghép đôi BLE: %d", result);
                }
            }
            break;
        case BLE_GAP_EVENT_ENC_CHANGE:
            if (event.enc_change.conn_handle == connection) update_ready();
            break;
        default: break;
    }
}
} // namespace kido_ble_program

void kido_ble_start() {
    kido_ble_program::enabled.store(true);
}

void kido_ble_disconnect() {
    using namespace kido_ble_program;
    uint32_t pending = 0;
    const auto active = ready_session.load();
    if (active && disconnect_session.compare_exchange_strong(pending, active)) {
        ble_npl_eventq_put(nimble_port_get_dflt_eventq(), &disconnect_event);
    }
}

bool kido_ble_connected() {
    return kido_ble_program::enabled.load() && kido_ble_program::ready_session.load() != 0;
}

bool kido_ble_receive(KidoBleMessage& message) {
    return kido_ble_connected() && xQueueReceive(kido_ble_program::inbox, &message, 0) == pdPASS;
}

bool kido_ble_send(std::string_view text) {
    using namespace kido_ble_program;
    const auto target = ready_session.load();
    if (!enabled.load() || target == 0 || text.empty() || text.size() > kido_ble_text_limit) return false;
    for (auto& outgoing : outbox) {
        bool available = false;
        if (!outgoing.busy.compare_exchange_strong(available, true)) continue;
        outgoing.session = target;
        outgoing.message.size = text.size();
        std::memcpy(outgoing.message.data.data(), text.data(), text.size());
        ble_npl_eventq_put(nimble_port_get_dflt_eventq(), &outgoing.event);
        return true;
    }
    return false;
}
