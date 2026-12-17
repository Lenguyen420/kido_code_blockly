import type { BlockGroup } from "./theme";
import { gestureNames, melodyNames, noteNames, peripheralCommands, peripheralReads } from "@/core/ir/peripherals";
import { booleanShadow, numberShadow, textShadow, toolboxBlock } from "./toolbox-items";

type Operation = keyof typeof peripheralCommands | keyof typeof peripheralReads;
type Argument = {
  json: Record<string, unknown>;
  expression: "number" | "text" | "boolean";
  defaultValue: number | string | boolean;
  options?: readonly string[];
};

const number = (name: string, value: number): Argument => ({
  json: { type: "input_value", name, check: "Number" }, expression: "number", defaultValue: value,
});
const text = (name: string, value: string): Argument => ({
  json: { type: "input_value", name, check: "String" }, expression: "text", defaultValue: value,
});
const flag = (name: string, label: string): Argument => ({
  json: { type: "field_checkbox", name, checked: false }, expression: "boolean", defaultValue: false, options: [label],
});
const options = (name: string, items: readonly (readonly [string, string])[]): Argument => ({
  json: { type: "field_dropdown", name, options: items }, expression: "text",
  defaultValue: items[0][1], options: items.map(([, value]) => value),
});
const plainOptions = (name: string, items: readonly string[]) => options(name, items.map((item) => [item, item]));
const button = options("BUTTON", [["A", "a"], ["B", "b"]]);
const beats = options("BEATS", [["1 nhịp", "4"], ["½ nhịp", "2"], ["¼ nhịp", "1"], ["2 nhịp", "8"], ["4 nhịp", "16"]]);
const ticks: Argument = { ...beats, expression: "number", defaultValue: 4 };
const color = number("COLOR", 0xff0000);
const column = number("X", 1);
const row = number("Y", 1);

function definition(type: string, op: Operation, style: BlockGroup, message0: string, args: Argument[] = [], output?: "Number" | "Boolean" | "String") {
  const json = {
    type, style, message0, args0: args.map(({ json }) => json), inputsInline: true,
    ...(output ? { output } : { previousStatement: null, nextStatement: null }),
  };
  const inputs = Object.fromEntries(args.filter(({ json }) => json.type === "input_value").map(({ json, defaultValue }) => [
    String(json.name), typeof defaultValue === "number" ? numberShadow(defaultValue)
      : typeof defaultValue === "boolean" ? booleanShadow(defaultValue) : textShadow(defaultValue),
  ]));
  return { json, op, args, output, flyout: toolboxBlock(type, inputs) };
}

const patternRows = ["A", "B", "C", "D", "E"].map((rowName, y) => Array.from({ length: 5 }, (_, x) => ({
  type: "field_checkbox", name: rowName + x, checked: false, alt: `LED cột ${x + 1} hàng ${y + 1}`,
})));
export const patternCells = patternRows.map((cells) => cells.map(({ name }) => name));
const patternBlock = {
  type: "kido_display_pattern", style: "program", message0: "hiện hình tự vẽ",
  previousStatement: null, nextStatement: null,
  ...Object.fromEntries(patternRows.flatMap((cells, index) => [
    [`message${index + 1}`, "%1 %2 %3 %4 %5"],
    [`args${index + 1}`, cells],
  ])),
};

const noteField = {
  type: "kido_music_note_value", style: "music", output: "String", message0: "%1",
  args0: [{ type: "field_dropdown", name: "PITCH",
    options: [3, 4, 5, 2, 6, 7].flatMap((octave) => noteNames.map((note) => [note + octave, note + octave])),
  }],
};
const colorBlock = {
  type: "kido_matrix_color", style: "led", output: "Number", message0: "%1",
  args0: [{ type: "kido_field_rover_color", name: "COLOR", color: "#FF0000" }],
};

