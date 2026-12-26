import { roverBlockDefinitions } from "@/core/extensions/rover/blocks";
import { yolobitKitBlocks } from "@/core/extensions/yolobit-kits";
import { standardBlockTypes } from "./toolbox-items";
import { peripheralDefinitions } from "./peripheral-blocks";
import { ichiIoTBlockTypes, validIchiBlockFields } from "./ichi-iot-fields";
import type { JsonObject, JsonValue } from "@/types/studio";

const supported = new Set([
  "kido_start", "kido_forever", "kido_delay", "kido_log", "kido_repeat", "kido_if", "kido_set",
  "kido_variable", "kido_number", "kido_boolean", "kido_text", "kido_math", "kido_compare",
  "kido_gpio_mode", "kido_gpio_write", "kido_gpio_read", "kido_led", "kido_sensor", "kido_adc_read",
  "kido_pwm", "kido_servo", "kido_motor", "kido_wifi", "kido_publish",
  "kido_ble_start", "kido_ble_send", "kido_ble_receive", "kido_ble_message", "kido_ble_connected",
  "kido_ble_connect", "kido_ble_nearby", "kido_ble_disconnect", "kido_ble_send_number", "kido_ble_send_pair",
  "kido_ble_event", "kido_ble_event_number", "kido_ble_event_text", "kido_ble_event_name", "kido_ble_gamepad", "kido_button_event",
  "kido_yolo_button", "kido_yolo_tone", "kido_yolo_image", "kido_yolo_clear",
  "kido_elapsed", "kido_timer_reset", "kido_timer_read",
  "kido_wait_until", "kido_while", "kido_count", "kido_each", "kido_loop_flow",
  "kido_text_join",
  "kido_esp_buttons", "kido_esp_buzzer", "kido_esp_matrix",
  "kido_wait_seconds", "kido_change", "kido_led_toggle", "kido_abs", "kido_minmax", "kido_logic", "kido_not",
  ...standardBlockTypes,
  ...peripheralDefinitions.map(({ type }) => type),
  ...ichiIoTBlockTypes,
  ...roverBlockDefinitions.map(({ type }) => type),
  ...yolobitKitBlocks.keys(),
  "kido_homebit_esp_i2c",
]);

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function standardIfElseCount(state: JsonValue | undefined) {
  if (state === undefined || state === null) return 0;
  if (!isObject(state)) return undefined;
  const { elseIfCount = 0, hasElse = false } = state;
  return typeof elseIfCount === "number" && Number.isInteger(elseIfCount) && elseIfCount >= 0 && elseIfCount <= 12 &&
    typeof hasElse === "boolean" ? elseIfCount : undefined;
}

export function listItemCount(state: JsonValue | undefined) {
  if (state === undefined || state === null) return 3;
  if (!isObject(state)) return undefined;
  const { itemCount } = state;
  return typeof itemCount === "number" && Number.isInteger(itemCount) && itemCount >= 0 && itemCount <= 64 ? itemCount : undefined;
}

export function isSupportedWorkspace(workspace: JsonObject) {
  if (workspace.blocks === undefined) return Object.keys(workspace).length === 0;
  const root = workspace.blocks;
  if (!isObject(root) || root.languageVersion !== 0 || !Array.isArray(root.blocks)) return false;
  const pending = [...root.blocks];
  const ids = new Set<string>();
  let count = 0;
  while (pending.length) {
    const block = pending.pop();
    if (++count > 1800 || !isObject(block) || typeof block.type !== "string" || !supported.has(block.type)) return false;
    if (block.id !== undefined) {
      if (typeof block.id !== "string" || !block.id.length || block.id.length > 100 || ids.has(block.id)) return false;
      ids.add(block.id);
    }
    if (block.type === "controls_if") {
      const branches = standardIfElseCount(block.extraState);
      if (branches === undefined) return false;
      if (isObject(block.inputs)) {
        const hasElse = isObject(block.extraState) && block.extraState.hasElse === true;
        for (const name of Object.keys(block.inputs)) {
          if (name === "ELSE" && hasElse) continue;
          const match = /^(?:IF|DO)(0|[1-9]\d*)$/.exec(name);
          if (!match || Number(match[1]) > branches) return false;
        }
      }
    }
    if (block.type === "lists_create_with" && listItemCount(block.extraState) === undefined) return false;
    if (block.fields !== undefined && !isObject(block.fields)) return false;
    if (ichiIoTBlockTypes.has(block.type) && (block.data !== undefined || block.extraState !== undefined ||
      (isObject(block.fields) && !validIchiBlockFields(block.type, block.fields)))) return false;
    if (block.next !== undefined) {
      if (!isObject(block.next) || !isObject(block.next.block)) return false;
      pending.push(block.next.block);
    }
    if (block.inputs === undefined) continue;
    if (!isObject(block.inputs)) return false;
    for (const input of Object.values(block.inputs)) {
      if (!isObject(input)) return false;
      if (input.block !== undefined) pending.push(input.block);
      if (input.shadow !== undefined) pending.push(input.shadow);
    }
  }
  return true;
}
