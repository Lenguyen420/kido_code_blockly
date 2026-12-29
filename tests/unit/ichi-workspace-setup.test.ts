import { expect, it } from "vitest";
import { appendWorkspaceWidgets, workspaceSetup } from "@/core/iot/workspace-setup";
import { ichiSampleTemplates } from "@/core/iot/sample-projects";
import { ichiIoTBlocks } from "@/core/blockly/ichi-iot-fields";
import type { Dashboard, JsonObject } from "@/types/studio";
import { canBindWidget, textInputStatus } from "@/core/iot/dashboard";

const block = (type: string, PIN: string, DATA_TYPE = "boolean") => ({ type, fields: { PIN, DATA_TYPE } });
const workspace = (...blocks: JsonObject[]) => ({ blocks: { blocks } });

it("offers text input for writable strings and keeps the terminal for incoming text", () => {
  const plan = workspaceSetup(workspace(block(ichiIoTBlocks.send, "V0", "string"), block(ichiIoTBlocks.receive, "V1", "string"),
    block(ichiIoTBlocks.send, "V2", "string"), block(ichiIoTBlocks.read, "V2", "string")));
  expect(plan.errors).toEqual([]);
  expect(plan.channels.map(row => row.channel.widget)).toEqual(["terminal", "text-input", "text-input"]);
  expect(canBindWidget("text-input", { type: "string", access: "read" })).toBe(false);
  expect(canBindWidget("text-input", { type: "string", access: "write" })).toBe(true);
  expect(canBindWidget("text-input", { type: "string", access: "read-write" })).toBe(true);
  expect(canBindWidget("text-input", { type: "number", access: "write" })).toBe(false);
});

it("validates UTF-8 length and rejects empty or NUL-containing commands", () => {
  expect(textInputStatus("ệ".repeat(100))).toMatchObject({ bytes: 300, valid: true });
  expect(textInputStatus("ệ".repeat(100) + "a").valid).toBe(false);
  expect(textInputStatus("").valid).toBe(false);
  expect(textInputStatus("a\0b").valid).toBe(false);
});

it("combines active send and receive blocks, ignoring disabled blocks and duplicate reads", () => {
  const plan = workspaceSetup(workspace(block(ichiIoTBlocks.send, "V255"), block(ichiIoTBlocks.read, "V255"),
    block(ichiIoTBlocks.receive, "V255"), { ...block(ichiIoTBlocks.send, "V0"), enabled: false }));
  expect(plan.errors).toEqual([]);
  expect(plan.channels).toHaveLength(1);
  expect(plan.channels[0].channel).toMatchObject({ direction: "bidirectional", widget: "switch", virtualPin: "V255" });
});

it("names channels from the connected blocks in a custom workspace", () => {
  const send = (pin: string, data: string) => ({
    ...block(ichiIoTBlocks.send, pin, "float"),
    inputs: { VALUE: { block: { type: "kido_homebit_dht_read", fields: { DATA: data } } } },
  });
  const led = { type: "kido_led", inputs: { VALUE: { block: block(ichiIoTBlocks.read, "V0") } } };
  const program = workspace(led, send("V1", "temperature"), send("V2", "humidity"));
  const plan = workspaceSetup(program);
  expect(plan.channels.map(row => row.channel.name)).toEqual(["Đèn LED", "Nhiệt độ", "Độ ẩm"]);
  const existing = { ...plan.channels[0].channel, name: "Đèn lớp học" };
  expect(workspaceSetup(program, [existing]).channels[0].channel.name).toBe(existing.name);
});

it("retains DHT20 labels and rejects incompatible types in the program and on the device", () => {
  const dht = ichiSampleTemplates.find(row => row.id === "ichi-dht20")!;
  const plan = workspaceSetup(dht.workspace);
  expect(plan.channels.map(row => row.channel.unit)).toEqual(["°C", "%"]);
  const input = workspace(block(ichiIoTBlocks.send, "V0"), block(ichiIoTBlocks.send, "V0", "float"));
  expect(workspaceSetup(input).errors).toHaveLength(1);
  expect(workspaceSetup(workspace(block(ichiIoTBlocks.send, "V0")), [plan.channels[0].channel]).errors).toHaveLength(1);
});

it("widens direction without replacing channels and appends widgets once below saved layouts", () => {
  const input = workspace(block(ichiIoTBlocks.receive, "V0"), block(ichiIoTBlocks.send, "V1", "float"));
  const streams = [{ virtualPin: "V0", name: "LED", dataType: "boolean", direction: "input" }] as const;
  const dashboard: Dashboard = { id: "dash", name: "IoT", deviceId: "board", widgets: [], layouts: {} };
  const plan = workspaceSetup(input, streams, dashboard, "board");
  expect(plan.changes[0]).toMatchObject({ create: false, widen: true });
  const channels = plan.changes.map(row => row.channel);
  const saved = appendWorkspaceWidgets(dashboard, "board", channels);
  saved.layouts.sm![saved.widgets[0].id].y = 20;
  const updated = appendWorkspaceWidgets(saved, "board", [...channels, { ...channels[1], virtualPin: "V9" }]);
  expect(updated.widgets).toHaveLength(3);
  expect(updated.layouts.sm![saved.widgets[0].id].y).toBe(20);
  expect(updated.widgets[2].layout.y).toBe(23);
  expect(workspaceSetup(input, [{ ...streams[0], direction: "bidirectional" }, channels[1]], updated, "board").changes).toEqual([]);
});
