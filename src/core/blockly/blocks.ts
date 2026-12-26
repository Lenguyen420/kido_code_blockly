import { isYolobit } from "@/core/boards/yolobit";
import * as Blockly from "blockly";
import "blockly/blocks";
import * as vi from "blockly/msg/vi";
import type { BoardId } from "@/types/studio";

import type { BlockGroup } from "./theme";
import type { ExtensionId } from "@/core/extensions/catalog";
import { extensionToolbox, managedBlockDefinitions } from "@/core/extensions/manager";
import { HomebitPinField, homebitPinField } from "@/core/extensions/homebit-v3/pin-field";
import { booleanShadow as truth, numberShadow as numeric, textShadow, sharedBlocks, toolboxBlock as block, toolboxCategory as category } from "./toolbox-items";
import { RoverColorField } from "./rover-color-field";
import { ichiIoTToolbox, registerIchiIoTBlocks } from "./ichi-iot-blocks";
import { basicPeripheralItems, inputPeripheralItems, ledPeripheralItems, musicPeripheralItems, peripheralDefinitions } from "./peripheral-blocks";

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
  Blockly.fieldRegistry.register(homebitPinField, HomebitPinField);
  registerIchiIoTBlocks();
  Blockly.common.defineBlocksWithJsonArray([
    ...managedBlockDefinitions,
    ...peripheralDefinitions,
    // Legacy Kido definitions keep existing projects and templates editable.
    { type: "kido_start", message0: "khi bắt đầu %1", args0: [body("BODY")], style: "program" },
    { type: "kido_forever", message0: "lặp mãi %1", args0: [body("BODY")], style: "loops" },
    statement("kido_delay", "chờ %1 ms", [value("MS", "Number")], "program"),
    statement("kido_wait_seconds", "chờ %1 giây", [value("SECONDS", "Number")], "program"),
    statement("kido_log", "ghi nhật ký %1", [value("VALUE")], "text"),
    { ...statement("kido_repeat", "lặp %1 lần %2", [value("COUNT", "Number"), body("BODY")], "loops"), inputsInline: false },
    statement("kido_wait_until", "chờ đến khi %1", [value("TEST", "Boolean")], "loops"),
    { ...statement("kido_while", "lặp %1 %2 %3", [
      options("MODE", [["trong khi", "WHILE"], ["đến khi", "UNTIL"]]), value("TEST", "Boolean"), body("BODY"),
    ], "loops"), inputsInline: false },
    { ...statement("kido_count", "đếm %1 từ %2 đến %3 bước %4 %5", [
      variable, value("FROM", "Number"), value("TO", "Number"), value("STEP", "Number"), body("BODY"),
    ], "loops"), inputsInline: false },
    { ...statement("kido_each", "với mỗi số %1 trong danh sách %2 %3", [
      variable, value("LIST", "Array"), body("BODY"),
    ], "loops"), inputsInline: false },
    statement("kido_loop_flow", "%1 vòng lặp", [
      options("FLOW", [["thoát", "BREAK"], ["tiếp tục", "CONTINUE"]]),
    ], "loops"),
    { ...statement("kido_if", "nếu %1 %2 nếu không %3", [value("TEST", "Boolean"), body("THEN"), body("ELSE")], "logic"), inputsInline: false },
    statement("kido_set", "đặt %1 thành %2", [variable, value("VALUE", "Number")], "variables"),
    statement("kido_change", "tăng %1 thêm %2", [variable, value("VALUE", "Number")], "variables"),
    expression("kido_variable", "giá trị %1", [variable], "Number", "variables"),
    expression("kido_number", "%1", [{ type: "field_number", name: "VALUE", value: 0 }], "Number", "math"),
    expression("kido_boolean", "%1", [options("VALUE", [["bật / đúng", "TRUE"], ["tắt / sai", "FALSE"]])], "Boolean", "logic"),
    expression("kido_text", "văn bản %1", [{ type: "field_input", name: "VALUE", text: "Xin chào" }], "String", "text"),
    expression("kido_text_join", "ghép %1 với %2", [value("A", "String"), value("B", "String")], "String", "text"),
    expression("kido_math", "%1 %2 %3", [value("A", "Number"), options("OP", [["+", "ADD"], ["−", "SUB"], ["×", "MUL"], ["÷", "DIV"]]), value("B", "Number")], "Number", "math"),
    expression("kido_abs", "trị tuyệt đối của %1", [value("A", "Number")], "Number", "math"),
    expression("kido_minmax", "giá trị %1 trong %2 và %3", [options("OP", [["nhỏ nhất", "MIN"], ["lớn nhất", "MAX"]]), value("A", "Number"), value("B", "Number")], "Number", "math"),
    expression("kido_logic", "%1 %2 %3", [value("A", "Boolean"), options("OP", [["và", "AND"], ["hoặc", "OR"]]), value("B", "Boolean")], "Boolean", "logic"),
    expression("kido_not", "phủ định %1", [value("A", "Boolean")], "Boolean", "logic"),
    expression("kido_compare", "%1 %2 %3", [value("A", "Number"), options("OP", [["<", "LT"], ["≤", "LE"], ["=", "EQ"], ["≥", "GE"], [">", "GT"], ["≠", "NE"]]), value("B", "Number")], "Boolean", "logic"),
    statement("kido_gpio_mode", "chọn GPIO %1 làm %2", [pin, options("MODE", [["đầu ra", "OUTPUT"], ["đầu vào", "INPUT"]])], "gpio"),
    statement("kido_gpio_write", "ghi GPIO %1 giá trị %2", [pin, value("VALUE", "Boolean")], "gpio"),
    expression("kido_gpio_read", "đọc GPIO %1", [pin], "Boolean", "input"),
    statement("kido_led", "đặt LED ngoài %1", [value("VALUE", "Boolean")], "led"),
    statement("kido_led_toggle", "đảo trạng thái LED ngoài", [], "led"),
    expression("kido_yolo_button", "nút %1 đang được nhấn?", [options("BUTTON", [["A", "a"], ["B", "b"]])], "Boolean", "input"),
    { type: "kido_button_event", message0: "khi nút %1 được nhấn %2", args0: [options("BUTTON", [["A", "a"], ["B", "b"]]), body("BODY")], style: "input" },
    statement("kido_yolo_tone", "phát âm %1 Hz trong %2 ms", [
      { type: "field_number", name: "FREQUENCY", value: 440, min: 100, max: 5000, precision: 1 },
      { type: "field_number", name: "MS", value: 250, min: 1, max: 1000, precision: 1 },
    ], "music"),
    statement("kido_yolo_image", "hiện hình %1 trên LED ma trận", [
      options("IMAGE", [["mặt cười", "HAPPY"], ["mặt buồn", "SAD"], ["trái tim", "HEART"]]),
    ], "led"),
    statement("kido_yolo_clear", "xóa LED ma trận", [], "led"),
    expression("kido_sensor", "ánh sáng ảo (%)", [], "Number", "input"),
    expression("kido_elapsed", "thời gian chạy chương trình (ms)", [], "Number", "input"),
    statement("kido_timer_reset", "đặt lại bộ đếm giờ", [], "input"),
    expression("kido_timer_read", "đọc bộ đếm giờ (ms)", [], "Number", "input"),
    expression("kido_adc_read", "đọc ADC GPIO %1 (0–4095)", [{ ...pin, value: 4 }], "Number", "input"),
    { type: "kido_esp_buttons", message0: "nút ESP32 · A tại GPIO %1 · B tại GPIO %2", args0: [
      { ...pin, name: "A", value: 4 }, { ...pin, name: "B", value: 5 },
    ], style: "gpio", tooltip: "Đặt một khối cấu hình riêng trên vùng lập trình. Nút A và B nối GPIO đã chọn xuống GND khi nhấn." },
    { type: "kido_esp_buzzer", message0: "loa thụ động ESP32 tại GPIO %1", args0: [{ ...pin, value: 10 }], style: "gpio",
      tooltip: "Đặt một khối cấu hình riêng trên vùng lập trình để các lệnh âm thanh dùng GPIO đã chọn." },
    { type: "kido_esp_matrix", message0: "ma trận WS2812 5×5 ESP32 tại GPIO %1, dây %2", args0: [
      { ...pin, value: 7 }, options("LAYOUT", [["zíc zắc", "SERPENTINE"], ["cùng chiều", "ROWS"]]),
    ], style: "gpio", tooltip: "Đặt một khối cấu hình riêng trên vùng lập trình. Chọn GPIO DATA và thứ tự nối LED của ma trận." },
    statement("kido_pwm", "PWM GPIO %1 mức %2 (%)", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_servo", "servo GPIO %1 góc %2", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_motor", "động cơ GPIO %1 và GPIO %2 tốc độ %3 (%)", [pin, { ...pin, name: "REVERSE", value: 4 }, value("VALUE", "Number")], "drive"),
    statement("kido_wifi", "bật Wi-Fi mẫu", [], "network"),
    statement("kido_ble_start", "bật trao đổi Bluetooth LE", [], "bluetooth"),
    statement("kido_ble_send", "gửi văn bản BLE %1", [value("TEXT", "String")], "bluetooth"),
    { ...statement("kido_ble_receive", "nếu có tin nhắn BLE %1", [body("BODY")], "bluetooth"), inputsInline: false },
    expression("kido_ble_message", "văn bản BLE nhận được", [], "String", "bluetooth"),
    expression("kido_ble_connected", "BLE sẵn sàng trao đổi?", [], "Boolean", "bluetooth"),
    statement("kido_ble_connect", "kết nối Bluetooth với %1", [value("NAME", "String")], "bluetooth"),
    statement("kido_ble_nearby", "kết nối Bluetooth với thiết bị gần nhất", [], "bluetooth"),
    statement("kido_ble_disconnect", "ngắt kết nối Bluetooth", [], "bluetooth"),
    statement("kido_ble_send_number", "gửi số %1 qua Bluetooth", [value("VALUE", "Number")], "bluetooth"),
    statement("kido_ble_send_pair", "gửi tên %1 = %2 qua Bluetooth", [value("NAME", "String"), value("VALUE", "Number")], "bluetooth"),
    { type: "kido_ble_event", message0: "khi Bluetooth %1 %2", args0: [options("TRIGGER", [
      ["nhận số", "number"], ["nhận chuỗi", "string"], ["nhận tên và giá trị", "name_value"],
      ["kết nối", "connected"], ["ngắt kết nối", "disconnected"],
    ]), body("BODY")], style: "bluetooth" },
    expression("kido_ble_event_number", "số vừa nhận qua Bluetooth", [], "Number", "bluetooth"),
    expression("kido_ble_event_text", "chuỗi vừa nhận qua Bluetooth", [], "String", "bluetooth"),
    expression("kido_ble_event_name", "tên vừa nhận qua Bluetooth", [], "String", "bluetooth"),
    expression("kido_ble_gamepad", "mã nút %1 trên tay cầm", [options("KEY", [
      ["↑", "!B516"], ["↓", "!B615"], ["←", "!B714"], ["→", "!B813"],
      ["1", "!B11:"], ["2", "!B219"], ["3", "!B318"], ["4", "!B417"],
    ])], "String", "bluetooth"),
    statement("kido_publish", "gửi IoT mẫu tới %1 giá trị %2", [{ type: "field_input", name: "CHANNEL", text: "V1" }, value("VALUE")], "network"),
  ]);
  initialized = true;
}

