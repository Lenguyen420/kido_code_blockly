import { ProgramError, validateProgram, type Expr, type Statement } from "@/core/ir/program";
import type { ChannelValue } from "@/types/studio";

import { createRoverSimulation } from "@/core/extensions/rover/runtime";
import { createPeripheralSimulation } from "./peripherals";
import { createHomebitRuntime } from "@/core/extensions/homebit-v3/runtime";

export interface Runtime {
  signal: AbortSignal;
  light: () => number | Promise<number>;
  write: (pin: number, value: boolean) => void | Promise<void>;
  log: (value: string) => void;
  matrix?: (pixels: number[]) => void;
  tone?: (frequency: number, ms: number) => void;
  button?: (button: "a" | "b") => boolean;
  buttonCount?: (button: "a" | "b") => number;
  hardware?: {
    mode: (pin: number, output: boolean) => Promise<void>;
    read: (pin: number) => Promise<boolean>;
    adc: (pin: number) => Promise<number>;
    pwm: (pin: number, percent: number) => Promise<void>;
    servo: (pin: number, degrees: number) => Promise<void>;
    motor: (pin: number, reversePin: number, percent: number) => Promise<void>;
  };
}

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, ms);
    function abort() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function runProgram(input: unknown, runtime: Runtime) {
  const program = validateProgram(input);
  if (program.ichiEvents?.length) throw new ProgramError("Sự kiện ICHI IOT cần firmware ESP32.", program.ichiEvents[0].blockId);
  if (program.events?.length) {
    const roverEvent = program.events.find((event) => !event.kit);
    if (roverEvent) throw new ProgramError("Hãy kết nối Rover thật để nhận sự kiện hồng ngoại.", roverEvent.blockId);
    if (runtime.hardware) throw new ProgramError("Hãy nạp chương trình ESP32 để nhận sự kiện hồng ngoại HOME:BIT.", program.events[0].blockId);
  }
  const deviceEvents = program.deviceEvents ?? [];
  const bleEvent = deviceEvents.find(({ trigger }) => trigger !== "buttonA" && trigger !== "buttonB");
  if (bleEvent) throw new ProgramError("Sự kiện Bluetooth cần chạy trên bo mạch có kết nối.", bleEvent.blockId);
  if (runtime.hardware && deviceEvents.length) throw new ProgramError("Sự kiện nút A/B chưa có cấu hình chân trên ESP32.", deviceEvents[0].blockId);
  const pins = new Map<number, boolean>();
  const pinModes = new Map<number, "INPUT" | "OUTPUT">();
  const variables = new Map<string, number>();
  const rover = createRoverSimulation(runtime.log, (ms) => wait(ms, runtime.signal));
  const peripheral = createPeripheralSimulation(runtime, (ms) => wait(ms, runtime.signal));
  const homebit = createHomebitRuntime(runtime, (ms) => wait(ms, runtime.signal));
  let steps = 0;
  let logCount = 0;
  let logWindow = Date.now();
  const started = Date.now();
  let timerStarted = started;

  const hardware = runtime.hardware;
  const unsupported = (node: { blockId?: string }) => new ProgramError("Khối này chưa hỗ trợ khi chạy trực tiếp trên ESP32.", node.blockId);

  async function expression(node: Expr): Promise<ChannelValue> {
    switch (node.kind) {
      case "ichiConnected": case "ichiRead": throw unsupported(node);
      case "kitExpression": return homebit.read(node);
      case "yoloButton": if (hardware) throw unsupported(node); return runtime.button?.(node.button) ?? false;
      case "peripheralRead":
        if (hardware && node.op !== "rgb") throw unsupported(node);
        if (node.op === "buttonCount") return runtime.buttonCount?.(await expression(node.args[0]) === "b" ? "b" : "a") ?? 0;
        return peripheral.read(node, await Promise.all(node.args.map(expression)));
      case "number": case "boolean": case "text": return node.value;
      case "clock": return Math.max(0, Date.now() - (node.elapsed === "program" ? started : timerStarted));
      case "bleConnected": if (hardware) throw unsupported(node); return false;
      case "bleMessage": if (hardware) throw unsupported(node); return "";
      case "bleEventValue": throw new ProgramError("Giá trị này chỉ có trong sự kiện nhận Bluetooth.", node.blockId);
      case "roverDistance": case "roverLine": case "roverLineValue": case "roverLinePattern": case "roverIrReceived":
        return rover.read(node);
      case "light": return runtime.light();
      case "adc": return hardware ? hardware.adc(node.pin) : Math.round(Number(await runtime.light()) * 4095 / 100);
      case "read": return hardware ? hardware.read(node.pin) : pins.get(node.pin) ?? false;
      case "variable": return variables.get(node.name) ?? 0;
      case "abs": return Math.abs(Number(await expression(node.operand)));
      case "round": {
        const value = Number(await expression(node.operand));
        return node.mode === "up" ? Math.ceil(value) : node.mode === "down" ? Math.floor(value) : Math.floor(value + 0.5);
      }
      case "textLength": return Array.from(String(await expression(node.operand))).length;
      case "textEmpty": return await expression(node.operand) === "";
      case "textJoin": return String(await expression(node.left)) + String(await expression(node.right));
      case "minmax": return (node.op === "MIN" ? Math.min : Math.max)(Number(await expression(node.left)), Number(await expression(node.right)));
      case "not": return !await expression(node.operand);
      case "logic": return node.op === "AND"
        ? Boolean(await expression(node.left)) && Boolean(await expression(node.right))
        : Boolean(await expression(node.left)) || Boolean(await expression(node.right));
      case "math": {
        const a = Number(await expression(node.left)); const b = Number(await expression(node.right));
        const result = node.op === "ADD" ? a + b : node.op === "SUB" ? a - b : node.op === "MUL" ? a * b : node.op === "POWER" ? Math.pow(a, b)
          : node.op === "MOD" ? a - b * Math.floor(a / b) : a / b;
        if (!Number.isFinite(result)) throw new ProgramError("Phép tính cho kết quả không hữu hạn.", node.blockId);
        return result;
      }
      case "compare": {
        const a = await expression(node.left);
        const b = await expression(node.right);
        switch (node.op) {
          case "LT": return Number(a) < Number(b);
          case "LE": return Number(a) <= Number(b);
          case "EQ": return a === b;
          case "GE": return Number(a) >= Number(b);
          case "GT": return Number(a) > Number(b);
          default: return a !== b;
        }
      }
    }
  }

  async function execute(nodes: Statement[]): Promise<"break" | "continue" | undefined> {
    for (const node of nodes) {
      runtime.signal.throwIfAborted();
      if (Date.now() - logWindow >= 1000) { logWindow = Date.now(); logCount = 0; }
      if (++steps % 120 === 0) await wait(8, runtime.signal);
      try {
        const flow = await executeStatement(node);
        if (flow) return flow;
      } catch (error) {
        if (!hardware || runtime.signal.aborted || error instanceof ProgramError) throw error;
        throw new ProgramError(error instanceof Error ? error.message : String(error), node.blockId);
      }
    }
    return undefined;
  }

  async function executeStatement(node: Statement): Promise<"break" | "continue" | undefined> {
    switch (node.kind) {
      case "ichiIoT": case "ichiSend": throw unsupported(node);
      case "kitStatement": await homebit.command(node, expression); break;
      case "yoloTone":
        if (hardware) throw unsupported(node);
        await peripheral.play(node.frequency, node.ms);
        break;
      case "yoloImage":
        if (hardware) throw unsupported(node);
        peripheral.image(node.image);
        break;
      case "yoloClear":
        if (hardware) throw unsupported(node);
        peripheral.clear();
        break;
      case "peripheralCommand":
        if (hardware) throw unsupported(node);
        await peripheral.command(node, await Promise.all(node.args.map(expression)));
        break;
      case "mode":
        await hardware?.mode(node.pin, node.mode === "OUTPUT");
        pinModes.set(node.pin, node.mode);
        break;
      case "write": {
        if (pinModes.get(node.pin) === "INPUT") throw new ProgramError("GPIO đang ở chế độ đầu vào.", node.blockId);
        const value = Boolean(await expression(node.value));
        if (hardware || pins.get(node.pin) !== value) await runtime.write(node.pin, value);
        pins.set(node.pin, value);
        break;
      }
      case "delay": {
        const ms = Number(await expression(node.value));
        if (ms < 0 || ms > 60_000) throw new ProgramError("Độ trễ phải nằm trong khoảng 0–60.000 ms.", node.blockId);
        await wait(Math.max(1, ms), runtime.signal);
        break;
      }
      case "log":
        if (logCount++ < 30) runtime.log(String(await expression(node.value)));
        break;
      case "timerReset": timerStarted = Date.now(); break;
      case "flow": return node.action;
      case "set": variables.set(node.name, Number(await expression(node.value))); break;
      case "if": return execute(await expression(node.test) ? node.then : node.otherwise);
      case "repeat": {
        const count = Math.floor(Number(await expression(node.value)));
        if (count < 0 || count > 10_000) throw new ProgramError("Số lần lặp phải nằm trong khoảng 0–10.000.", node.blockId);
        if (node.body.length) for (let index = 0; index < count; index++) {
          if (await execute(node.body) === "break") break;
        }
        break;
      }
      case "while":
        while (await expression(node.test)) {
          await wait(5, runtime.signal);
          if (await execute(node.body) === "break") break;
        }
        break;
      case "count": {
        const from = Number(await expression(node.from));
        const to = Number(await expression(node.to));
        const step = Math.abs(Number(await expression(node.step)));
        const direction = from <= to ? 1 : -1;
        const count = step > 0 ? Math.min(1000, 1 + Math.floor(Math.abs(to - from) / step)) : 0;
        for (let index = 0; index < count; index++) {
          variables.set(node.name, from + index * step * direction);
          if (await execute(node.body) === "break") break;
        }
        break;
      }
      case "each": {
        const items = await Promise.all(node.items.map(expression));
        for (const item of items) {
          variables.set(node.name, Number(item));
          if (await execute(node.body) === "break") break;
        }
        break;
      }
      case "roverMove": case "roverServo": case "roverServo360": case "roverSpeedRatio": case "roverRgb": case "roverStop": case "roverWheels": case "roverWhiteLed":
        if (hardware) throw unsupported(node);
        await rover.execute(node);
        break;
      case "roverIrClear": throw new ProgramError("Hãy kết nối Rover thật để đọc dữ liệu hồng ngoại.", node.blockId);
      case "wifi":
        if (hardware) throw unsupported(node);
        if (logCount++ < 30) runtime.log("Wi-Fi mẫu: đã bật.");
        break;
      case "bleStart":
        if (hardware) throw unsupported(node);
        if (logCount++ < 30) runtime.log("Bluetooth LE cần chạy chương trình trên bo ESP32.");
        break;
      case "bleSend": case "bleReceive": if (hardware) throw unsupported(node); break;
      case "bleConnect": case "bleDisconnect": case "bleTypedSend":
        throw new ProgramError("Lệnh Bluetooth cần chạy trên bo mạch có kết nối.", node.blockId);
      case "publish":
        if (hardware) throw unsupported(node);
        if (logCount++ < 30) runtime.log("IoT mẫu " + node.channel + ": " + await expression(node.value));
        break;
      case "pwm": case "servo": case "motor": {
        if (!hardware) throw new ProgramError("Mạch ảo hiện chỉ hỗ trợ GPIO số và LED.", node.blockId);
        const value = Number(await expression(node.value));
        if (!Number.isFinite(value)) throw new ProgramError("Giá trị đầu ra phải là số hữu hạn.", node.blockId);
        if (node.kind === "motor") await hardware.motor(node.pin, node.reversePin, value);
        else await hardware[node.kind](node.pin, value);
        break;
      }
    }
    return undefined;
  }
  try {
    await execute(program.startup);
    const previousButtons = { a: false, b: false };
    while ((program.forever.length || deviceEvents.length) && !runtime.signal.aborted) {
      for (const button of ["a", "b"] as const) {
        const pressed = runtime.button?.(button) ?? false;
        if (pressed && !previousButtons[button]) {
          for (const event of deviceEvents) {
            if (event.trigger === (button === "a" ? "buttonA" : "buttonB")) await execute(event.body);
          }
        }
        previousButtons[button] = pressed;
      }
      await execute(program.forever);
      await wait(12, runtime.signal);
    }
  } finally {
    rover.finish();
  }
}
