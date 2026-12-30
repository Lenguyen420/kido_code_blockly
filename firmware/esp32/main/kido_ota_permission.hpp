#pragma once

#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_timer.h"

extern "C" {
#include "host/ble_hs.h"
#include "nimble/nimble_port.h"
#include "os/os_mbuf.h"
}

namespace kido_ota_permission {
#if CONFIG_IDF_TARGET_ESP32C3
constexpr auto boot_pin = GPIO_NUM_9;
#else
constexpr auto boot_pin = GPIO_NUM_0;
#endif

constexpr uint16_t no_peer = BLE_HS_CONN_HANDLE_NONE;
constexpr char tag[] = "kido_ota_permission";
enum State : uint8_t { idle, waiting, securing, granted, expired, unavailable };
enum Purpose : uint8_t { ota = 1, provision = 3, erase = 4 };
Purpose purpose = ota;
ble_npl_callout timer{};
uint16_t peer = no_peer;
uint16_t securing_peer = no_peer;
State state = idle;
int64_t deadline = 0;
int64_t pressed_since = 0;
bool released = false;
bool retry_token = false;

bool encrypted(uint16_t handle) {
    ble_gap_conn_desc connection{};
    return ble_gap_conn_find(handle, &connection) == 0 && connection.sec_state.encrypted;
}

bool secured(uint16_t handle) {
    return securing_peer != handle && encrypted(handle);
}

void finish_security(uint16_t handle) {
    if (handle != securing_peer) return;
    securing_peer = no_peer;
    // Keep the authenticated pairing policy for the separate Blockly text service.
    ble_hs_cfg.sm_io_cap = BLE_HS_IO_DISPLAY_ONLY;
    ble_hs_cfg.sm_mitm = 1;
}

void security_changed(uint16_t handle, int status) {
    if (handle == securing_peer) ESP_LOGI(tag, "BLE encryption procedure finished, status=%d", status);
    finish_security(handle);
    if (status != 0 && handle == peer && state == securing) state = unavailable;
}

int request_security(uint16_t handle) {
    if (encrypted(handle) || securing_peer == handle) return 0;
    securing_peer = handle;
    ble_hs_cfg.sm_io_cap = BLE_HS_IO_NO_INPUT_OUTPUT;
    ble_hs_cfg.sm_mitm = 0;
    const int result = ble_gap_security_initiate(handle);
    if (result == 0 || result == BLE_HS_EALREADY) return 0;
    finish_security(handle);
    return result;
}

void reset() {
    ble_npl_callout_stop(&timer);
    peer = no_peer;
    state = idle;
    retry_token = false;
}

bool input_is_safe() {
    gpio_io_config_t config{};
    return gpio_get_io_config(boot_pin, &config) == ESP_OK && !config.oe;
}

void tick(ble_npl_event*) {
    if (state != waiting && state != securing && state != granted) return;
    const auto now = esp_timer_get_time();
    if (now >= deadline) {
        state = expired;
        return;
    }
    if (state == waiting) {
        if (!input_is_safe()) {
            state = unavailable;
            return;
        }
        if (gpio_get_level(boot_pin)) {
            released = true;
            pressed_since = 0;
        } else if (released) {
            if (pressed_since == 0) pressed_since = now;
            if (now - pressed_since >= 1'000'000) {
                if (request_security(peer) != 0) {
                    state = unavailable;
                    return;
                }
                state = securing;
            }
        }
    }
    if (state == securing && secured(peer)) {
        state = granted;
        deadline = now + 15'000'000;
    }
    ble_npl_callout_reset(&timer, ble_npl_time_ms_to_ticks32(state == granted ? 100 : 40));
}

void grant_provision(uint16_t handle) {
    reset();
    peer = handle;
    purpose = provision;
    state = granted;
    deadline = esp_timer_get_time() + 60'000'000;
    ble_npl_callout_reset(&timer, ble_npl_time_ms_to_ticks32(100));
}

bool allowed(uint16_t handle, Purpose expected) {
    return handle == peer && purpose == expected && state == granted && esp_timer_get_time() < deadline && secured(handle);
}

bool consume(uint16_t handle, Purpose expected = ota) {
    if (!allowed(handle, expected)) return false;
    reset();
    return true;
}

int access(uint16_t handle, uint16_t, ble_gatt_access_ctxt* context, void*) {
    if (context->op == BLE_GATT_ACCESS_OP_READ_CHR) {
        const uint8_t response = handle == peer ? state : idle;
        return os_mbuf_append(context->om, &response, 1) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
    }
    uint8_t request = 0;
    if (OS_MBUF_PKTLEN(context->om) != 1 || os_mbuf_copydata(context->om, 0, 1, &request) != 0) {
        return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    }
    // Used after a restart. Encryption alone grants no permission to write firmware.
    if (request == 2) return request_security(handle) == 0 ? 0 : BLE_ATT_ERR_UNLIKELY;
    if (request == 0) {
        if (handle == peer) reset();
        return 0;
    }
    if ((request != ota && request != provision && request != erase) || (peer != no_peer && handle != peer))
        return BLE_ATT_ERR_UNLIKELY;
    if (request == provision && retry_token && allowed(handle, provision)) {
        retry_token = false;
        return 0;
    }
    reset();
    peer = handle;
    purpose = static_cast<Purpose>(request);
    if (!input_is_safe() || gpio_input_enable(boot_pin) != ESP_OK) {
        state = unavailable;
        return 0;
    }
    released = gpio_get_level(boot_pin) != 0;
    pressed_since = 0;
    state = waiting;
    deadline = esp_timer_get_time() + 45'000'000;
    ble_npl_callout_reset(&timer, ble_npl_time_ms_to_ticks32(40));
    return 0;
}

void setup() {
    ble_npl_callout_init(&timer, nimble_port_get_dflt_eventq(), tick, nullptr);
}
} // namespace kido_ota_permission
