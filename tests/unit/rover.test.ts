import { describe, expect, it, vi } from "vitest";
import { firstMotorTest, generateRoverProgram } from "@/core/extensions/rover/generator";
import { missingRoverApis, readRoverCapabilities, requireDeviceOutput, verifyRover } from "@/core/extensions/rover/adapter";
import { MicroPythonRepl } from "@/core/micropython/repl";
import { runRoverBluetoothProbe, type RoverBleTransport } from "@/core/micropython/rover-bluetooth-executor";
import { uploadVerifiedMainProgram } from "@/core/micropython/upload-main";
import { runProgram } from "@/core/runtime/interpreter";
import type { JsonObject } from "@/types/studio";

function workspace(...blocks: JsonObject[]): JsonObject {
  const first = blocks.reduceRight<JsonObject | undefined>((next, block) =>
    next ? { ...block, next: { block: next } } : block, undefined);
  return { blocks: { languageVersion: 0, blocks: first ? [
    { type: "kido_start", inputs: { BODY: { block: first } } },
  ] : [] } };
}

describe("Rover MicroPython", () => {
  it("generates current values and stops timed movement and at exit", () => {
    const plan = generateRoverProgram(workspace(
      { type: "kido_rover_timed", fields: { SPEED: 42, SECONDS: 1.25 } },
      { type: "kido_rover_delay", fields: { MS: 80 } },
      { type: "kido_rover_stop" },
    ));
    expect(plan.moves).toBe(true);
    expect(plan.source).toContain("rover.forward(42)\n    time.sleep_ms(1250)\n    rover.stop()");
    expect(plan.source).toContain("time.sleep_ms(80)");
    expect(plan.source).toMatch(/finally:\n    rover\.stop\(\)\n$/);
    expect(firstMotorTest).toContain("rover.forward(30)\n    time.sleep_ms(1000)");
  });

  it("rejects unsafe parameters, unsupported commands and loose blocks", () => {
    const invalid: JsonObject[] = [
      { type: "kido_rover_forward", fields: { SPEED: 101 } },
      { type: "kido_rover_timed", fields: { SECONDS: 60.001 } },
      { type: "kido_rover_delay", fields: { MS: -1 } },
      { type: "kido_rover_servo", fields: { PORT: "3", ANGLE: 90 } },
      { type: "kido_rover_servo", fields: { PORT: "1", ANGLE: 181 } },
      { type: "kido_rover_rgb", fields: { INDEX: "7", COLOR: "#000000" } },
      { type: "kido_rover_rgb", fields: { INDEX: "0", COLOR: "blue" } },
      { type: "kido_rover_wheels", fields: { LEFT: -101 } },
      { type: "kido_rover_white_led", fields: { INDEX: "3" } },
      { type: "kido_gpio_mode" },
    ];
    for (const block of invalid) {
      expect(() => generateRoverProgram(workspace(block))).toThrow();
    }
    expect(() => generateRoverProgram(workspace(
      { type: "kido_rover_delay", fields: { MS: 60_000 } },
      { type: "kido_rover_timed" },
    ))).toThrow(/60 giây/);
    expect(() => generateRoverProgram({
      blocks: { languageVersion: 0, blocks: [{ type: "kido_rover_forward" }] },
    })).toThrow(/khi bắt đầu/);
  });

  it("requires an exact device marker and empty stderr", () => {
    expect(() => requireDeviceOutput({ stdout: "KIDO_OK\r\n", stderr: "" }, "KIDO_OK")).not.toThrow();
    expect(() => requireDeviceOutput({ stdout: "print('KIDO_OK')\r\n", stderr: "" }, "KIDO_OK")).toThrow();
    expect(() => requireDeviceOutput({ stdout: "KIDO_OK\n", stderr: "RuntimeError: I2C" }, "KIDO_OK")).toThrow(/I2C/);
  });
});

class ReplFixture extends EventTarget {
  readonly signal = new AbortController().signal;
  readonly sent: string[] = [];
  reply = true;
  async write(text: string) {
    this.sent.push(text);
    if (text === "\x01") {
      this.receive("raw REPL; CTRL-B");
      this.receive(" to exit\r\n>");
    }
    if (text === "\x04" && this.reply) {
      this.receive("O");
      this.receive("Kxin chào\r\n\x04Traceback: lỗi");
      this.receive("\x04>");
    }
  }
  private receive(data: string) { this.dispatchEvent(new MessageEvent("data", { data })); }
}

