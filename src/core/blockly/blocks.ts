import { isYolobit } from "@/core/boards/yolobit";
import * as Blockly from "blockly";
import "blockly/blocks";
import * as vi from "blockly/msg/vi";
import type { BoardId } from "@/types/studio";

import type { BlockGroup } from "./theme";
import type { ExtensionId } from "@/core/extensions/catalog";
import { extensionToolbox, managedBlockDefinitions } from "@/core/extensions/manager";
import { booleanShadow as truth, numberShadow as numeric, textShadow, sharedBlocks, toolboxBlock as block, toolboxCategory as category } from "./toolbox-items";
import { RoverColorField } from "./rover-color-field";

const pin = { type: "field_number", name: "PIN", value: 2, min: 0, max: 48, precision: 1 };
const value = (name: string, check?: string) => ({ type: "input_value", name, check });
const body = (name: string) => ({ type: "input_statement", name });
const options = (name: string, items: [string, string][]) => ({ type: "field_dropdown", name, options: items });
const variable = options("NAME", ["v1", "v2", "v3", "v4", "v5"].map((name) => [name, name]));
const statement = (type: string, message0: string, args0: object[], style: BlockGroup) =>
  ({ type, message0, args0, style, previousStatement: null, nextStatement: null, inputsInline: true });
const expression = (type: string, message0: string, args0: object[], output: string, style: BlockGroup) =>
  ({ type, message0, args0, output, style, inputsInline: true });

