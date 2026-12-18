import { describe, expect, it, vi } from "vitest";
import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { validateProgram } from "@/core/ir/program";
import { generateCode, generateEspIdfProgram } from "@/core/generators/generate";
import { generateWorkspaceCode, generateWorkspaceFromCpp } from "@/services/generator/code-generator.service";
import { runProgram } from "@/core/runtime/interpreter";
import { templates } from "@/mocks/templates";
import type { JsonObject } from "@/types/studio";

const blink = templates[0];

it("rebuilds GPIO, timing, conditions and repeated Arduino instructions as Blockly", () => {
  const workspace = generateWorkspaceFromCpp(`
    #include <Arduino.h>
    const int led = 2;
    void setup() { pinMode(led, OUTPUT); }
    void loop() {
      if (digitalRead(3) == LOW) digitalWrite(led, HIGH);
      else { digitalWrite(led, 0); }
      for (int i = 0; i < 3; ++i) { delay(250); }
    }
  `, "esp32-s3");
  expect(workspaceToProgram(workspace)).toMatchObject({
    startup: [{ kind: "mode", pin: 2, mode: "OUTPUT" }],
    forever: [
      { kind: "if", test: { kind: "not", operand: { kind: "read", pin: 3 } },
        then: [{ kind: "write", pin: 2, value: { kind: "boolean", value: true } }],
        otherwise: [{ kind: "write", pin: 2, value: { kind: "boolean", value: false } }] },
      { kind: "repeat", value: { kind: "number", value: 3 }, body: [{ kind: "delay", value: { kind: "number", value: 250 } }] },
    ],
  });
});

it("imports an edited generated Arduino sketch without exposing generated helper functions as blocks", () => {
  const source = generateWorkspaceCode(blink.workspace, "cpp", "esp32-s3").replaceAll("(500)", "(250)");
  const { forever } = workspaceToProgram(generateWorkspaceFromCpp(source, "esp32-s3"));
  expect(forever.filter((node) => node.kind === "delay")).toEqual([
    { kind: "delay", value: { kind: "number", value: 250 } },
    { kind: "delay", value: { kind: "number", value: 250 } },
  ]);
});

it("reports unsupported C++ at the source line instead of dropping it", () => {
  expect(() => generateWorkspaceFromCpp("void setup() {\n  delay(250);\n  unsupported();\n}", "esp32-s3"))
    .toThrow(/Dòng 3.*unsupported/);
});

it.each([
  ["cpp", 'kido::showImage("HEART")'],
  ["python", 'kido.showImage("HEART")'],
  ["javascript", 'studio.hardware.showImage("HEART")'],
] as const)("previews detached blocks in %s without adding them to the executable program", (language, image) => {
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_yolo_image", fields: { IMAGE: "HEART" }, next: { block: { type: "kido_delay" } } },
    { type: "math_number", fields: { NUM: 12345 } },
  ] } };
  const source = generateWorkspaceCode(workspace, language, "esp32-s3");
  const comment = language === "python" ? "#" : "//";
  expect(source).toContain(`${comment} ${image}`);
  expect(source).toContain(`${comment} 12345`);
  expect(source).toMatch(/delay|sleep_ms/);
  expect(workspaceToProgram(workspace).startup).toEqual([]);
});

it("generates Rover MicroPython and previews the same movement in C++ and JavaScript", () => {
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", inputs: { BODY: { block: { type: "kido_rover_forward", fields: { SPEED: 42 } } } } },
  ] } };
  expect(generateWorkspaceCode(workspace, "python", "yolobit")).toContain("rover.forward(42)");
  expect(generateWorkspaceCode(workspace, "cpp", "yolobit")).toContain('kido::roverMove("forward", 42)');
  expect(generateWorkspaceCode(workspace, "javascript", "yolobit")).toContain('studio.hardware.roverMove("forward", 42)');
});

it("keeps BLE message values scoped to a receive block in generated ESP32 firmware", () => {
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", inputs: { BODY: { block: { type: "kido_ble_start" } } } },
    { type: "kido_forever", inputs: { BODY: { block: {
      type: "kido_ble_receive", inputs: { BODY: { block: {
        type: "kido_ble_send", inputs: { TEXT: { block: { type: "kido_ble_message" } } },
      } } },
    } } } },
  ] } };
  expect(isSupportedWorkspace(workspace)).toBe(true);
  const program = workspaceToProgram(workspace);
  for (const board of ["esp32-devkit-v1", "esp32-s3", "esp32-c3"] as const) {
    const cpp = generateEspIdfProgram(program, board);
    expect(cpp).toContain("kido_ble_start();");
    expect(cpp).toContain("kido_ble_receive(bleMessage1)");
    expect(cpp).toContain("kido_ble_send(bleMessage1.text());");
  }
  expect(() => generateCode(program, "python", "esp32-devkit-v1", "usb")).toThrow("Khối Bluetooth LE cần nạp firmware");
  expect(() => generateEspIdfProgram(validateProgram({
    version: 1, startup: [{ kind: "log", value: { kind: "bleMessage" } }], forever: [],
  }), "esp32-devkit-v1")).toThrow("bên trong khối nếu có tin nhắn BLE");
  expect(() => generateEspIdfProgram(validateProgram({
    version: 1, startup: [{ kind: "bleSend", value: { kind: "text", value: "ệ".repeat(8) } }], forever: [],
  }), "esp32-devkit-v1")).toThrow("20 byte UTF-8");
});

