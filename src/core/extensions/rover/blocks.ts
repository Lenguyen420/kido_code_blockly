const number = (name: string, value: number, min: number, max: number, precision: number) =>
  ({ type: "field_number", name, value, min, max, precision });

const speed = number("SPEED", 30, 0, 100, 1);
const statement = (type: string, message0: string, args0: object[] = []) =>
  ({ type, message0, args0, style: "drive", previousStatement: null, nextStatement: null, inputsInline: true });

const options = (name: string, choices: string[][]) => ({ type: "field_dropdown", name, options: choices });

export const roverMovementBlocks = [
  statement("kido_rover_backward", "lùi với tốc độ %1 %%", [speed]),
  statement("kido_rover_left", "rẽ trái với tốc độ %1 %%", [speed]),
  statement("kido_rover_right", "rẽ phải với tốc độ %1 %%", [speed]),
];

export const roverServoBlocks = [
  statement("kido_rover_servo", "đặt servo %1 ở góc %2 °", [
    options("PORT", [["S1", "1"], ["S2", "2"]]), number("ANGLE", 90, 0, 180, 1),
  ]),
];

export const roverLightBlocks = [
  statement("kido_rover_rgb", "đặt LED RGB %1 thành màu %2", [
    options("INDEX", [["tất cả", "0"], ...Array.from({ length: 6 }, (_, i) => [String(i + 1), String(i + 1)])]),
    { type: "field_input", name: "COLOR", text: "#33CCFF" },
  ]),
];

export const roverSensorBlocks = [
  { type: "kido_rover_distance", message0: "khoảng cách (cm)", output: "Number", style: "input" },
  { type: "kido_rover_line", message0: "mắt dò đường %1 thấy vạch đen",
    args0: [options("INDEX", ["1", "2", "3", "4"].map((index) => [index, index]))], output: "Boolean", style: "input" },
];

export const roverBlocks = [
  statement("kido_rover_forward", "tiến với tốc độ %1 %%", [speed]),
  statement("kido_rover_timed", "tiến với tốc độ %1 %% trong %2 giây", [speed, number("SECONDS", 1, 0.001, 60, 0.001)]),
  statement("kido_rover_stop", "dừng Rover"),
  statement("kido_rover_delay", "chờ %1 ms", [number("MS", 1000, 0, 60000, 1)]),
];

export const roverBlockDefinitions = [
  ...roverBlocks, ...roverMovementBlocks, ...roverServoBlocks, ...roverLightBlocks, ...roverSensorBlocks,
];