describe("raw REPL protocol framing", () => {
  it("requires a prompt and parses fragmented stdout and stderr", async () => {
    const transport = new ReplFixture();
    const repl = new MicroPythonRepl(transport);
    await expect(repl.execute("print(1)", 500)).rejects.toThrow(/chưa được xác minh/);
    await repl.enter();
    expect(await repl.execute("print(1)\n", 500)).toEqual({ stdout: "xin chào\r\n", stderr: "Traceback: lỗi" });
    expect(transport.sent).toEqual(["\r\x03", "\x02", "\x01", "print(1)\n", "\x04"]);
    repl.dispose();
  });

  it("invalidates synchronization when a command times out", async () => {
    const transport = new ReplFixture();
    const repl = new MicroPythonRepl(transport);
    await repl.enter();
    transport.reply = false;
    await expect(repl.execute("print(1)\n", 50)).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(repl.execute("print(2)\n", 500)).rejects.toThrow(/mất đồng bộ/);
    repl.dispose();
  });
});

it("falls back to Friendly REPL when BLE firmware ignores Ctrl+A", async () => {
  let command = "";
  const sent: string[] = [];
  const transport: RoverBleTransport = Object.assign(new EventTarget(), {
    signal: new AbortController().signal,
    repl: {},
    async write(text: string) {
      sent.push(text);
      if (text === "\x01" || text === "\x03") return;
      if (text === "\x02") receive("\r\n>>>");
      else if (text === "\r") {
        const program = JSON.parse(command.slice(5, -1)) as string;
        const marker = /print\("(KIDO_[a-f0-9-]+)"\)/.exec(program)?.[1];
        expect(program).toContain("print(123456)");
        receive(`${command}\r\n123456\r\n${marker}\r\n>>> `);
      } else command += text;
    },
  });
  const receive = (data: string) => transport.dispatchEvent(new MessageEvent("data", { data }));
  await expect(runRoverBluetoothProbe(transport, "B02", () => {})).resolves.toEqual(["123456"]);
  expect(transport.repl.mode).toBe("friendly");
  expect(sent.at(-1)).toBe("\r");
  expect(sent).toContain("\x01");
}, 10_000);

it("retries Yolo:Bit writes at the same offset when acknowledgements are lost or bytes are missing", async () => {
  const payload = new TextEncoder().encode("Dữ liệu gốc\n".repeat(20));
  const received = new Uint8Array(payload.length);
  const writes: number[] = [];
  const lengths: number[] = [];
  const reopen = vi.fn();
  const onBackoff = vi.fn();
  const execute = vi.fn(async (command: string) => {
    const chunk = /^_kido_write_chunk\((\d+), (\d+), "([A-Za-z0-9+/=]+)", "([^"]+)"\)$/.exec(command);
    if (chunk) {
      const offset = Number(chunk[1]);
      const length = Number(chunk[2]);
      const bytes = Uint8Array.from(atob(chunk[3]), (character) => character.charCodeAt(0));
      writes.push(offset);
      lengths.push(length);
      if (writes.length === 1) {
        received.set(bytes, offset);
        throw new DOMException("Lost BLE notification", "TimeoutError");
      }
      if (writes.length === 5) received.set(bytes.subarray(0, length - 1), offset);
      else received.set(bytes, offset);
      return { stdout: `${chunk[4]} ${offset} ${btoa(String.fromCharCode(...received.slice(offset, offset + length)))}`, stderr: "" };
    }
    const marker = /print\("(KIDO_FILE_[^"\r\n]+)"\)$/.exec(command)?.[1];
    return { stdout: marker ?? "", stderr: "" };
  });
  await uploadVerifiedMainProgram({ execute }, payload, { reopen, fast: true, onBackoff });
  expect(reopen).toHaveBeenCalledOnce();
  expect(onBackoff).toHaveBeenCalledOnce();
  expect(writes.slice(0, 6)).toEqual([0, 0, 64, 128, 192, 192]);
  expect(lengths.slice(0, 3)).toEqual([192, 64, 64]);
  expect(received).toEqual(payload);
  expect(execute.mock.lastCall?.[0]).toContain('os.rename("_kido_main.tmp", "main.py")');
});

