import { ProgramError, type Expr, type Statement } from "@/core/ir/program";
import { gestureNames, matrixPattern, melodyNames } from "@/core/ir/peripherals";
import type { KitPythonContext } from "../contract";

type Read = Extract<Expr, { kind: "peripheralRead" }>;
type Command = Extract<Statement, { kind: "peripheralCommand" }>;

function option<T extends string>(node: Read | Command, index: number, allowed: readonly T[]) {
  const arg = node.args[index];
  if (arg.kind !== "text" || !allowed.some((value) => value === arg.value)) {
    throw new ProgramError("Tùy chọn khối thiết bị không hợp lệ.", node.blockId);
  }
  return arg.value;
}

export function yolobitPeripheralReaders(node: Read, render: (value: Expr) => string, context: KitPythonContext) {
  const value = () => render(node.args[0]);
  switch (node.op) {
    case "buttonCount": return `_kido_yolo.button_${option(node, 0, ["a", "b"])}.get_presses()`;
    case "touch": {
      const pin = node.args[0];
      if (pin.kind !== "number" || ![0, 1, 2].includes(pin.value)) throw new ProgramError("Chọn chân chạm P0, P1 hoặc P2.", node.blockId);
      return `_kido_yolo.pin${pin.value}.is_touched()`;
    }
    case "gesture": return `_kido_yolo.accelerometer.is_gesture(${JSON.stringify(option(node, 0, gestureNames))})`;
    case "shake": return `_kido_yolo.accelerometer.sensor.shake(int(max(10, min(50, ${value()}))))`;
    case "temperature": return "_kido_yolo.temperature()";
    case "brightness": return "_kido_yolo.light_level()";
    case "acceleration": return `_kido_yolo.accelerometer.get_${option(node, 0, ["x", "y", "z"])}()`;
    case "tempo":
      context.use("music", ["import music"]);
      return "music.get_tempo()[1]";
    case "rgb":
      context.use("rgb", [
        "def _kido_rgb(r, g, b):",
        "    r, g, b = [int(max(0, min(255, c))) for c in (r, g, b)]",
        "    return r * 65536 + g * 256 + b",
      ]);
      return `_kido_rgb(${node.args.map(render).join(", ")})`;
  }
}

export function yolobitPeripheralCommands(node: Command, render: (value: Expr) => string, context: KitPythonContext, limitTime: boolean) {
  const args = node.args.map(render);
  const [a, b, c] = args;
  const coord = (value: string) => `int(max(1, min(5, ${value})))`;
  const color = (value: string) => `('#%06x' % int(max(0, min(16777215, ${value}))))`;
  const music = () => {
    context.use("music", ["import music"]);
  };
  switch (node.op) {
    case "displayNumber": case "displayText": return [`_kido_yolo.display.scroll(str(${a})[:32])`];
    case "displayPattern": {
      const pattern = node.args[0];
      if (pattern.kind !== "text" || !matrixPattern.test(pattern.value)) throw new ProgramError("Hình LED 5×5 không hợp lệ.", node.blockId);
      return [`_kido_yolo.display.show(_kido_yolo.Image(${a}))`];
    }
    case "pixel": return [`_kido_yolo.display.set_pixel(${coord(a)}, ${coord(b)}, ${color(c)})`];
    case "pixelOff": return [`_kido_yolo.display.clear_pixel(${coord(a)}, ${coord(b)})`];
    case "fill": return [`_kido_yolo.display.set_all(${color(a)})`];
    case "graph": return [`_kido_yolo.display.show_graph(max(0, ${a}), max(1, ${b}))`];
    case "brightness": return [`_kido_yolo.display.set_brightness(int(max(0, min(100, ${a}))))`];
    case "melody":
      music();
      return [`music.play(music.${option(node, 0, melodyNames)}, wait=${b})`];
    case "note": {
      music();
      const note = `str(${a}).upper()`;
      return [`music.play([${note} + ":" + str(int(max(1, min(16, ${b}))))], wait=True)`];
    }
    case "rest":
      music();
      return [`music.play(["R:" + str(int(max(1, min(16, ${a}))))], wait=True)`];
    case "tone": {
      music();
      const frequency = `int(max(100, min(5000, ${a})))`;
      const duration = `int(max(1, min(1000, ${b})))`;
      return limitTime
        ? [`_kido_tone_ms = min(${duration}, _kido_remaining())`, "if _kido_tone_ms > 0:", `    music.pitch(${frequency}, _kido_tone_ms)`]
        : [`music.pitch(${frequency}, ${duration})`];
    }
    case "stopMusic":
      music();
      return ["music.stop()"];
    case "tempo":
      music();
      return [`music.set_tempo(int(max(1, min(16, ${a}))), int(max(30, min(300, ${b}))))`];
    case "resetMusic":
      music();
      return ["music.reset()"];
  }
}
