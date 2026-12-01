import type { roverRemoteCodes } from "./remote";

const number = (name: string, value: number, min: number, max: number, precision: number) =>
  ({ type: "field_number", name, value, min, max, precision });

const speed = number("SPEED", 30, 0, 100, 1);
const statement = (type: string, message0: string, args0: object[] = []) =>
  ({ type, message0, args0, style: "drive", previousStatement: null, nextStatement: null, inputsInline: true });

const options = (name: string, choices: string[][]) => ({ type: "field_dropdown", name, options: choices });
const direction = options("DIRECTION", [["tiến", "forward"], ["lùi", "backward"], ["rẽ trái", "turn_left"], ["rẽ phải", "turn_right"]]);
const port = options("PORT", [["S1", "1"], ["S2", "2"]]);
const seconds = number("SECONDS", 1, 0.001, 60, 0.001);
const ratio = [number("LEFT", 1, 0, 100, 0.01), number("RIGHT", 1, 0, 100, 0.01)];
const color = (name: string, value = "#33CCFF") => ({ type: "kido_field_rover_color", name, color: value });

export const roverMovementBlocks = [
  statement("kido_rover_move", "di chuyển %1 với tốc độ %2 %%", [direction, speed]),
  statement("kido_rover_move_timed", "di chuyển %1 với tốc độ %2 %% trong %3 giây", [direction, speed, seconds]),
  statement("kido_rover_wheels", "tốc độ bánh trái %1 %% bánh phải %2 %%", [
    number("LEFT", 30, -100, 100, 1), number("RIGHT", 30, -100, 100, 1),
  ]),
  statement("kido_rover_stop", "dừng Rover"),
  statement("kido_rover_speed_ratio", "đặt tỉ lệ tốc độ trái %1 phải %2", ratio),
  statement("kido_rover_save_ratio", "lưu tỉ lệ tốc độ trái %1 phải %2 vào bo mạch", ratio),
];

export const roverServoBlocks = [
  statement("kido_rover_servo", "đặt servo %1 ở góc %2 °", [
    port, number("ANGLE", 90, 0, 180, 1),
  ]),
  statement("kido_rover_servo360", "quay servo 360° %1 ở tốc độ %2 %%", [port, number("SPEED", 0, -100, 100, 1)]),
];

export const roverLightBlocks = [
  statement("kido_rover_rgb", "đặt LED RGB %1 thành màu %2", [
    options("INDEX", [["tất cả", "0"], ...Array.from({ length: 6 }, (_, i) => [String(i + 1), String(i + 1)])]),
    color("COLOR"),
  ]),
  statement("kido_rover_white_led", "đèn trắng %1 %2", [
    options("INDEX", [["cả hai", "0"], ["bên trái", "1"], ["bên phải", "2"]]),
    options("STATE", [["bật", "1"], ["tắt", "0"]]),
  ]),
  statement("kido_rover_rgb_all", "đặt tất cả LED RGB thành màu %1", [color("COLOR")]),
  { ...statement("kido_rover_rgb_array", "đặt màu từng LED RGB"), inputsInline: false,
    message1: "LED 1 %1 LED 2 %2 LED 3 %3", args1: [1, 2, 3].map((index) => color("COLOR" + index, "#000000")),
    message2: "LED 4 %1 LED 5 %2 LED 6 %3", args2: [4, 5, 6].map((index) => color("COLOR" + index, "#000000")) },
];

export const roverSensorBlocks = [
  { type: "kido_rover_distance", message0: "khoảng cách (cm)", output: "Number", style: "input" },
  { type: "kido_rover_line_pattern", message0: "mắt dò đường 1 %1 2 %2 3 %3 4 %4",
    args0: [1, 2, 3, 4].map((index) => options("S" + index, [["đen", "1"], ["trắng", "0"]])),
    output: "Boolean", style: "input" },
  { type: "kido_rover_distance_check", message0: "khoảng cách %1 %2 cm",
    args0: [options("OP", [["<", "LT"], [">", "GT"], ["=", "EQ"]]), number("CM", 10, 0, 400, 0.1)],
    output: "Boolean", style: "input", inputsInline: true },
  { type: "kido_rover_line_value", message0: "giá trị mắt dò đường %1",
    args0: [options("INDEX", ["1", "2", "3", "4"].map((index) => [index, index]))], output: "Number", style: "input" },
];

const remoteLabels: Record<string, string> = { UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→", SETUP: "SETUP" };
const remoteButtons: readonly `${keyof typeof roverRemoteCodes}`[] = [
  "A", "B", "C", "D", "E", "F", "UP", "DOWN", "LEFT", "RIGHT", "SETUP", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9",
];
const remote = options("BUTTON", remoteButtons.map((key) => [remoteLabels[key] ?? key, key]));
export const roverRemoteBlocks = [
  { type: "kido_rover_ir_event", message0: "khi nhận mã hồng ngoại, lưu vào %1 %2",
    args0: [options("VARIABLE", ["v1", "v2", "v3", "v4", "v5"].map((name) => [name, name])), { type: "input_statement", name: "BODY" }], style: "drive" },
  { type: "kido_rover_ir_button", message0: "mã nút hồng ngoại %1", args0: [remote], output: "Number", style: "input" },
  { type: "kido_rover_ir_received", message0: "đã nhận nút hồng ngoại %1", args0: [remote], output: "Boolean", style: "input" },
  statement("kido_rover_ir_clear", "xóa mã hồng ngoại đã nhận"),
];

const legacyRoverBlocks = [
  statement("kido_rover_forward", "tiến với tốc độ %1 %%", [speed]),
  statement("kido_rover_timed", "tiến với tốc độ %1 %% trong %2 giây", [speed, number("SECONDS", 1, 0.001, 60, 0.001)]),
  statement("kido_rover_delay", "chờ %1 ms", [number("MS", 1000, 0, 60000, 1)]),
  statement("kido_rover_backward", "lùi với tốc độ %1 %%", [speed]),
  statement("kido_rover_left", "rẽ trái với tốc độ %1 %%", [speed]),
  statement("kido_rover_right", "rẽ phải với tốc độ %1 %%", [speed]),
  { type: "kido_rover_line", message0: "mắt dò đường %1 thấy vạch đen",
    args0: [options("INDEX", ["1", "2", "3", "4"].map((index) => [index, index]))], output: "Boolean", style: "input" },
];

export const roverBlockDefinitions = [
  ...legacyRoverBlocks, ...roverMovementBlocks, ...roverServoBlocks, ...roverLightBlocks, ...roverSensorBlocks, ...roverRemoteBlocks,
];
