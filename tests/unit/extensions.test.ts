import { expect, it, vi } from "vitest";
import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode } from "@/core/generators/generate";
import { runProgram } from "@/core/runtime/interpreter";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { extensionCatalog, extensionForBoard, extensionInstalled, extensionToolbox, setExtensionInstalled } from "@/core/extensions/manager";
import type { JsonObject } from "@/types/studio";

it("filters the static catalog and installs and removes Rover features as one library", () => {
  for (const board of ["esp32-devkit-v1", "esp32-s3"] as const) {
    expect(extensionCatalog(board).map(({ id }) => id)).toContain("signals");
    expect(extensionCatalog(board).map(({ id }) => id)).not.toContain("rover");
    expect(setExtensionInstalled(["signals"], "rover", true, board)).toEqual(["signals"]);
  }
  const selection = setExtensionInstalled(["signals", "rover-servo"], "rover", true, "yolobit-rover");
  expect(extensionInstalled("rover", selection)).toBe(true);
  expect(extensionToolbox(selection, "yolobit-rover")).toHaveLength(5);
  expect(extensionToolbox(selection, "esp32-s3").map(({ name }) => name)).toEqual(["PWM và servo"]);
  const removed = setExtensionInstalled(selection, "rover", false, "yolobit-rover");
  expect(removed).toEqual(["signals"]);
  expect(extensionInstalled("rover", removed)).toBe(false);
  expect(extensionForBoard("yolobit-rover")?.toolbox.base.map(({ name }) => name)).toContain("Rover");
});

it("normalizes stock Blockly control blocks into a Rover program and rejects hidden input branches", () => {
  const workspace = (state: JsonObject): JsonObject => ({
    blocks: { languageVersion: 0, blocks: [{
      type: "kido_start", inputs: { BODY: { block: {
        type: "controls_repeat_ext", inputs: {
          TIMES: { shadow: { type: "math_number", fields: { NUM: 2 } } },
          DO: { block: {
            type: "controls_if", extraState: state, inputs: {
              IF0: { shadow: { type: "logic_boolean", fields: { BOOL: "FALSE" } } },
              IF1: { block: { type: "kido_rover_line", fields: { INDEX: "2" } } },
              DO1: { block: { type: "kido_rover_stop" } },
              ELSE: { block: { type: "kido_log", inputs: { VALUE: { shadow: { type: "text", fields: { TEXT: "Chào" } } } } } },
            },
          } },
        },
      } } },
    }] },
  });
  const project = workspace({ hasElse: true, elseIfCount: 1 });
  const rover = extensionForBoard("yolobit-rover")!;
  expect(isSupportedWorkspace(project)).toBe(true);
  expect(rover.generator(project).source).toContain("for _ in range(2):\n        if False:");
  expect(rover.generator(project).source).toContain("if (rover.read_line_sensors(2) == 1):");
  expect(rover.generator(project).source).toContain('print("Chào")');
  expect(rover.generator(project).required).toEqual(["read_line_sensors"]);
  expect(rover.runtime.prepareSimulation(project)).toEqual(rover.generator(project).program);
  expect(isSupportedWorkspace(workspace({ elseIfCount: 1 }))).toBe(false);
  expect(isSupportedWorkspace(workspace({ hasElse: true, elseIfCount: 90_000 }))).toBe(false);
});

it("generates and simulates standard arithmetic on ESP32", async () => {
  const number = (NUM: number) => ({ shadow: { type: "math_number", fields: { NUM } } });
  const workspace: JsonObject = { blocks: { languageVersion: 0, blocks: [{
    type: "kido_start", inputs: { BODY: { block: { type: "kido_log", inputs: { VALUE: { block: {
      type: "math_arithmetic", fields: { OP: "POWER" }, inputs: { A: number(-2), B: number(2) },
    } } } } } },
  }] } };
  const program = workspaceToProgram(workspace);
  const log = vi.fn();
  await runProgram(program, { signal: new AbortController().signal, log, write: vi.fn(), light: () => 0 });
  expect(log).toHaveBeenCalledWith("4");
  expect(generateCode(program, "javascript", "esp32-s3")).toContain("((-2) ** (2))");
  expect(generateCode(program, "python", "esp32-s3")).toContain("((-2) ** (2))");
  expect(generateCode(program, "cpp", "esp32-s3")).toContain("pow(-2, 2)");
});
