import { expect, it, vi } from "vitest";
import * as Blockly from "blockly";
import { workspaceToProgram } from "@/core/blockly/translate";
import { registerBlocks, toolbox } from "@/core/blockly/blocks";
import { generateCode } from "@/core/generators/generate";
import { runProgram } from "@/core/runtime/interpreter";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { extensionCatalog, extensionForBoard, extensionInstalled, extensionToolbox, setExtensionInstalled } from "@/core/extensions/manager";
import type { JsonObject } from "@/types/studio";

it("keeps saved Rover hex colors and uses Vietnamese labels for preset values", () => {
  registerBlocks();
  const workspace = new Blockly.Workspace();
  try {
    const block = Blockly.serialization.blocks.append({ type: "kido_rover_rgb", fields: { COLOR: "#12ab34" } }, workspace);
    const color = block.getField("COLOR")!;
    expect(color.getText()).toBe("Màu #12AB34");
    expect(block.getFieldValue("COLOR")).toBe("#12AB34");
    color.setValue("#ffff00");
    expect(color.getText()).toBe("Vàng");
    expect(Blockly.serialization.blocks.save(block)?.fields?.COLOR).toBe("#FFFF00");
    const all = workspace.newBlock("kido_rover_rgb_all");
    const array = workspace.newBlock("kido_rover_rgb_array");
    expect(all.getField("COLOR")?.getText()).toBe("Xanh da trời");
    expect(array.getField("COLOR6")?.getText()).toBe("Tắt");
  } finally {
    workspace.dispose();
  }
});

it("filters the static catalog and installs and removes Rover features as one library", () => {
  for (const board of ["esp32-devkit-v1", "esp32-s3"] as const) {
    expect(extensionCatalog(board).map(({ id }) => id)).toEqual([board]);
    expect(setExtensionInstalled(["signals"], "rover", true, board)).toEqual(["signals"]);
  }
  const selection = setExtensionInstalled(["signals", "rover-servo"], "rover", true, "yolobit-rover");
  expect(extensionInstalled("rover", selection)).toBe(true);
  expect(extensionToolbox(selection, "yolobit-rover").map(({ name }) => name)).toEqual(["Rover"]);
  expect(extensionInstalled("rover", ["rover-servo"])).toBe(true);
  expect(extensionToolbox(["rover-servo"], "yolobit-rover")).toEqual(extensionToolbox(selection, "yolobit-rover"));
  expect(extensionToolbox(selection, "esp32-s3").map(({ name }) => name)).toEqual(["ESP32-S3"]);
  const removed = setExtensionInstalled(selection, "rover", false, "yolobit-rover");
  expect(removed).toEqual(["signals"]);
  expect(extensionInstalled("rover", removed)).toBe(false);
  expect(extensionToolbox(removed, "yolobit-rover")).toEqual([]);
  const roverToolbox = toolbox([], "yolobit-rover");
  expect(roverToolbox.contents).not.toContainEqual(expect.objectContaining({ name: "Bluetooth LE" }));
  const esp32Toolbox = toolbox([], "esp32-devkit-v1");
  expect(esp32Toolbox.contents).toContainEqual(expect.objectContaining({ name: "Bluetooth LE" }));
  expect(toolbox([], "esp32-s3")).toEqual(esp32Toolbox);
  expect(toolbox([], "esp32-c3")).toEqual(esp32Toolbox);
  const contents = extensionForBoard("yolobit-rover")?.toolbox.contents ?? [];
  expect(contents.filter(({ kind }) => kind === "label").map((item) => "text" in item && item.text))
    .toEqual(["Di chuyển", "Servo", "Cảm biến", "Đèn LED", "Điều khiển hồng ngoại"]);
  expect(contents.filter(({ kind }) => kind === "block")).toHaveLength(20);
});

it("installs the two ESP32 libraries independently and preserves shared legacy selections", () => {
  const legacy = ["network", "rover-sensors"] as const;
  const installed = setExtensionInstalled(["rover-sensors"], "esp32-devkit-v1", true, "esp32-devkit-v1");
  expect(installed).toEqual(["rover-sensors", "esp32-devkit-v1"]);
  expect(extensionToolbox(installed, "esp32-s3")).toEqual([]);
  expect(extensionInstalled("esp32-devkit-v1", legacy)).toBe(true);
  expect(extensionInstalled("esp32-s3", legacy)).toBe(true);
  const onlyS3 = setExtensionInstalled(legacy, "esp32-devkit-v1", false, "esp32-devkit-v1");
  expect(onlyS3).toEqual(["rover-sensors", "esp32-s3"]);
  expect(extensionToolbox(onlyS3, "esp32-devkit-v1")).toEqual([]);
  expect(extensionToolbox(onlyS3, "esp32-s3").map(({ name }) => name)).toEqual(["ESP32-S3"]);
  const [group] = extensionToolbox(installed, "esp32-devkit-v1");
  expect(group.name).toBe("ESP32 DevKit V1");
  expect(group.contents.filter(({ kind }) => kind === "label").map((item) => "text" in item && item.text))
    .toEqual(["PWM và servo", "Động cơ", "Wi-Fi và IoT mẫu", "Toán mở rộng", "Logic mở rộng"]);
  expect(group.contents.filter(({ kind }) => kind === "block")).toHaveLength(9);
  expect(extensionCatalog("yolobit-rover").map(({ id }) => id)).toEqual(["rover"]);
  expect(setExtensionInstalled([], "esp32-devkit-v1", true, "esp32-s3")).toEqual([]);
  expect(setExtensionInstalled([], "esp32-s3", true, "yolobit-rover")).toEqual([]);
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
