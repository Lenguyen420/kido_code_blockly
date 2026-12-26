import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { compareOps, mathOps, ProgramError, type Expr, type Program, type Statement } from "@/core/ir/program";
import type { JsonObject } from "@/types/studio";
import { kitForBlock } from "../yolobit-kits";
import type { KitPythonContext } from "../contract";
import { roverImport, roverStop, type RoverCapability } from "./adapter";
import { yolobitPeripheralCommands, yolobitPeripheralReaders } from "./peripherals";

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

export function generateYolobitProgram(workspace: JsonObject, options = {}) {
  if (!isSupportedWorkspace(workspace)) throw new ProgramError("Workspace Blockly không hợp lệ.");
  return emitYolobitProgram(workspaceToProgram(workspace, true), options);
}

export function emitYolobitProgram(program: Program, { legacyRover = false, persistent = false } = {}) {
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
  const includeClock = () => kitContext.use("clock", ["_kido_started = _kido_timer = time.ticks_ms()"]);
  const includeBle = () => kitContext.use("ble", ["from ble import ble as _kido_ble"]);
  let eventTrigger: NonNullable<typeof program.deviceEvents>[number]["trigger"] | undefined;
  let loopIndex = 0;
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
      case "ichiConnected": case "ichiRead": throw new ProgramError("Khối ICHI IOT cần firmware ESP32.", node.blockId);
      case "number": return String(node.value);
      case "boolean": return node.value ? "True" : "False";
      case "text":
        if ([...node.value].some((character) => character < " ")) {
          throw new ProgramError("Nhật ký Rover cần một dòng văn bản thường.", node.blockId);
        }
        return JSON.stringify(node.value);
      case "variable": return node.name;
      case "clock":
        includeClock();
        return `time.ticks_diff(time.ticks_ms(), _kido_${node.elapsed === "program" ? "started" : "timer"})`;
      case "peripheralRead":
        includeYolobitImport();
        return yolobitPeripheralReaders(node, expression, kitContext);
      case "abs": return "abs(" + expression(node.operand) + ")";
      case "round": {
        kitContext.use("math", ["import math"]);
        const operand = expression(node.operand);
        return node.mode === "up" ? `math.ceil(${operand})` : `math.floor(${operand}${node.mode === "nearest" ? " + 0.5" : ""})`;
      }
      case "textLength": return `len(${expression(node.operand)})`;
      case "textEmpty": return `(not ${expression(node.operand)})`;
      case "textJoin": return `(${expression(node.left)} + ${expression(node.right)})`;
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
      case "yoloButton":
        includeYolobitImport();
        return `_kido_yolo.button_${node.button}.is_pressed()`;
      case "read":
        if (!legacyRover) return `bool(${gpio(node.pin, node.blockId)}.read_digital())`;
        throw new ProgramError("Đầu vào ảo dùng trong mô phỏng. Trên Rover thật, hãy chọn cảm biến trong nhóm Rover.", node.blockId);
      case "light": throw new ProgramError("Cảm biến ánh sáng ảo dùng trong mô phỏng. Hãy chọn khối đọc ánh sáng của thư viện phần cứng.", node.blockId);
      case "adc": throw new ProgramError("Khối ADC GPIO cần dự án ESP32.", node.blockId);
      case "bleConnected":
        includeBle();
        return "_kido_ble.is_connected()";
      case "bleEventValue":
        if (node.part === "number" && (eventTrigger === "number" || eventTrigger === "name_value")) return "_kido_event_value";
        if (node.part === "text" && eventTrigger === "string") return "_kido_event_value";
        if (node.part === "name" && eventTrigger === "name_value") return "_kido_event_name";
        throw new ProgramError("Đặt giá trị Bluetooth trong đúng khối sự kiện nhận dữ liệu.", node.blockId);
      case "bleMessage": throw new ProgramError("Khối nhận văn bản BLE cũ dùng cho firmware ESP32.", node.blockId);
    }
  }

  const handlers = program.events ?? [];
  const deviceHandlers = program.deviceEvents ?? [];
  const continuous = program.forever.length > 0 || handlers.length > 0 || deviceHandlers.length > 0;
  function hasDynamicDelay(nodes: Statement[]): boolean {
    return nodes.some((node) => {
      if (node.kind === "delay") return node.value.kind !== "number";
      if (node.kind === "while" || node.kind === "count" || node.kind === "each") return true;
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
        case "bleConnect":
          includeBle();
          return [node.name ? `_kido_ble.connect(${expression(node.name)})` : "_kido_ble.connect_nearby()"];
        case "bleDisconnect":
          includeBle();
          return ["_kido_ble.disconnect()"];
        case "bleSend": case "bleTypedSend": {
          includeBle();
          const value = expression(node.value);
          return [node.kind === "bleTypedSend" && node.name
            ? `_kido_ble.send_value(${expression(node.name)}, ${value})`
            : `_kido_ble.send(${value})`];
        }
        case "peripheralCommand":
          includeYolobitImport();
          return yolobitPeripheralCommands(node, expression, kitContext, needsDeadline);
        case "yoloTone":
          kitContext.use("music", ["import music"]);
          if (!repeating) duration += node.ms * times;
          return needsDeadline
            ? ["_kido_tone_ms = min(" + node.ms + ", _kido_remaining())", "if _kido_tone_ms > 0:", "    music.pitch(" + node.frequency + ", _kido_tone_ms)"]
            : [`music.pitch(${node.frequency}, ${node.ms})`];
        case "yoloImage":
          includeYolobitImport();
          return [`_kido_yolo.display.show(_kido_yolo.Image.${node.image})`];
        case "yoloClear":
          includeYolobitImport();
          return ["_kido_yolo.display.clear()"];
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
        case "while":
          return [`while _kido_remaining() > 0 and ${expression(node.test)}:`,
            ...indent([pause(5), ...lines(node.body, times, depth + 1, true)])];
        case "count": {
          const index = ++loopIndex;
          const from = `_kido_from${index}`, to = `_kido_to${index}`, step = `_kido_step${index}`, counter = `_kido_i${index}`;
          return [`${from} = ${expression(node.from)}`, `${to} = ${expression(node.to)}`, `${step} = abs(${expression(node.step)})`,
            `for ${counter} in range(1000 if ${step} else 0):`, ...indent([
              `if _kido_remaining() <= 0 or ${counter} * ${step} > abs(${to} - ${from}):`, "    break",
              `${node.name} = ${from} + ${counter} * ${step} * (1 if ${to} >= ${from} else -1)`,
              ...lines(node.body, times, depth + 1, true),
            ])];
        }
        case "each":
          return [`for ${node.name} in [${node.items.map(expression).join(", ")}]:`, ...indent([
            "if _kido_remaining() <= 0:", "    break", ...lines(node.body, times * node.items.length, depth + 1, repeating),
          ])];
        case "timerReset":
          includeClock();
          return ["_kido_timer = time.ticks_ms()"];
        case "flow": return [node.action];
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
    const grouped = new Map<NonNullable<typeof program.deviceEvents>[number]["trigger"], string[]>();
    for (const event of deviceHandlers) {
      eventTrigger = event.trigger;
      const actions = grouped.get(event.trigger) ?? [];
      actions.push(...lines(event.body, 1, 0, true));
      grouped.set(event.trigger, actions);
    }
    eventTrigger = undefined;
    const callbacks: string[] = [];
    const dispatch: string[] = [];
    for (const [trigger, actions] of grouped) {
      const callback = "_kido_on_" + trigger;
      const button = trigger === "buttonA" || trigger === "buttonB";
      const data = trigger === "number" || trigger === "string" || trigger === "name_value";
      const parameters = trigger === "name_value" ? "_name, _value" : data ? "_value" : "";
      const name = trigger === "name_value" ? "_name" : "None";
      callbacks.push(`def ${callback}(${parameters}):`, "    if _kido_listening and len(_kido_events) < 16:",
        `        _kido_events.append(("${trigger}", ${name}, ${data ? "_value" : "None"}))`);
      if (button) {
        includeYolobitImport();
        kitContext.start(`_kido_yolo.button_${trigger === "buttonA" ? "a" : "b"}.on_pressed = ${callback}`);
      } else {
        includeBle();
        kitContext.start(data ? `_kido_ble.on_receive_msg("${trigger}", ${callback})` : `_kido_ble.on_${trigger}(${callback})`);
      }
      dispatch.push(`if _kido_trigger == "${trigger}":`, ...indent(actions));
    }
    if (callbacks.length) {
      kitContext.use("device-events", ["_kido_events = []", "_kido_listening = True", ...callbacks]);
      kitContext.cleanup("_kido_listening = False");
      loop.unshift("if _kido_events:", "    _kido_trigger, _kido_event_name, _kido_event_value = _kido_events.pop(0)", ...indent(dispatch));
    }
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