let initialized = false;
export function registerBlocks() {
  if (initialized) return;
  Blockly.setLocale(Object.fromEntries(Object.entries(vi).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
  Blockly.fieldRegistry.register("kido_field_rover_color", RoverColorField);
  Blockly.common.defineBlocksWithJsonArray([
    ...managedBlockDefinitions,
    // Legacy Kido definitions keep existing projects and templates editable.
    { type: "kido_start", message0: "khi bắt đầu %1", args0: [body("BODY")], style: "program" },
    { type: "kido_forever", message0: "lặp mãi %1", args0: [body("BODY")], style: "loops" },
    statement("kido_delay", "chờ %1 ms", [value("MS", "Number")], "program"),
    statement("kido_wait_seconds", "chờ %1 giây", [value("SECONDS", "Number")], "program"),
    statement("kido_log", "ghi nhật ký %1", [value("VALUE")], "text"),
    { ...statement("kido_repeat", "lặp %1 lần %2", [value("COUNT", "Number"), body("BODY")], "loops"), inputsInline: false },
    { ...statement("kido_if", "nếu %1 %2 nếu không %3", [value("TEST", "Boolean"), body("THEN"), body("ELSE")], "logic"), inputsInline: false },
    statement("kido_set", "đặt %1 thành %2", [variable, value("VALUE", "Number")], "variables"),
    statement("kido_change", "tăng %1 thêm %2", [variable, value("VALUE", "Number")], "variables"),
    expression("kido_variable", "giá trị %1", [variable], "Number", "variables"),
    expression("kido_number", "%1", [{ type: "field_number", name: "VALUE", value: 0 }], "Number", "math"),
    expression("kido_boolean", "%1", [options("VALUE", [["bật / đúng", "TRUE"], ["tắt / sai", "FALSE"]])], "Boolean", "logic"),
    expression("kido_text", "văn bản %1", [{ type: "field_input", name: "VALUE", text: "Xin chào" }], "String", "text"),
    expression("kido_math", "%1 %2 %3", [value("A", "Number"), options("OP", [["+", "ADD"], ["−", "SUB"], ["×", "MUL"], ["÷", "DIV"]]), value("B", "Number")], "Number", "math"),
    expression("kido_abs", "trị tuyệt đối của %1", [value("A", "Number")], "Number", "math"),
    expression("kido_minmax", "giá trị %1 trong %2 và %3", [options("OP", [["nhỏ nhất", "MIN"], ["lớn nhất", "MAX"]]), value("A", "Number"), value("B", "Number")], "Number", "math"),
    expression("kido_logic", "%1 %2 %3", [value("A", "Boolean"), options("OP", [["và", "AND"], ["hoặc", "OR"]]), value("B", "Boolean")], "Boolean", "logic"),
    expression("kido_not", "phủ định %1", [value("A", "Boolean")], "Boolean", "logic"),
    expression("kido_compare", "%1 %2 %3", [value("A", "Number"), options("OP", [["<", "LT"], ["≤", "LE"], ["=", "EQ"], ["≥", "GE"], [">", "GT"], ["≠", "NE"]]), value("B", "Number")], "Boolean", "logic"),
    statement("kido_gpio_mode", "chọn GPIO %1 làm %2", [pin, options("MODE", [["đầu ra", "OUTPUT"], ["đầu vào", "INPUT"]])], "gpio"),
    statement("kido_gpio_write", "ghi GPIO %1 giá trị %2", [pin, value("VALUE", "Boolean")], "gpio"),
    expression("kido_gpio_read", "đọc GPIO %1", [pin], "Boolean", "gpio"),
    statement("kido_led", "đặt LED ngoài %1", [value("VALUE", "Boolean")], "gpio"),
    statement("kido_led_toggle", "đảo trạng thái LED ngoài", [], "gpio"),
    expression("kido_sensor", "ánh sáng ảo (%)", [], "Number", "input"),
    expression("kido_adc_read", "đọc ADC GPIO %1 (0–4095)", [{ ...pin, value: 4 }], "Number", "input"),
    statement("kido_pwm", "PWM GPIO %1 mức %2 (%)", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_servo", "servo GPIO %1 góc %2", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_motor", "động cơ GPIO %1 và GPIO %2 tốc độ %3 (%)", [pin, { ...pin, name: "REVERSE", value: 4 }, value("VALUE", "Number")], "drive"),
    statement("kido_wifi", "bật Wi-Fi mẫu", [], "network"),
    statement("kido_ble_start", "bật trao đổi Bluetooth LE", [], "network"),
    statement("kido_ble_send", "gửi văn bản BLE %1", [value("TEXT", "String")], "network"),
    { ...statement("kido_ble_receive", "nếu có tin nhắn BLE %1", [body("BODY")], "network"), inputsInline: false },
    expression("kido_ble_message", "văn bản BLE nhận được", [], "String", "network"),
    expression("kido_ble_connected", "BLE sẵn sàng trao đổi?", [], "Boolean", "network"),
    statement("kido_publish", "gửi IoT mẫu tới %1 giá trị %2", [{ type: "field_input", name: "CHANNEL", text: "V1" }, value("VALUE")], "network"),
  ]);
  initialized = true;
}

export function toolbox(extensions: readonly ExtensionId[], board: BoardId): Blockly.utils.toolbox.ToolboxInfo {
  const extra = extensionToolbox(extensions, board);
  return { kind: "categoryToolbox", contents: [
    category("Chương trình", "program", [block("kido_start"), block("kido_delay", { MS: numeric(500) }), block("kido_wait_seconds", { SECONDS: numeric(1) })]),
    category("Vòng lặp", "loops", [block("kido_forever"), sharedBlocks.repeat]),
    category("Logic", "logic", [sharedBlocks.condition, block("logic_boolean"), sharedBlocks.compare]),
    category("Tính toán", "math", [block("math_number"), block("math_arithmetic", { A: numeric(0), B: numeric(1) })]),
    category("Văn bản", "text", [block("text"), sharedBlocks.log]),
    category("Biến", "variables", [block("kido_set", { VALUE: numeric(0) }), block("kido_change", { VALUE: numeric(1) }), block("kido_variable")]),
    category("Đầu vào", "input", [block("kido_sensor"), ...(isYolobit(board) ? [] : [{
      ...block("kido_adc_read"), fields: { PIN: board === "esp32-devkit-v1" ? 34 : 4 },
    }])]),
    category("GPIO và LED", "gpio", [block("kido_gpio_mode"), block("kido_gpio_write", { VALUE: truth() }), block("kido_gpio_read"), block("kido_led", { VALUE: truth() }), block("kido_led_toggle")]),
    ...(isYolobit(board) ? [] : [category("Bluetooth LE", "network", [
      block("kido_ble_start"), block("kido_ble_connected"), block("kido_ble_receive"), block("kido_ble_message"),
      block("kido_ble_send", { TEXT: textShadow("Xin chào") }),
    ])]),
    ...extra,
  ] };
}
