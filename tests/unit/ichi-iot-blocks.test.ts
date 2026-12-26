import * as Blockly from "blockly";
import { describe, expect, it } from "vitest";
import { registerBlocks, toolbox } from "@/core/blockly/blocks";
import { setIchiBlockStreams } from "@/core/blockly/ichi-iot-blocks";
import { emptyIchiPin, ichiIoTBlocks, type IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { blocklyCategoryColors } from "@/core/blockly/theme";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import type { JsonObject } from "@/types/studio";

const streams: IchiBlockStream[] = [
  { virtualPin: "V20", name: "Nhiệt độ", dataType: "float", direction: "input" },
  { virtualPin: "V2", name: "Nút", dataType: "boolean", direction: "output" },
  { virtualPin: "V4", name: "Relay", dataType: "boolean", direction: "bidirectional" },
  { virtualPin: "V7", name: "Trạng thái lịch sử", dataType: "boolean", direction: "input" },
  { virtualPin: "V0", name: "Đếm", dataType: "integer", direction: "input" },
];

describe("ICHI IOT Blockly", () => {
  it("registers the nine blocks and places them in the green ICHI IOT category", () => {
    registerBlocks();
    const workspace = new Blockly.Workspace();
    try {
      const types = Object.values(ichiIoTBlocks);
      const category = toolbox([], "esp32-devkit-v1").contents.find((item) => "name" in item && item.name === "ICHI IOT");
      expect(category).toMatchObject({ categorystyle: "ichiIot", contents: types.map((type) => expect.objectContaining({ type })) });
      expect(blocklyCategoryColors["--blockly-ichiIot"]).toBe("#009B72");
      expect(types).toHaveLength(9);
      for (const type of types) expect(workspace.newBlock(type).type).toBe(type);
      expect(workspace.newBlock(ichiIoTBlocks.update).toString()).toBe("cập nhật server ICHI IOT");
      expect(workspace.newBlock(ichiIoTBlocks.disconnect).toString()).toBe("ngắt kết nối server ICHI IOT");
      expect(workspace.newBlock(ichiIoTBlocks.connected).getInput("BODY")).not.toBeNull();
      expect(workspace.newBlock(ichiIoTBlocks.status).outputConnection?.getCheck()).toEqual(["Boolean"]);
    } finally { workspace.dispose(); }
  });

  it("filters pin dropdowns by device context, direction and exact data type", () => {
    registerBlocks();
    const workspace = new Blockly.Workspace();
    const other = new Blockly.Workspace();
    const getPins = (block: Blockly.Block) => (block.getField("PIN") as Blockly.FieldDropdown).getOptions(false).map(([, key]) => key);
    try {
      setIchiBlockStreams(workspace, streams);
      const send = workspace.newBlock(ichiIoTBlocks.send);
      const receive = workspace.newBlock(ichiIoTBlocks.receive);
      const read = workspace.newBlock(ichiIoTBlocks.read);
      expect(getPins(send)).toEqual([emptyIchiPin, "V4", "V7"]);
      expect(getPins(receive)).toEqual([emptyIchiPin, "V2", "V4"]);
      expect(getPins(read)).toEqual(getPins(receive));
      expect(getPins(other.newBlock(ichiIoTBlocks.send))).toEqual([emptyIchiPin]);
      setIchiBlockStreams(other, [], true);
      const unlinked = other.newBlock(ichiIoTBlocks.send);
      expect(getPins(unlinked)).toEqual([emptyIchiPin, ...Array.from({ length: 256 }, (_, i) => `V${i}`)]);
      unlinked.setFieldValue("V255", "PIN");
      expect(Blockly.serialization.blocks.save(unlinked)?.fields?.PIN).toBe("V255");
      send.setFieldValue("float", "DATA_TYPE");
      expect(getPins(send)).toEqual([emptyIchiPin, "V20"]);
      expect(send.getInput("VALUE")?.connection?.getCheck()).toEqual(["Number"]);
      read.setFieldValue("string", "DATA_TYPE");
      expect(getPins(read)).toEqual([emptyIchiPin]);
      expect(read.outputConnection?.getCheck()).toEqual(["String"]);
    } finally { workspace.dispose(); other.dispose(); }
  });

  it("serializes only pin and type, preserving the saved pin while the linked metadata is unavailable", () => {
    registerBlocks();
    const workspace = new Blockly.Workspace();
    try {
      const send = Blockly.serialization.blocks.append({ type: ichiIoTBlocks.send, fields: { DATA_TYPE: "boolean", PIN: "V7" } }, workspace);
      expect(send.getFieldValue("PIN")).toBe("V7");
      expect(send.getField("PIN")?.getText()).toContain("không khả dụng");
      setIchiBlockStreams(workspace, streams);
      expect(send.getField("PIN")?.getText()).toContain("Trạng thái lịch sử");
      workspace.newBlock(ichiIoTBlocks.wifi);
      workspace.newBlock(ichiIoTBlocks.connect);
      const saved = Blockly.serialization.workspaces.save(workspace) as JsonObject;
      expect(isSupportedWorkspace(saved)).toBe(true);
      expect(Blockly.serialization.blocks.save(send)?.fields).toEqual({ DATA_TYPE: "boolean", PIN: "V7" });
      expect(JSON.stringify(saved)).not.toContain("Trạng thái lịch sử");
      for (const field of ["PASSWORD", "TOKEN"]) {
        expect(isSupportedWorkspace({ blocks: { languageVersion: 0, blocks: [{ type: ichiIoTBlocks.wifi, fields: { [field]: "test-value" } }] } })).toBe(false);
      }
    } finally { workspace.dispose(); }
  });
});
