import { describe, expect, it, vi } from "vitest";
import { firstMotorTest, generateRoverProgram } from "@/core/extensions/rover/generator";
import { missingRoverApis, readRoverCapabilities, requireDeviceOutput, verifyRover } from "@/core/extensions/rover/adapter";
import { MicroPythonRepl } from "@/core/micropython/repl";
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

it("verifies optional APIs without calling actuators", async () => {
  const execute = vi.fn(async (source: string) => {
    if (source.includes("KIDO_OK")) return { stdout: "KIDO_OK\r\n", stderr: "" };
    const marker = source.match(/KIDO_ROVER_[0-9a-f-]+/)?.[0];
    return { stdout: marker + ":backward\r\n" + marker + ":distance_cm\r\n" + marker + "\r\n", stderr: "" };
  });
  expect(await verifyRover({ enter: vi.fn(), execute })).toEqual(["backward", "distance_cm"]);
  const probe = execute.mock.calls[1][0];
  expect(probe).not.toMatch(/rover\.(forward|backward|turn_left|turn_right|servo_write|show_rgb_led)\(/);
  expect(probe).toContain("rover.ultrasonic.distance_cm()");
  expect(probe).toContain("getattr(rover, 'pcf', None) is not None");
  expect(() => readRoverCapabilities({ stdout: "nonce:servo_write\r\n", stderr: "" }, "nonce")).toThrow();
  expect(readRoverCapabilities({ stdout: "stale:servo_write\r\nnonce\r\n", stderr: "" }, "nonce")).toEqual([]);
});
