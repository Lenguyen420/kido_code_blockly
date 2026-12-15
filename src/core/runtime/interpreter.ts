import { ProgramError, validateProgram, type Expr, type Statement } from "@/core/ir/program";
import type { ChannelValue } from "@/types/studio";

import { createRoverSimulation } from "@/core/extensions/rover/runtime";

export interface Runtime {
  signal: AbortSignal;
  light: () => number;
  write: (pin: number, value: boolean) => void;
  log: (value: string) => void;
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

  function expression(node: Expr): ChannelValue {
    switch (node.kind) {
      case "kitExpression": throw new ProgramError("Khối thư viện này cần Yolo:Bit thật.", node.blockId);
      case "number": case "boolean": case "text": return node.value;
      case "bleConnected": return false;
      case "bleMessage": return "";
      case "roverDistance": case "roverLine": case "roverLineValue": case "roverLinePattern": case "roverIrReceived":
        return rover.read(node);
      case "light": return runtime.light();
      case "read": return pins.get(node.pin) ?? false;
      case "variable": return variables.get(node.name) ?? 0;
      case "abs": return Math.abs(Number(expression(node.operand)));
      case "minmax": return (node.op === "MIN" ? Math.min : Math.max)(Number(expression(node.left)), Number(expression(node.right)));
      case "not": return !expression(node.operand);
      case "logic": return node.op === "AND"
        ? Boolean(expression(node.left)) && Boolean(expression(node.right))
        : Boolean(expression(node.left)) || Boolean(expression(node.right));
      case "math": {
        const a = Number(expression(node.left)); const b = Number(expression(node.right));
        const result = node.op === "ADD" ? a + b : node.op === "SUB" ? a - b : node.op === "MUL" ? a * b : node.op === "POWER" ? Math.pow(a, b) : a / b;
        if (!Number.isFinite(result)) throw new ProgramError("Phép tính cho kết quả không hữu hạn.", node.blockId);
        return result;
      }
      case "compare": {
        const a = expression(node.left);
        const b = expression(node.right);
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
      switch (node.kind) {
        case "kitStatement": throw new ProgramError("Khối thư viện này cần Yolo:Bit thật.", node.blockId);
        case "mode": pinModes.set(node.pin, node.mode); break;
        case "write": {
          if (pinModes.get(node.pin) === "INPUT") throw new ProgramError("GPIO đang ở chế độ đầu vào.", node.blockId);
          const value = Boolean(expression(node.value));
          if (pins.get(node.pin) !== value) runtime.write(node.pin, value);
          pins.set(node.pin, value);
          break;
        }
        case "delay": {
          const ms = Number(expression(node.value));
          if (ms < 0 || ms > 60_000) throw new ProgramError("Độ trễ phải nằm trong khoảng 0–60.000 ms.", node.blockId);
          await wait(Math.max(1, ms), runtime.signal);
          break;
        }
        case "log":
          if (logCount++ < 30) runtime.log(String(expression(node.value)));
          break;
        case "set": variables.set(node.name, Number(expression(node.value))); break;
        case "if": await execute(expression(node.test) ? node.then : node.otherwise); break;
        case "repeat": {
          const count = Math.floor(Number(expression(node.value)));
          if (count < 0 || count > 10_000) throw new ProgramError("Số lần lặp phải nằm trong khoảng 0–10.000.", node.blockId);
          if (node.body.length) for (let index = 0; index < count; index++) await execute(node.body);
          break;
        }
        case "roverMove": case "roverServo": case "roverServo360": case "roverSpeedRatio": case "roverRgb": case "roverStop": case "roverWheels": case "roverWhiteLed":
          await rover.execute(node);
          break;
        case "roverIrClear": throw new ProgramError("Hãy kết nối Rover thật để đọc dữ liệu hồng ngoại.", node.blockId);
        case "wifi":
          if (logCount++ < 30) runtime.log("Wi-Fi mẫu: đã bật.");
          break;
        case "bleStart":
          if (logCount++ < 30) runtime.log("Bluetooth LE cần chạy chương trình trên bo ESP32.");
          break;
        case "bleSend": case "bleReceive": break;
        case "publish":
          if (logCount++ < 30) runtime.log("IoT mẫu " + node.channel + ": " + expression(node.value));
          break;
        case "pwm": case "servo": case "motor":
          throw new ProgramError("Mạch ảo hiện chỉ hỗ trợ GPIO số và LED.", node.blockId);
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
