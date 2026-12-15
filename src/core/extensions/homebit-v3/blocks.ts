import { numberShadow, textShadow, toolboxBlock, toolboxCategory, toolboxSection } from "@/core/blockly/toolbox-items";
import { roverRemoteCodes } from "../rover/remote";

const dropdown = (name: string, options: string[][]) => ({ type: "field_dropdown", name, options });
const pin = (initial: number) => dropdown("PIN", [...new Set([initial, 0, 1, 2, 3, 4, 6, 10, 13, 14, 15, 16])].map((n) => [`P${n}`, String(n)]));
const value = (name: string, check?: string) => ({ type: "input_value", name, check });
const remote = dropdown("BUTTON", Object.keys(roverRemoteCodes).map((name) => [name, name]));
const variables = dropdown("VARIABLE", ["v1", "v2", "v3", "v4", "v5"].map((name) => [name, name]));
const style = "signals";
type BlockArg = { type: string; name: string; options?: string[][]; color?: string; check?: string };

function statement(type: string, message0: string, args0: BlockArg[] = []) {
  return { type, message0, args0, style, inputsInline: true, previousStatement: null, nextStatement: null };
}

function expression(type: string, output: "Number" | "Boolean", message0: string, args0: BlockArg[] = []) {
  return { type, output, message0, args0, style, inputsInline: true };
}

export const homebitBlocks = [
  expression("kido_homebit_fire", "Boolean", "phát hiện lửa tại %1", [pin(2)]),
  expression("kido_homebit_motion", "Boolean", "phát hiện chuyển động tại %1", [pin(16)]),
  expression("kido_homebit_light", "Number", "độ sáng tại %1 (%%)", [pin(0)]),
  statement("kido_homebit_dht_measure", "đo nhiệt độ và độ ẩm DHT20"),
  expression("kido_homebit_dht_read", "Number", "giá trị DHT20 %1", [dropdown("DATA", [["nhiệt độ (°C)", "temperature"], ["độ ẩm (%)", "humidity"]])]),
  statement("kido_homebit_lcd_backlight", "%1 đèn nền LCD", [dropdown("STATE", [["bật", "on"], ["tắt", "off"]])]),
  statement("kido_homebit_lcd_display", "hiện trên LCD %1 cột %2 hàng %3", [value("TEXT"), value("X", "Number"), value("Y", "Number")]),
  statement("kido_homebit_lcd_clear", "xóa màn hình LCD"),
  statement("kido_homebit_fan", "quạt tại %1 tốc độ %2 %%", [pin(10), value("SPEED", "Number")]),
  statement("kido_homebit_rgb", "LED RGB tại %1 vị trí %2 màu %3", [pin(14), dropdown("INDEX", [["tất cả", "0"], ...[1, 2, 3, 4].map((n) => [String(n), String(n)])]),
    { type: "kido_field_rover_color", name: "COLOR", color: "#ff0000" }]),
  statement("kido_homebit_alarm", "phát còi báo động"),
  expression("kido_homebit_ir_button", "Number", "mã phím %1", [remote]),
  expression("kido_homebit_ir_received", "Boolean", "mắt hồng ngoại %1 nhận phím %2", [pin(1), remote]),
  statement("kido_homebit_ir_clear", "xóa mã hồng ngoại tại %1", [pin(1)]),
  { type: "kido_homebit_ir_event", message0: "khi mắt hồng ngoại %1 nhận mã, lưu vào %2 %3", style,
    args0: [pin(1), variables, { type: "input_statement", name: "BODY" }] },
];

const shadows: Record<string, Parameters<typeof toolboxBlock>[1]> = {
  kido_homebit_lcd_display: { TEXT: textShadow("Xin chào"), X: numberShadow(0), Y: numberShadow(0) },
  kido_homebit_fan: { SPEED: numberShadow(70) },
};

export const homebitToolbox = toolboxCategory("HOME:BIT V3", style, [
  ...toolboxSection("Cảm biến", homebitBlocks.slice(0, 5).map(({ type }) => toolboxBlock(type))),
  ...toolboxSection("Hiển thị và điều khiển", homebitBlocks.slice(5, 11).map(({ type }) => toolboxBlock(type, shadows[type]))),
  ...toolboxSection("Hồng ngoại", homebitBlocks.slice(11).map(({ type }) => toolboxBlock(type))),
]);
