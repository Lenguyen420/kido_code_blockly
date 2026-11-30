import { roverBlocks, roverLightBlocks, roverMovementBlocks, roverSensorBlocks, roverServoBlocks } from "@/core/extensions/rover/blocks";
import type { JsonObject, JsonValue } from "@/types/studio";

const supported = new Set([
  "kido_start", "kido_forever", "kido_delay", "kido_log", "kido_repeat", "kido_if", "kido_set",
  "kido_variable", "kido_number", "kido_boolean", "kido_text", "kido_math", "kido_compare",
  "kido_gpio_mode", "kido_gpio_write", "kido_gpio_read", "kido_led", "kido_sensor",
  "kido_pwm", "kido_servo", "kido_motor", "kido_wifi", "kido_publish",
  "kido_wait_seconds", "kido_change", "kido_led_toggle", "kido_abs", "kido_minmax", "kido_logic", "kido_not",
  ...[...roverBlocks, ...roverMovementBlocks, ...roverServoBlocks, ...roverLightBlocks, ...roverSensorBlocks].map(({ type }) => type),
]);

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
    if (block.fields !== undefined && !isObject(block.fields)) return false;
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