it("bounds Rover loop duration without bypassing motor authorization", () => {
  const loop = (count: number, seconds: number): JsonObject => ({
    type: "kido_repeat", inputs: {
      COUNT: { shadow: { type: "kido_number", fields: { VALUE: count } } },
      BODY: { block: { type: "kido_rover_timed", fields: { SECONDS: seconds } } },
    },
  });
  expect(generateRoverProgram(workspace(loop(2, 1))).source).toContain("for _ in range(2):\n        rover.forward(30)");
  expect(generateRoverProgram(workspace(loop(2, 1))).moves).toBe(true);
  expect(generateRoverProgram(workspace(loop(0, 1))).moves).toBe(false);
  expect(() => generateRoverProgram(workspace(loop(2, 31)))).toThrow(/60 giây/);
});

it("tracks every OhStem API used by the generated program, including nested sensor reads", () => {
  const plan = generateRoverProgram(workspace(
    { type: "kido_rover_backward", fields: { SPEED: 24 } },
    { type: "kido_rover_left" },
    { type: "kido_rover_right" },
    { type: "kido_rover_servo", fields: { PORT: "2", ANGLE: 135 } },
    { type: "kido_rover_rgb", fields: { INDEX: "6", COLOR: "#33CCFF" } },
    { type: "kido_if", inputs: {
      TEST: { block: { type: "kido_rover_line", fields: { INDEX: "4" } } },
      THEN: { block: { type: "kido_log", inputs: { VALUE: { block: { type: "kido_rover_distance" } } } } },
    } },
  ));
  expect(plan.moves).toBe(true);
  expect(plan.source).toContain("rover.backward(24)\n    rover.turn_left(30)\n    rover.turn_right(30)");
  expect(plan.source).toContain("rover.servo_write(2, 135)");
  expect(plan.source).toContain("rover.show_rgb_led(6, (51, 204, 255))");
  expect(plan.source).toContain("if (rover.read_line_sensors(4) == 1):\n        print(rover.ultrasonic.distance_cm())");
  expect(plan.required).toEqual([
    "backward", "turn_left", "turn_right", "servo_write", "show_rgb_led", "read_line_sensors", "distance_cm",
  ]);
  expect(missingRoverApis(plan.required, ["backward", "turn_left", "turn_right", "show_rgb_led"])).toEqual([
    "servo", "cảm biến dò đường", "cảm biến khoảng cách",
  ]);
});

it("generates and simulates the AITT-VN wheel and white LED blocks", async () => {
  const plan = generateRoverProgram(workspace(
    { type: "kido_rover_wheels", fields: { LEFT: -20, RIGHT: 35 } },
    { type: "kido_rover_white_led", fields: { INDEX: "2", STATE: "0" } },
  ));
  expect(plan.source).toContain("rover.set_wheel_speed(-20, 35)\n    rover.show_led(2, 0)");
  expect(plan.moves).toBe(true);
  expect(plan.required).toEqual(["set_wheel_speed", "show_led"]);
  expect(generateRoverProgram(workspace({ type: "kido_rover_wheels", fields: { LEFT: 0, RIGHT: 0 } })).moves).toBe(false);

  const log = vi.fn();
  await runProgram(plan.program, { signal: new AbortController().signal, log, light: () => 0, write: vi.fn() });
  expect(log.mock.calls).toEqual([
    ["Rover mô phỏng: bánh trái -20%, bánh phải 35%."],
    ["Rover mô phỏng: đèn trắng bên phải → tắt."],
    ["Rover mô phỏng: dừng."],
  ]);
});

it("generates the Rover sensor conditions and rejects invalid values", () => {
  const condition = (block: JsonObject): JsonObject => ({ type: "kido_if", inputs: { TEST: { block } } });
  const pattern = { type: "kido_rover_line_pattern", fields: { S1: "0", S4: "0" } };
  const distance = { type: "kido_rover_distance_check", fields: { OP: "GT", CM: 12.5 } };
  const plan = generateRoverProgram(workspace(condition(pattern), condition(distance)));
  expect(plan.source).toContain("if (rover.read_line_sensors() == (0, 1, 1, 0)):");
  expect(plan.source).toContain("if (rover.ultrasonic.distance_cm() > 12.5):");
  expect(plan.required).toEqual(["read_line_pattern", "distance_cm"]);
  expect(() => generateRoverProgram(workspace(condition({ ...pattern, fields: { S2: "2" } })))).toThrow();
  expect(() => generateRoverProgram(workspace(condition({ ...distance, fields: { CM: -1 } })))).toThrow();
});

