import { expect, it } from "vitest";
import { appendWorkspaceWidgets, updateWorkspaceWidgets, workspaceSetup } from "@/core/iot/workspace-setup";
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

it("repairs pin-only names and widget titles without replacing user labels", () => {
  const input = workspace({ ...block(ichiIoTBlocks.send, "V1", "float"),
    inputs: { VALUE: { block: { type: "kido_homebit_dht_read", fields: { DATA: "temperature" } } } } });
  const stream = { ...workspaceSetup(input).channels[0].channel, name: "V1" };
  const dashboard = appendWorkspaceWidgets({ id: "d", deviceId: "board", name: "IoT", widgets: [], layouts: {} }, "board", [stream]);
  const plan = workspaceSetup(input, [stream], dashboard, "board");
  expect(plan.changes[0]).toMatchObject({ rename: true, retitle: true, create: false, addWidget: false,
    channel: { virtualPin: "V1", name: "Nhiệt độ" } });
  const saved = updateWorkspaceWidgets(dashboard, "board", plan.changes);
  expect(saved.widgets.map(w => w.config.title)).toEqual(["Nhiệt độ"]);
  expect(workspaceSetup(input, [plan.channels[0].channel], saved, "board").changes).toEqual([]);
  saved.widgets[0].config.title = "Phòng học";
  expect(updateWorkspaceWidgets(saved, "board", plan.changes).widgets[0].config.title).toBe("Phòng học");
});

it("proposes units for new and existing DHT channels on arbitrary pins without overwriting custom units", () => {
  const send = (pin: string, data: string) => ({
    ...block(ichiIoTBlocks.send, pin, "float"),
    inputs: { VALUE: { block: { type: "kido_homebit_dht_read", fields: { DATA: data } } } },
  });
  const program = workspace(send("V7", "temperature"), send("V9", "humidity"));
  const streams = workspaceSetup(program).channels.map(row => row.channel);
  expect(streams.map(row => row.unit)).toEqual(["°C", "%"]);
  const dashboard = appendWorkspaceWidgets({ id: "d", deviceId: "board", name: "IoT", widgets: [], layouts: {} }, "board", streams);
  const saved = [{ ...streams[0], unit: null, name: "Phòng học" }, { ...streams[1], unit: "RH" }];
  const plan = workspaceSetup(program, saved, dashboard, "board");
  expect(plan.changes).toHaveLength(1);
  expect(plan.changes[0]).toMatchObject({ addUnit: true, rename: false, channel: { name: "Phòng học", unit: "°C" } });
  expect(plan.channels[1].channel.unit).toBe("RH");
});
