import { ProgramError, validateProgram, type Expr, type Statement } from "@/core/ir/program";
import type { ChannelValue } from "@/types/studio";

import { createRoverSimulation } from "@/core/extensions/rover/runtime";

export interface Runtime {
  signal: AbortSignal;
  light: () => number | Promise<number>;
  write: (pin: number, value: boolean) => void | Promise<void>;
  log: (value: string) => void;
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
  if (program.events?.length) {
    const event = program.events[0];
    throw new ProgramError(`Hãy kết nối ${event.kit ? "Yolo:Bit" : "Rover"} thật để nhận sự kiện hồng ngoại.`, event.blockId);
  }
  const pins = new Map<number, boolean>();
  const pinModes = new Map<number, "INPUT" | "OUTPUT">();
  const variables = new Map<string, number>();
  const rover = createRoverSimulation(runtime.log, (ms) => wait(ms, runtime.signal));
  let steps = 0;
  let logCount = 0;
  let logWindow = Date.now();

  const hardware = runtime.hardware;
  const unsupported = (node: { blockId?: string }) => new ProgramError("Khối này chưa hỗ trợ khi chạy trực tiếp trên ESP32.", node.blockId);

  async function expression(node: Expr): Promise<ChannelValue> {
    switch (node.kind) {
      case "kitExpression": throw new ProgramError("Khối thư viện này cần Yolo:Bit thật.", node.blockId);
      case "number": case "boolean": case "text": return node.value;
      case "bleConnected": if (hardware) throw unsupported(node); return false;
      case "bleMessage": if (hardware) throw unsupported(node); return "";
      case "roverDistance": case "roverLine": case "roverLineValue": case "roverLinePattern": case "roverIrReceived":
        return rover.read(node);
      case "light": return runtime.light();
      case "adc": return hardware ? hardware.adc(node.pin) : Math.round(Number(await runtime.light()) * 4095 / 100);
      case "read": return hardware ? hardware.read(node.pin) : pins.get(node.pin) ?? false;
      case "variable": return variables.get(node.name) ?? 0;
      case "abs": return Math.abs(Number(await expression(node.operand)));
      case "minmax": return (node.op === "MIN" ? Math.min : Math.max)(Number(await expression(node.left)), Number(await expression(node.right)));
      case "not": return !await expression(node.operand);
      case "logic": return node.op === "AND"
        ? Boolean(await expression(node.left)) && Boolean(await expression(node.right))
        : Boolean(await expression(node.left)) || Boolean(await expression(node.right));
      case "math": {
        const a = Number(await expression(node.left)); const b = Number(await expression(node.right));
        const result = node.op === "ADD" ? a + b : node.op === "SUB" ? a - b : node.op === "MUL" ? a * b : node.op === "POWER" ? Math.pow(a, b) : a / b;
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

  async function execute(nodes: Statement[]) {
    for (const node of nodes) {
      runtime.signal.throwIfAborted();
      if (Date.now() - logWindow >= 1000) { logWindow = Date.now(); logCount = 0; }
      if (++steps % 120 === 0) await wait(8, runtime.signal);
      try {
        await executeStatement(node);
      } catch (error) {
        if (!hardware || runtime.signal.aborted || error instanceof ProgramError) throw error;
        throw new ProgramError(error instanceof Error ? error.message : String(error), node.blockId);
      }
    }
  }

  async function executeStatement(node: Statement) {
    switch (node.kind) {
      case "kitStatement": throw new ProgramError("Khối thư viện này cần Yolo:Bit thật.", node.blockId);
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
      case "set": variables.set(node.name, Number(await expression(node.value))); break;
      case "if": await execute(await expression(node.test) ? node.then : node.otherwise); break;
      case "repeat": {
        const count = Math.floor(Number(await expression(node.value)));
        if (count < 0 || count > 10_000) throw new ProgramError("Số lần lặp phải nằm trong khoảng 0–10.000.", node.blockId);
        if (node.body.length) for (let index = 0; index < count; index++) await execute(node.body);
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
  }
  try {
    await execute(program.startup);
    while (program.forever.length && !runtime.signal.aborted) {
      await execute(program.forever);
      await wait(12, runtime.signal);
    }
  } finally {
    rover.finish();
  }
}