it("generates Rover calibration, timed turns, servo 360 and individually colored LEDs", () => {
  const plan = generateRoverProgram(workspace(
    { type: "kido_rover_speed_ratio", fields: { LEFT: 0.75, RIGHT: 1 } },
    { type: "kido_rover_save_ratio" },
    { type: "kido_rover_move_timed", fields: { DIRECTION: "turn_left", SPEED: 25, SECONDS: 0.5 } },
    { type: "kido_rover_servo360", fields: { PORT: "2", SPEED: -20 } },
    { type: "kido_rover_rgb_all", fields: { COLOR: "#ff0000" } },
    { type: "kido_rover_rgb_array", fields: { COLOR1: "#00ff00", COLOR6: "#0000ff" } },
  ));
  expect(plan.savesRatio).toBe(true);
  expect(plan.moves).toBe(true);
  expect(plan.source).toContain("rover.speed_ratio(0.75, 1)\n    rover.save_speed_ratio(1, 1)");
  expect(plan.source).toContain("rover.turn_left(25)\n    time.sleep_ms(500)");
  expect(plan.source).toContain("rover.servo360_write(2, -20)");
  expect(plan.source).toContain("rover.show_rgb_led(0, (255, 0, 0))");
  expect(plan.source).toContain("rover.show_rgb_led(1, (0, 255, 0))");
  expect(plan.source).toContain("rover.show_rgb_led(6, (0, 0, 255))");
  expect(plan.required).toEqual(["speed_ratio", "save_speed_ratio", "turn_left", "servo360_write", "show_rgb_led"]);
  expect(plan.cleanup).toBe("rover.stop()\nrover.servo360_write(2, 0)");
  expect(plan.source).toContain("finally:\n    rover.stop()\n    rover.servo360_write(2, 0)");
});

it("generates an IR handler and the common forever loop with a hardware deadline", async () => {
  const program: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_forever", inputs: { BODY: { block: { type: "kido_rover_stop" } } } },
    { type: "kido_rover_ir_event", id: "handler", fields: { VARIABLE: "v2" }, inputs: { BODY: { block: {
      type: "kido_if", inputs: {
        TEST: { block: { type: "kido_rover_ir_received", fields: { BUTTON: "A" } } },
        THEN: { block: { type: "kido_log", inputs: { VALUE: { block: { type: "kido_rover_ir_button", fields: { BUTTON: "UP" } } } } } },
      }, next: { block: { type: "kido_rover_ir_clear" } },
    } } } },
  ] } };
  const plan = generateRoverProgram(program);
  expect(plan.required).toEqual(["ir_receiver"]);
  expect(plan.source).toContain("_kido_deadline = time.ticks_add(time.ticks_ms(), 60000)");
  expect(plan.source).toContain("while _kido_remaining() > 0:");
  expect(plan.source).toContain("_kido_event_code = v2 = _kido_code");
  expect(plan.source).toContain("else rover_ir_rx.get_code()) == 69");
  expect(plan.source).toContain("_kido_log(64)");
  expect(plan.cleanup).toBe("rover.stop()\nrover_ir_rx.stop()");
  await expect(runProgram(plan.program, { signal: new AbortController().signal, log: vi.fn(), light: () => 0, write: vi.fn() }))
    .rejects.toMatchObject({ blockId: "handler" });
});

it("verifies optional APIs without calling actuators", async () => {
  const execute = vi.fn(async (source: string) => {
    if (source.includes("KIDO_OK")) return { stdout: "KIDO_OK\r\n", stderr: "" };
    const marker = source.match(/KIDO_ROVER_[0-9a-f-]+/)?.[0];
    return { stdout: marker + ":backward\r\n" + marker + ":distance_cm\r\n" + marker + "\r\n", stderr: "" };
  });
  expect(await verifyRover({ enter: vi.fn(), execute })).toEqual(["backward", "distance_cm"]);
  const probe = execute.mock.calls[1][0];
  expect(probe).not.toMatch(/rover\.(forward|backward|turn_left|turn_right|servo_write|show_rgb_led|set_wheel_speed|show_led)\(/);
  expect(probe).toContain("pattern = rover.read_line_sensors()");
  expect(probe).toContain("rover.ultrasonic.distance_cm()");
  expect(probe).toContain("getattr(rover, 'pcf', None) is not None");
  expect(() => readRoverCapabilities({ stdout: "nonce:servo_write\r\n", stderr: "" }, "nonce")).toThrow();
  expect(readRoverCapabilities({ stdout: "stale:servo_write\r\nnonce\r\n", stderr: "" }, "nonce")).toEqual([]);
});