export function toolbox(extensions: readonly ExtensionId[], board: BoardId): Blockly.utils.toolbox.ToolboxInfo {
  const yolo = isYolobit(board);
  const extra = extensionToolbox(extensions, board);
  return { kind: "categoryToolbox", contents: [
    category("Cơ bản", "program", [
      ...basicPeripheralItems, block("kido_yolo_image"), block("kido_display_pattern"),
      block("kido_delay", { MS: numeric(1000) }), block("kido_wait_seconds", { SECONDS: numeric(1) }),
      block("kido_yolo_clear"), sharedBlocks.log, block("kido_start"), block("kido_forever"),
    ]),
    category("Ngõ vào", "input", [
      block("kido_yolo_button"), ...inputPeripheralItems.slice(0, 4),
      block("kido_elapsed"), block("kido_timer_reset"), block("kido_timer_read"),
      ...inputPeripheralItems.slice(4), block("kido_button_event"),
    ]),
    category("GPIO", "gpio", [
      block("kido_gpio_mode"), block("kido_gpio_write", { VALUE: truth() }), block("kido_gpio_read"),
      ...(!yolo ? [
        { ...block("kido_adc_read"), fields: { PIN: board === "esp32-devkit-v1" ? 34 : 4 } },
        block("kido_esp_buttons"), { ...block("kido_esp_buzzer"), fields: { PIN: board === "esp32-devkit-v1" ? 25 : 10 } },
        { ...block("kido_esp_matrix"), fields: { PIN: board === "esp32-devkit-v1" ? 23 : 7 } },
      ] : []),
      block("kido_sensor"),
    ]),
    category("Âm nhạc", "music", musicPeripheralItems),
    category("LED", "led", [...ledPeripheralItems, block("kido_led", { VALUE: truth() }), block("kido_led_toggle")]),
    category("Bluetooth", "bluetooth", [
      block("kido_ble_connect", { NAME: textShadow("ohstem-yolobit") }), block("kido_ble_nearby"), block("kido_ble_connected"),
      block("kido_ble_send_number", { VALUE: numeric(0) }), block("kido_ble_send", { TEXT: textShadow("Xin chào") }),
      block("kido_ble_send_pair", { NAME: textShadow("nhiệt độ"), VALUE: numeric(0) }),
      ...["number", "string", "name_value", "connected", "disconnected"].map((TRIGGER) => ({ ...block("kido_ble_event"), fields: { TRIGGER } })),
      block("kido_ble_event_number"), block("kido_ble_event_text"), block("kido_ble_event_name"),
      block("kido_ble_gamepad"), block("kido_ble_disconnect"),
      ...(!yolo ? [block("kido_ble_start"), block("kido_ble_receive"), block("kido_ble_message")] : []),
    ]),
    category("ICHI IOT", "ichiIot", ichiIoTToolbox),
    category("Vòng lặp", "loops", [
      block("kido_wait_until"), block("controls_repeat_ext", { TIMES: numeric(10) }), block("kido_while"),
      block("kido_count", { FROM: numeric(1), TO: numeric(10), STEP: numeric(1) }),
      block("kido_each", { LIST: { block: { type: "lists_create_with", extraState: { itemCount: 3 },
        inputs: { ADD0: numeric(1), ADD1: numeric(2), ADD2: numeric(3) } } } }),
      block("kido_loop_flow"),
    ]),
    category("Logic", "logic", [
      block("controls_if", { IF0: { block: { type: "logic_compare", inputs: { B: numeric(0) } } } }),
      block("controls_if", { IF0: { block: { type: "logic_compare", inputs: { B: textShadow("") } } } }),
      block("controls_if"), block("controls_if", undefined, { hasElse: true }),
      block("kido_if", { TEST: truth() }), block("kido_compare", { A: numeric(0), B: numeric(0) }),
      block("logic_compare"), block("logic_operation"), block("logic_negate"), block("logic_boolean"),
    ]),
    category("Biến", "variables", [block("kido_set", { VALUE: numeric(0) }), block("kido_change", { VALUE: numeric(1) }), block("kido_variable")]),
    category("Tính toán", "math", [
      block("math_number"), block("math_arithmetic", { A: numeric(0), B: numeric(1) }),
      block("kido_math", { A: numeric(0), B: numeric(1) }),
      block("math_round", { NUM: numeric(3.5) }), block("math_modulo", { DIVIDEND: numeric(10), DIVISOR: numeric(3) }),
      block("kido_abs", { A: numeric(-5) }), block("kido_minmax", { A: numeric(5), B: numeric(10) }),
    ]),
    category("Chữ viết", "text", [
      block("text"), block("kido_text_join", { A: textShadow("Xin "), B: textShadow("chào") }),
      block("text_length", { VALUE: textShadow("Xin chào") }), block("text_isEmpty", { VALUE: textShadow("") }), sharedBlocks.log,
    ]),
    ...extra,
  ] };
}
