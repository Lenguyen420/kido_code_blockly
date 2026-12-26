import "fake-indexeddb/auto";
import * as Blockly from "blockly";
import { expect, it, vi } from "vitest";
import { registerBlocks } from "@/core/blockly/blocks";
import type { IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { ichiSampleFiles, ichiSampleId, type IchiSampleId } from "@/core/iot/sample-projects";
import { createCompilerService } from "@/services/compiler/compiler.service";
import { exportWorkspaceFirmwareSource, workspaceToFirmwareProgram } from "@/services/generator/code-generator.service";
import { exportProject, importProject } from "@/services/project-repository";
import type { JsonObject } from "@/types/studio";

const samples: { id: IchiSampleId; streams: IchiBlockStream[]; code: string[] }[] = [
  {
    id: "ichi-led-gpio25",
    streams: [{ virtualPin: "V0", name: "LED", dataType: "boolean", direction: "output" }],
    code: ["kido_mode<25, GPIO_MODE_OUTPUT>();", "kido_write<25>(false);", "kido_ichi_iot::listen(0, kido_ichi_iot::DataType::boolean);",
      "kido_ichi_iot::take_received(0, kido_ichi_iot::DataType::boolean)", "kido_write<25>(kido_ichi_iot::read_boolean(0));",
      "kido_ichi_iot::finish_received(kido_live::persistent_enabled());"],
  },
  {
    id: "ichi-dht20",
    streams: [{ virtualPin: "V0", name: "Nhiệt độ", dataType: "float", direction: "input" },
      { virtualPin: "V1", name: "Độ ẩm", dataType: "float", direction: "input" }],
    code: ["KidoHomebitI2c<21, 22, 39>", "_kido_home_bus.begin(true, false)", "if (kido_ichi_iot::connected())",
      "_kido_home_bus.measure();", "kido_ichi_iot::publish_float(0, _kido_home_bus.read_temperature());",
      "kido_ichi_iot::publish_float(1, _kido_home_bus.read_humidity());", "kido_delay(2000.0);"],
  },
];
const credentialKeys = /["'](?:ssid|password|deviceToken|token|deviceId|brokerHost|endpoint)["']\s*:/i;

it.each(samples)("imports $id JSON and generates source for ESP-IDF and PlatformIO", async ({ id, streams, code }) => {
  const file = ichiSampleFiles[id];
  const text = JSON.stringify(file);
  expect(text).not.toMatch(credentialKeys);
  const project = await importProject(text);
  expect(project.id).not.toBe(file.project.id);
  expect(project.deviceId).toBeUndefined();
  expect(project.boardId).toBe("esp32-devkit-v1");
  expect(exportProject(project)).not.toMatch(credentialKeys);

  registerBlocks();
  const workspace = new Blockly.Workspace();
  let snapshot: JsonObject;
  try {
    Blockly.serialization.workspaces.load(project.workspace, workspace);
    snapshot = Blockly.serialization.workspaces.save(workspace) as JsonObject;
  } finally { workspace.dispose(); }
  expect(ichiSampleId(snapshot)).toBe(id);

  const program = workspaceToFirmwareProgram(snapshot, streams);
  expect(JSON.stringify(program)).not.toMatch(credentialKeys);
  const native = vi.fn(async (_source: string, _target: string) => []);
  const platformio = vi.fn(async (_source: string, _target: string) => []);
  const compiler = createCompilerService({ "esp-idf": native, platformio });
  for (const engine of ["esp-idf", "platformio"] as const) {
    await compiler.start({ compiler: engine, board: project.boardId, program }, () => {});
  }
  const source = exportWorkspaceFirmwareSource(snapshot, project.boardId, streams);
  expect(native.mock.calls[0].slice(0, 2)).toEqual([source, "esp32"]);
  expect(platformio.mock.calls[0].slice(0, 2)).toEqual([source, "esp32"]);
  for (const line of ["kido_ichi_iot::connect_wifi();", "kido_ichi_iot::connect();", "kido_ichi_iot::update();", ...code]) {
    expect(source).toContain(line);
  }
  expect(source).not.toMatch(/mqtts?:\/\/|ichi-[\da-f]{8}-/i);
});