describe("Blockly IR and the virtual LED", () => {
  it("generates each target from the same LED workspace and virtual pin mapping", () => {
    const program = workspaceToProgram(blink.workspace);
    expect(generateCode(program, "javascript", "esp32-s3")).toContain("await studio.delay(500)");
    expect(generateCode(program, "python", "esp32-s3")).toContain("Pin(2, Pin.OUT).value(int(True))");
    expect(generateCode(program, "cpp", "esp32-s3")).toContain("digitalWrite(2, (true) ? HIGH : LOW)");
    expect(generateCode(workspaceToProgram(templates[1].workspace), "cpp", "esp32-s3")).toContain("analogRead(4)");
  });

  it("rejects undefined instructions and mismatched expression types", () => {
    expect(() => validateProgram({ version: 1, startup: [{ kind: "unavailable", blockId: "block-a" }], forever: [] })).toThrow();
    expect(() => validateProgram({ version: 1, startup: [{ kind: "write", pin: 2, blockId: "block-b", value: { kind: "number", value: 1 } }], forever: [] })).toThrow();
  });

  it("exports the auto-light template using the ADC pin for each ESP-IDF target", () => {
    const program = workspaceToProgram(templates[1].workspace);
    expect(generateEspIdfProgram(program, "esp32-devkit-v1")).toContain("kido_light_percent<34>() < 35.0");
    expect(generateEspIdfProgram(program, "esp32-s3")).toContain("kido_light_percent<4>() < 35.0");
    expect(generateEspIdfProgram(program, "esp32-c3")).toContain("kido_light_percent<4>() < 35.0");
  });

  it("turns the automatic light on below 35 percent and off at the threshold", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const write = vi.fn();
      let brightness = 34;
      const program = workspaceToProgram(templates[1].workspace);
      const execution = runProgram(program, {
        signal: controller.signal, light: () => brightness, write, log: vi.fn(),
      }).catch(() => {});
      await vi.advanceTimersByTimeAsync(0);
      expect(write.mock.calls).toEqual([[2, true]]);
      brightness = 35;
      await vi.advanceTimersByTimeAsync(150);
      expect(write.mock.calls).toEqual([[2, true], [2, false]]);
      controller.abort();
      await execution;
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses delays from the blocks and cancels outstanding timers", async () => {
    vi.useFakeTimers();
    try {
      const write = vi.fn();
      const controller = new AbortController();
      const program = workspaceToProgram(blink.workspace);
      const wait = program.forever[1];
      if (wait.kind !== "delay" || wait.value.kind !== "number") throw new Error("Thiếu khối chờ trong mẫu.");
      wait.value.value = 275;
      const execution = runProgram(program, { signal: controller.signal, write, light: () => 50, log: vi.fn() });
      const result = execution.catch(() => "stopped");
      await vi.advanceTimersByTimeAsync(274);
      expect(write.mock.calls).toEqual([[2, true]]);
      await vi.advanceTimersByTimeAsync(1);
      expect(write.mock.calls).toEqual([[2, true], [2, false]]);
      controller.abort();
      expect(await result).toBe("stopped");
      await vi.advanceTimersByTimeAsync(600);
      expect(write).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});

it("runs the advanced math and logic blocks and generates each ESP32 target", async () => {
  const number = (VALUE: number) => ({ shadow: { type: "kido_number", fields: { VALUE } } });
  const program = workspaceToProgram({ blocks: { languageVersion: 0, blocks: [{
    type: "kido_start", inputs: { BODY: { block: {
      type: "kido_log", inputs: { VALUE: { block: {
        type: "kido_minmax", fields: { OP: "MAX" }, inputs: {
          A: { block: { type: "kido_abs", inputs: { A: number(-7) } } }, B: number(2),
        },
      } } }, next: { block: {
        type: "kido_led", inputs: { VALUE: { block: {
          type: "kido_not", inputs: { A: { shadow: { type: "kido_boolean", fields: { VALUE: "FALSE" } } } },
        } } },
      } },
    } } },
  }] } });
  const write = vi.fn();
  const log = vi.fn();
  await runProgram(program, { signal: new AbortController().signal, write, log, light: () => 0 });
  expect(log).toHaveBeenCalledWith("7");
  expect(write).toHaveBeenCalledWith(2, true);
  expect(generateCode(program, "javascript", "esp32-s3")).toContain("Math.max(Math.abs(-7), 2)");
  expect(generateCode(program, "python", "esp32-s3")).toContain("max(abs(-7), 2)");
  expect(generateCode(program, "cpp", "esp32-s3")).toContain("max((double)fabs(-7), (double)2)");
});
