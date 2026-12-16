import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { compareOps, mathOps, ProgramError, type Expr, type Statement } from "@/core/ir/program";
import type { JsonObject } from "@/types/studio";
import { kitForBlock } from "../yolobit-kits";
import type { KitPythonContext } from "../contract";
import { roverImport, roverStop, type RoverCapability } from "./adapter";

const indent = (body: string[]) => (body.length ? body : ["pass"]).map((line) => "    " + line);

function wrap(body: string[], setup: string[] = [], cleanup = roverStop, usesRover = true) {
  return [
    "import time", ...(usesRover ? [roverImport, "", roverStop] : []), ...setup, "", "try:",
    ...indent(body), "finally:", ...indent(cleanup ? cleanup.split("\n") : []), "",
  ].join("\n");
}

export const firstMotorTest = wrap(["rover.forward(30)", "time.sleep_ms(1000)"]);

export function generateRoverProgram(workspace: JsonObject) {
  return generateYolobitProgram(workspace, { legacyRover: true });
}

export function generateYolobitProgram(workspace: JsonObject, { legacyRover = false, persistent = false } = {}) {
  if (!isSupportedWorkspace(workspace)) throw new ProgramError("Workspace Blockly không hợp lệ.");
  const program = workspaceToProgram(workspace, true);
  let duration = 0;
  let operations = 0;
  let outputBytes = 0;
  let moves = false;
  let savesRatio = false;
  let usesRover = legacyRover;
  const servoPorts = new Set<number>();
  const encoder = new TextEncoder();
  const required = new Set<RoverCapability>();
  const dependencies = new Set<string>();
  const kitSetup = new Map<string, string[]>();
  const kitStartup = new Set<string>();
  const kitCleanup = new Set<string>();
  const reserved = new Map<string, string>();
  const kitContext: KitPythonContext = {
    use(key, lines, dependency) {
      kitSetup.set(key, lines);
      if (dependency) dependencies.add(dependency);
    },
    reserve(resource, owner) {
      const previous = reserved.get(resource);
      if (previous && previous !== owner) throw new ProgramError(`${previous} và ${owner} cùng dùng ${resource}. Chỉ dùng một mắt nhận hồng ngoại.`);
      reserved.set(resource, owner);
    },
    start(line) { kitStartup.add(line); },
    cleanup(line) { kitCleanup.add(line); },
  };
  const includeYolobitImport = () => kitContext.use("yolobit", ["import yolobit as _kido_yolo"]);
  const emitKit = (node: Extract<Expr | Statement, { kind: "kitExpression" | "kitStatement" }>) => {
    includeYolobitImport();
    return kitForBlock(node.type).emit(node, (name) => expression(node.values[name]), kitContext);
  };
  const gpio = (pin: number, blockId?: string) => {
    if (![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19, 20].includes(pin)) {
      throw new ProgramError("Chọn chân P hợp lệ của Yolo:Bit.", blockId);
    }
    includeYolobitImport();
    return `_kido_yolo.pin${pin}`;
  };

  function expression(node: Expr): string {
    if (node.kind.startsWith("rover")) usesRover = true;
    switch (node.kind) {
      case "number": return String(node.value);
      case "boolean": return node.value ? "True" : "False";
      case "text":
        if ([...node.value].some((character) => character < " ")) {
          throw new ProgramError("Nhật ký Rover cần một dòng văn bản thường.", node.blockId);
        }
        return JSON.stringify(node.value);
      case "variable": return node.name;
      case "abs": return "abs(" + expression(node.operand) + ")";
      case "minmax": return node.op.toLowerCase() + "(" + expression(node.left) + ", " + expression(node.right) + ")";
      case "math": return "(" + expression(node.left) + " " + mathOps[node.op as keyof typeof mathOps] + " " + expression(node.right) + ")";
      case "roverDistance":
        required.add("distance_cm");
        return "rover.ultrasonic.distance_cm()";
      case "roverLine":
        required.add("read_line_sensors");
        return "(rover.read_line_sensors(" + node.index + ") == 1)";
      case "roverLineValue":
        required.add("read_line_sensors");
        return "rover.read_line_sensors(" + node.index + ")";
      case "roverIrReceived":
        required.add("ir_receiver");
        return "((_kido_event_code if _kido_event_code is not None else rover_ir_rx.get_code()) == " + node.code + ")";
      case "roverLinePattern":
        required.add("read_line_pattern");
        return "(rover.read_line_sensors() == (" + node.pattern.join(", ") + "))";
      case "not": return "(not " + expression(node.operand) + ")";
      case "logic": return "(" + expression(node.left) + (node.op === "AND" ? " and " : " or ") + expression(node.right) + ")";
      case "compare": {
        const op = compareOps[node.op as keyof typeof compareOps];
        return "(" + expression(node.left) + " " + op + " " + expression(node.right) + ")";
      }
      case "kitExpression": return emitKit(node);
      case "read":
        if (!legacyRover) return `bool(${gpio(node.pin, node.blockId)}.read_digital())`;
        throw new ProgramError("Đầu vào ảo dùng trong mô phỏng. Trên Rover thật, hãy chọn cảm biến trong nhóm Rover.", node.blockId);
      case "light": throw new ProgramError("Cảm biến ánh sáng ảo dùng trong mô phỏng. Hãy chọn khối đọc ánh sáng của thư viện phần cứng.", node.blockId);
      case "adc": throw new ProgramError("Khối ADC GPIO cần dự án ESP32.", node.blockId);
      case "bleConnected": case "bleMessage": throw new ProgramError("Khối Bluetooth LE này dùng cho firmware ESP32.", node.blockId);
    }
  }

  const handlers = program.events ?? [];
  const continuous = program.forever.length > 0 || handlers.length > 0;
  function hasDynamicDelay(nodes: Statement[]): boolean {
    return nodes.some((node) => {
      if (node.kind === "delay") return node.value.kind !== "number";
      if (node.kind === "repeat") return hasDynamicDelay(node.body);
      if (node.kind === "if") return hasDynamicDelay(node.then) || hasDynamicDelay(node.otherwise);
      return false;
    });
  }
  const needsDeadline = continuous || hasDynamicDelay(program.startup);
  const pause = (ms: number | string) => needsDeadline
    ? "_kido_wait(" + ms + ")" : "time.sleep_ms(" + ms + ")";
  function lines(nodes: Statement[], times: number, depth: number, repeating = false): string[] {
    return nodes.flatMap((node) => {
      operations += times;
      if (operations > 1000 || depth > 8) {
        throw new ProgramError("Chương trình Rover có quá nhiều thao tác hoặc vòng lặp lồng nhau.", node.blockId);
      }
      if (node.kind.startsWith("rover")) usesRover = true;
      switch (node.kind) {
        case "kitStatement": return emitKit(node).split("\n");
        case "roverMove": {
          moves ||= times > 0;
          if (node.direction !== "forward") required.add(node.direction);
          const move = "rover." + node.direction + "(" + node.speed + ")";
          if (node.ms === undefined) return [move];
          if (!repeating) duration += node.ms * times;
          return [move, pause(node.ms), roverStop];
        }
        case "roverServo":
          required.add("servo_write");
          return ["rover.servo_write(" + node.port + ", " + node.angle + ")"];
        case "roverServo360":
          required.add("servo360_write");
          servoPorts.add(node.port);
          return ["rover.servo360_write(" + node.port + ", " + node.speed + ")"];
        case "roverSpeedRatio": {
          if (node.save && times > 0) {
            if (repeating || times > 1 || savesRatio) {
              throw new ProgramError("Chỉ lưu tỉ lệ tốc độ một lần trong phần khi bắt đầu.", node.blockId);
            }
            savesRatio = true;
          }
          const method = node.save ? "save_speed_ratio" : "speed_ratio";
          required.add(method);
          return ["rover." + method + "(" + node.left + ", " + node.right + ")"];
        }
        case "roverIrClear":
          required.add("ir_receiver");
          return ["_kido_event_code = None", "rover_ir_rx.clear_code()"];
        case "roverWheels":
          moves ||= times > 0 && (node.left !== 0 || node.right !== 0);
          required.add("set_wheel_speed");
          return ["rover.set_wheel_speed(" + node.left + ", " + node.right + ")"];
        case "roverWhiteLed":
          required.add("show_led");
          return ["rover.show_led(" + node.index + ", " + node.state + ")"];
        case "roverRgb": {
          required.add("show_rgb_led");
          const color = [1, 3, 5].map((offset) => Number.parseInt(node.color.slice(offset, offset + 2), 16));
          return ["rover.show_rgb_led(" + node.index + ", (" + color.join(", ") + "))"];
        }
        case "roverStop": return [roverStop];
        case "set": return [node.name + " = " + expression(node.value)];
        case "delay": {
          if (node.value.kind !== "number") {
            return [pause(expression(node.value))];
          }
          const ms = node.value.value;
          if (!Number.isInteger(ms) || ms < 0 || ms > 60_000) {
            throw new ProgramError("Thời gian chờ phải là số nguyên từ 0 đến 60.000 ms.", node.blockId);
          }
          if (!repeating) duration += ms * times;
          return [pause(ms)];
        }
        case "repeat": {
          const count = node.value.kind === "number" ? node.value.value : 100;
          if (!Number.isInteger(count) || count < 0 || count > 100) {
            throw new ProgramError("Số lần lặp của Rover phải là số nguyên từ 0 đến 100.", node.blockId);
          }
          const nested = lines(node.body, times * count, depth + 1, repeating);
          const limit = node.value.kind === "number" ? String(count) : "max(0, min(100, int(" + expression(node.value) + ")))";
          return ["for _ in range(" + limit + "):", ...indent(needsDeadline ? ["if _kido_remaining() <= 0:", "    break", ...nested] : nested)];
        }
        case "log": {
          const value = expression(node.value);
          outputBytes += (node.value.kind === "text" ? encoder.encode(node.value.value).length + 2 : 48) * times;
          if (outputBytes > 8192) throw new ProgramError("Nhật ký Rover vượt quá 8 KB.", node.blockId);
          return [(repeating ? "_kido_log" : "print") + "(" + value + ")"];
        }
        case "if": {
          const test = expression(node.test);
          const yes = lines(node.then, times, depth + 1, repeating);
          const no = lines(node.otherwise, times, depth + 1, repeating);
          return ["if " + test + ":", ...indent(yes), ...(no.length ? ["else:", ...indent(no)] : [])];
        }
        case "mode":
          if (!legacyRover) {
            kitContext.use("machine-pin", ["from machine import Pin"]);
            return [`Pin(${gpio(node.pin, node.blockId)}.pin, Pin.${node.mode === "INPUT" ? "IN" : "OUT"})`];
          }
          throw new ProgramError("GPIO ảo dùng trong mô phỏng Rover.", node.blockId);
        case "write":
          if (!legacyRover) return [`${gpio(node.pin, node.blockId)}.write_digital(int(${expression(node.value)}))`];
          throw new ProgramError("GPIO ảo dùng trong mô phỏng Rover.", node.blockId);
        case "pwm": case "motor": case "servo":
          throw new ProgramError("Các chân GPIO ảo dùng trong mô phỏng. Trên Rover thật, hãy dùng khối điều khiển của Rover.", node.blockId);
        default: throw new ProgramError("Rover chưa hỗ trợ khối này.", node.blockId);
      }
    });
  }
  const body = lines(program.startup, 1, 0);
  if (continuous) {
    const loop = lines(program.forever, 1, 0, true);
    const roverHandlers = handlers.filter((event) => !event.kit);
    if (roverHandlers.length) {
      usesRover = true;
      required.add("ir_receiver");
      loop.unshift("_kido_code = rover_ir_rx.get_code()", "if _kido_code is not None:", "    rover_ir_rx.clear_code()",
        ...indent(roverHandlers.flatMap((event) => ["_kido_event_code = " + event.variable + " = _kido_code", ...lines(event.body, 1, 0, true)])),
        "    _kido_event_code = None");
    }
    const kitEvents = new Map<string, string[]>();
    for (const event of handlers) {
      if (!event.kit) continue;
      includeYolobitImport();
      const receiver = kitForBlock(event.kit.type).receiver(event.kit.fields, kitContext);
      const actions = kitEvents.get(receiver) ?? [];
      actions.push(`${event.variable} = _kido_code`, ...lines(event.body, 1, 0, true));
      kitEvents.set(receiver, actions);
    }
    for (const [receiver, actions] of kitEvents) {
      loop.unshift(`_kido_code = ${receiver}.get_code()`, "if _kido_code is not None:", ...indent([...actions, `${receiver}.clear_code()`]));
    }
    body.push(persistent && !usesRover ? "while True:" : "while _kido_remaining() > 0:", ...indent([...loop, "_kido_wait(20)"]));
  }
  if (duration > 60_000) throw new ProgramError("Tổng thời gian chờ và di chuyển theo thời gian tối đa là 60 giây.");
  const needsIr = required.has("ir_receiver");
  if (needsIr) kitContext.reserve("Timer(3)", "hồng ngoại Rover");
  const setup = ["v1 = v2 = v3 = v4 = v5 = 0"];
  if (needsIr) setup.push("_kido_event_code = None");
  if (continuous) setup.push(
    "_kido_output = 0", "def _kido_log(value):", "    global _kido_output", "    message = str(value)",
    "    _kido_output += len(message.encode()) + 2", "    if _kido_output <= 8192:", "        print(message)",
  );
  if (needsDeadline) setup.push(
    ...(persistent && !usesRover
      ? ["def _kido_remaining():", "    return 60000"]
      : ["_kido_deadline = time.ticks_add(time.ticks_ms(), 60000)", "def _kido_remaining():", "    return time.ticks_diff(_kido_deadline, time.ticks_ms())"]),
    "def _kido_wait(ms):", "    time.sleep_ms(max(0, min(int(ms), _kido_remaining())))",
  );
  const cleanup = [...(usesRover ? [roverStop] : []), ...[...servoPorts].map((port) => "rover.servo360_write(" + port + ", 0)"),
    ...(needsIr ? ["rover_ir_rx.stop()"] : []), ...kitCleanup].join("\n");
  return { program, source: wrap([...(needsIr ? ["rover_ir_rx.start()"] : []), ...kitStartup, ...body], [...kitSetup.values()].flat().concat(setup), cleanup, usesRover),
    required: [...required], dependencies: [...dependencies], usesRover, moves, savesRatio, cleanup, empty: !body.length };
}