const basic = [
  definition("kido_display_number", "displayNumber", "program", "hiện số %1 trên ma trận", [number("VALUE", 0)]),
  definition("kido_display_text", "displayText", "program", "hiện chữ %1 trên ma trận", [text("VALUE", "Xin chào")]),
];
const input = [
  definition("kido_button_count", "buttonCount", "input", "số lần nhấn nút %1", [button], "Number"),
  definition("kido_pin_touched", "touch", "input", "chân P%1 được chạm?", [
    { ...plainOptions("PIN", ["0", "1", "2"]), expression: "number", defaultValue: 0 },
  ], "Boolean"),
  definition("kido_gesture", "gesture", "input", "tư thế hiện tại là %1?", [
    options("GESTURE", ["lắc", "hướng lên", "hướng xuống", "lệch trái", "lệch phải", "ngửa", "úp", "rơi tự do"].map((label, index) => [label, gestureNames[index]])),
  ], "Boolean"),
  definition("kido_shake", "shake", "input", "phát hiện lắc với độ nhạy %1", [number("THRESHOLD", 15)], "Boolean"),
  definition("kido_temperature", "temperature", "input", "nhiệt độ bo mạch (°C)", [], "Number"),
  definition("kido_light_level", "brightness", "input", "mức ánh sáng (%)", [], "Number"),
  definition("kido_acceleration", "acceleration", "input", "gia tốc theo trục %1", [plainOptions("AXIS", ["x", "y", "z"])], "Number"),
];
const music = [
  definition("kido_music_melody", "melody", "music", "phát giai điệu %1 · chờ phát xong %2", [
    plainOptions("MELODY", melodyNames), flag("WAIT", "Chờ phát xong"),
  ]),
  definition("kido_music_note", "note", "music", "phát nốt %1 với độ dài %2", [text("NOTE", "G3"), ticks]),
  definition("kido_music_rest", "rest", "music", "nghỉ nhạc trong %1", [ticks]),
  definition("kido_music_stop", "stopMusic", "music", "dừng phát nhạc"),
  definition("kido_music_tone", "tone", "music", "phát âm %1 Hz trong %2 ms", [number("HZ", 440), number("MS", 1000)]),
  definition("kido_music_set_tempo", "tempo", "music", "đặt nhịp %1 tick, %2 nhịp mỗi phút", [number("TICKS", 4), number("BPM", 120)]),
  definition("kido_music_reset", "resetMusic", "music", "đặt lại tốc độ phát nhạc"),
  definition("kido_music_tempo", "tempo", "music", "tốc độ phát nhạc (nhịp/phút)", [], "Number"),
];
const led = [
  definition("kido_matrix_pixel", "pixel", "led", "đổi LED cột %1 hàng %2 thành màu %3", [column, row, color]),
  definition("kido_matrix_off", "pixelOff", "led", "tắt LED cột %1 hàng %2", [column, row]),
  definition("kido_matrix_fill", "fill", "led", "đổi tất cả LED thành màu %1", [color]),
  definition("kido_matrix_graph", "graph", "led", "vẽ biểu đồ %1 trên tổng %2", [number("VALUE", 0), number("TOTAL", 100)]),
  definition("kido_matrix_brightness", "brightness", "led", "đặt độ sáng ma trận thành %1 %%", [number("VALUE", 100)]),
  definition("kido_matrix_rgb", "rgb", "led", "tạo màu từ đỏ %1 lục %2 lam %3 (0–255)", [
    number("R", 50), number("G", 50), number("B", 50),
  ], "Number"),
];

const entries = [...basic, ...input, ...music, ...led];
export const peripheralDefinitions = [...entries.map(({ json }) => json), patternBlock, noteField, colorBlock];
export const peripheralBlockSpecs = new Map(entries.map((entry) => [entry.json.type, entry]));
export const basicPeripheralItems = basic.map(({ flyout }) => flyout);
export const inputPeripheralItems = input.map(({ flyout }) => flyout);
export const ledPeripheralItems = led.map(({ flyout }) => flyout.inputs && "COLOR" in flyout.inputs
  ? { ...flyout, inputs: { ...flyout.inputs, COLOR: { shadow: { type: colorBlock.type, fields: { COLOR: "#FF0000" } } } } }
  : flyout);
export const musicPeripheralItems = [
  music[0].flyout,
  { ...music[0].flyout, fields: { WAIT: "TRUE" } },
  toolboxBlock(noteField.type),
  { ...music[1].flyout, inputs: { NOTE: { shadow: { type: noteField.type, fields: { PITCH: "G3" } } } } },
  ...music.slice(2).map(({ flyout }) => flyout),
];
