import { numberShadow, textShadow, toolboxBlock, toolboxCategory } from "@/core/blockly/toolbox-items";
import { roverRemoteCodes } from "../rover/remote";
import { isYolobit } from "@/core/boards/yolobit";
import type { BoardId } from "@/types/studio";

const dropdown = (name: string, options: string[][]) => ({ type: "field_dropdown", name, options });
const pinOptions = [
  ...[0, 1, 2, 3, 4, 6, 10, 13, 14, 15, 16].map((n) => [`P${n}`, String(n)]),
  ...Array.from({ length: 49 }, (_, n) => [`GPIO ${n}`, `G${n}`]),
];
const pin = (initial: number) => ({
  type: "kido_field_homebit_pin", name: "PIN", options: pinOptions, defaultValue: String(initial),
});
const value = (name: string, check?: string) => ({ type: "input_value", name, check });
const remote = dropdown("BUTTON", Object.keys(roverRemoteCodes).map((name) => [name, name]));
const variables = dropdown("VARIABLE", [["tín hiệu", "v1"], ...["v2", "v3", "v4", "v5"].map((name) => [name, name])]);
const style = "homebit";
type BlockArg = { type: string; name: string; options?: string[][]; defaultValue?: string; color?: string; check?: string };

function statement(type: string, message0: string, args0: BlockArg[] = []) {
  return { type, message0, args0, style, inputsInline: true, previousStatement: null, nextStatement: null };
}

function expression(type: string, output: "Number" | "Boolean", message0: string, args0: BlockArg[] = []) {
  return { type, output, message0, args0, style, inputsInline: true };
}

export const homebitBlocks = [
  expression("kido_homebit_light", "Number", "đọc cảm biến ánh sáng (%%) chân %1", [pin(0)]),
  {
    type: "kido_homebit_ir_event", style, message0: "nếu cảm biến IR %1 nhận được %2 %3",
    args0: [pin(1), variables, { type: "input_statement", name: "BODY" }],
    message1: "từ remote", tooltip: "Lưu mã nút nhận được vào biến đã chọn. Tín hiệu là biến v1.",
  },
  expression("kido_homebit_ir_button", "Number", "nút %1", [remote]),
  expression("kido_homebit_ir_received", "Boolean", "cảm biến IR %1 đọc được nút %2 trên remote", [pin(1), remote]),
  statement("kido_homebit_ir_clear", "xóa tín hiệu remote đã thu được tại %1", [pin(1)]),
  expression("kido_homebit_fire", "Boolean", "cảm biến chân %1 phát hiện có lửa", [pin(2)]),
  statement("kido_homebit_fan", "bật quạt chân %1 với tốc độ (0–100) %2 %%", [pin(10), value("SPEED", "Number")]),
  statement("kido_homebit_rgb", "LED RGB chân %1 đổi màu LED %2 thành %3", [pin(14), dropdown("INDEX", [["tất cả", "0"], ...[1, 2, 3, 4].map((n) => [String(n), String(n)])]),
    { type: "kido_field_rover_color", name: "COLOR", color: "#ff0000" }]),
  expression("kido_homebit_motion", "Boolean", "cảm biến PIR chân %1 phát hiện có người", [pin(16)]),
  statement("kido_homebit_dht_measure", "cập nhật cảm biến nhiệt độ và độ ẩm DHT20"),
  expression("kido_homebit_dht_read", "Number", "đọc %1 từ cảm biến DHT20", [dropdown("DATA", [["nhiệt độ", "temperature"], ["độ ẩm", "humidity"]])]),
  statement("kido_homebit_lcd_backlight", "%1 đèn màn hình LCD1602", [dropdown("STATE", [["bật", "on"], ["tắt", "off"]])]),
  statement("kido_homebit_lcd_display", "hiện lên LCD1602 %1 tại x %2 y %3", [value("TEXT"), value("X", "Number"), value("Y", "Number")]),
  statement("kido_homebit_lcd_clear", "xóa màn hình LCD1602"),
  statement("kido_homebit_alarm", "phát âm thanh cảnh báo"),
];

const shadows: Record<string, Parameters<typeof toolboxBlock>[1]> = {
  kido_homebit_lcd_display: { TEXT: textShadow("Hello"), X: numberShadow(0), Y: numberShadow(0) },
  kido_homebit_fan: { SPEED: numberShadow(70) },
};

export const homebitToolbox = toolboxCategory("HOME:BIT V3", style,
  homebitBlocks.map(({ type }) => ({
    ...toolboxBlock(type, shadows[type]),
    fields: type === "kido_homebit_ir_button" || type === "kido_homebit_ir_received" ? { BUTTON: "A" } : undefined,
  })),
);

export const homebitI2cBlock = {
  type: "kido_homebit_esp_i2c", style, message0: "HOME:BIT I²C · SDA GPIO %1 · SCL GPIO %2 · LCD %3",
  args0: [
    { type: "field_number", name: "SDA", value: 21, min: 0, max: 48, precision: 1 },
    { type: "field_number", name: "SCL", value: 22, min: 0, max: 48, precision: 1 },
    dropdown("LCD", ["21", "27", "3F"].map((address) => ["0x" + address, address])),
  ],
  tooltip: "Đặt khối riêng trên vùng làm việc để cấu hình DHT20 và LCD1602 trên ESP32.",
};

export const homebitEspPins = {
  "esp32-devkit-v1": { fire: 26, motion: 33, light: 34, fan: 25, rgb: 23, ir: 27, sda: 21, scl: 22, buzzer: 18 },
  "esp32-s3": { fire: 6, motion: 5, light: 4, fan: 11, rgb: 12, ir: 13, sda: 8, scl: 9, buzzer: 18 },
  "esp32-c3": { fire: 3, motion: 4, light: 0, fan: 10, rgb: 7, ir: 6, sda: 8, scl: 9, buzzer: 5 },
} as const;

export function homebitToolboxForBoard(board: BoardId) {
  if (isYolobit(board)) return homebitToolbox;
  const defaults = homebitEspPins[board];
  const pinByType: Record<string, number> = {
    kido_homebit_fire: defaults.fire, kido_homebit_motion: defaults.motion,
    kido_homebit_light: defaults.light, kido_homebit_fan: defaults.fan, kido_homebit_rgb: defaults.rgb,
    kido_homebit_ir_received: defaults.ir, kido_homebit_ir_clear: defaults.ir, kido_homebit_ir_event: defaults.ir,
  };
  return toolboxCategory(homebitToolbox.name, style, [
    { ...toolboxBlock(homebitI2cBlock.type), fields: { SDA: defaults.sda, SCL: defaults.scl, LCD: "21" } },
    { ...toolboxBlock("kido_esp_buzzer"), fields: { PIN: defaults.buzzer } },
    ...homebitToolbox.contents.map((item) => "type" in item && typeof item.type === "string" && item.type in pinByType
      ? { ...item, fields: { ...item.fields, PIN: "G" + pinByType[item.type] } } : item),
  ]);
}
