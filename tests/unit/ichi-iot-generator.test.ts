import { describe, expect, it, vi } from "vitest";
import { ichiIoTBlocks as blocks, type IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { createCompilerService } from "@/services/compiler/compiler.service";
import { exportWorkspaceFirmwareSource, getWorkspaceCodePreview, workspaceToFirmwareProgram } from "@/services/generator/code-generator.service";
import type { JsonObject } from "@/types/studio";

const board = "esp32-devkit-v1";
const streams: IchiBlockStream[] = [
  { virtualPin: "V0", name: "Relay", dataType: "boolean", direction: "output" },
  { virtualPin: "V1", name: "Số đếm", dataType: "integer", direction: "input" },
  { virtualPin: "V2", name: "Chữ", dataType: "string", direction: "bidirectional" },
  { virtualPin: "V255", name: "Nhiệt độ", dataType: "float", direction: "input" },
];
const workspace = (...blocks: JsonObject[]): JsonObject => ({ blocks: { languageVersion: 0, blocks } });
const start = (block: JsonObject): JsonObject => ({ type: "kido_start", inputs: { BODY: { block } } });
const send = (pin: string, dataType: string, value: JsonObject): JsonObject => ({
  type: blocks.send, id: "publish", fields: { PIN: pin, DATA_TYPE: dataType }, inputs: { VALUE: { block: value } },
});
const number = (value: number): JsonObject => ({ type: "math_number", fields: { NUM: value } });
const wifi = { type: blocks.wifi, fields: { PASSWORD: "private-network-placeholder" }, next: {
  block: { type: blocks.connect, fields: { TOKEN: "private-device-placeholder" } },
} };
const onConnected = { type: blocks.connected, inputs: { BODY: { block: send("V1", "integer", number(7)) } } };
const onReceive = { type: blocks.receive, fields: { PIN: "V0", DATA_TYPE: "boolean" }, inputs: { BODY: { block: {
  type: "kido_gpio_write", fields: { PIN: 2 }, inputs: { VALUE: { block: { type: blocks.read, fields: { PIN: "V0", DATA_TYPE: "boolean" } } } },
} } } };
const loop = { type: "kido_forever", inputs: { BODY: { block: { type: blocks.update, next: { block: {
  type: "kido_if", inputs: { TEST: { block: { type: blocks.status } }, THEN: { block: { type: blocks.disconnect } } },
} } } } } };

describe("ICHI IOT ESP32 code generation", () => {
  it("produces matching ESP-IDF and PlatformIO source for the nine blocks without provisioning credentials", async () => {
    const example = workspace(start(wifi), onConnected, onReceive, loop);
    const program = workspaceToFirmwareProgram(example, streams);
    const espIdf = vi.fn(async (_source: string, _target: string) => []);
    const platformio = vi.fn(async (_source: string, _target: string) => []);
    const compiler = createCompilerService({ "esp-idf": espIdf, platformio });
    for (const id of ["esp-idf", "platformio"] as const) {
      await compiler.start({ compiler: id, board, program }, () => {});
    }
    const source = espIdf.mock.calls[0][0];
    expect(platformio.mock.calls[0][0]).toBe(source);
    expect(espIdf.mock.calls[0][1]).toBe("esp32");
    expect(platformio.mock.calls[0][1]).toBe("esp32");
    expect(exportWorkspaceFirmwareSource(example, board, streams)).toBe(source);
    expect(getWorkspaceCodePreview(example, "cpp", board, streams).source).toBe(source);
    for (const line of ["connect_wifi()", "connect()", "take_connected()", "take_received(0, kido_ichi_iot::DataType::boolean)",
      "publish_integer(1, 7.0)", "read_boolean(0)", "connected()", "update()", "disconnect()"]) {
      expect(source).toContain("kido_ichi_iot::" + line);
    }
    expect(source.indexOf('#include "kido_ichi_iot.hpp"')).toBeLessThan(source.indexOf("void khi_ichi_ket_noi()"));
    expect(source.indexOf("void khi_ichi_nhan_v0_boolean()")).toBeLessThan(source.indexOf("void kido_run_program()"));
    expect(source).toContain("bai_hoc.xu_ly_su_kien_ichi_iot();");
    expect(source).not.toContain("private-network-placeholder");
    expect(source).not.toContain("private-device-placeholder");
  });

  it("groups callbacks for the same pin in a program made up entirely of events", () => {
    const another = { ...onReceive, inputs: { BODY: { block: send("V2", "string", { type: "text", fields: { TEXT: "OK" } }) } } };
    const source = exportWorkspaceFirmwareSource(workspace(onReceive, another), board, streams);
    expect(source.match(/take_received\(0,/g)).toHaveLength(1);
    expect(source).toMatch(/void khi_ichi_nhan_v0_boolean\(\) \{\s+kido_write<2>\([^\n]+\);\s+kido_ichi_iot::publish_string\(2,/);
    expect(source).toContain("while (kido_live::persistent_enabled()) {");
  });

  it("rejects missing or invalid Virtual Pins, direction mismatches and invalid value types before emitting code", () => {
    for (const [pin, type, value, error] of [
      ["V256", "integer", number(1), /V0 đến V255/],
      ["V5", "integer", number(1), /không có trên thiết bị/],
      ["V0", "boolean", { type: "logic_boolean" }, /không khớp kiểu hoặc chiều/],
      ["V1", "float", number(1), /không khớp kiểu hoặc chiều/],
      ["V1", "integer", number(1.5), /không đúng kiểu Datastream/],
      ["V2", "string", number(1), /không đúng kiểu Datastream/],
    ] as const) {
      expect(() => exportWorkspaceFirmwareSource(workspace(start(send(pin, type, value))), board, streams)).toThrow(error);
    }
    const invalidReceive = { ...onReceive, fields: { PIN: "V1", DATA_TYPE: "integer" } };
    expect(() => exportWorkspaceFirmwareSource(workspace(invalidReceive), board, streams)).toThrow(/không khớp kiểu hoặc chiều/);
  });

  it("generates the two other value types and keeps old firmware free of the Ichi include", () => {
    const example = workspace(start(send("V255", "float", number(23.5))), start(send("V2", "string", { type: "text", fields: { TEXT: "OK" } })));
    const source = exportWorkspaceFirmwareSource(example, board, streams);
    expect(source).toContain("kido_ichi_iot::publish_float(255, 23.5)");
    expect(source).toContain('kido_ichi_iot::publish_string(2, std::string_view("\\117\\113", 2))');
    const legacy = exportWorkspaceFirmwareSource(workspace(start({ type: "kido_delay", inputs: { MS: { block: number(100) } } })), board);
    expect(legacy).toContain("kido_delay(100.0)");
    expect(legacy).not.toContain("kido_ichi_iot");
  });
});
