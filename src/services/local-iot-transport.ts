import type { IDBPObjectStore } from "idb";
import { sampleChannel } from "@/core/iot/demo-readings";
import { openStudioDatabase, type StudioSchema } from "@/db/studio-db";
import { seedDemoData } from "@/db/seed";
import { checkCommandValue, commandSchema } from "@/core/iot/validation";
import { robotDirections, robotId } from "@/mocks/devices";
import { publishIoTChange } from "@/stores/iot-state";
import type { Ack, Channel, ChannelValue, Command, Device, Telemetry } from "@/types/studio";
import { deviceConnectionKey } from "./device-repository";
import type { IoTEvent, IoTTransport } from "./contracts";
import { studioApiEnabled, studioData, studioRecordPath } from "./studio-api";

const RESPONSE_MS = 110;
const MAX_HISTORY = 60;
const prefix = (...keys: string[]) => IDBKeyRange.bound(keys, [...keys, []]);

function checkedChannel(device: Device | undefined, command: Command) {
  if (!device || device.status === "offline") throw new Error("Thiết bị đang ngoại tuyến.");
  const channel = device.channels.find(({ id }) => id === command.channelId);
  if (!channel) throw new Error("Kênh không còn tồn tại.");
  checkCommandValue(channel, command.value);
  if (device.id === robotId && channel.id === "direction" && !robotDirections.some((direction) => direction === command.value)) {
    throw new Error("Hướng di chuyển không hợp lệ.");
  }
  return channel;
}

function withValue(channel: Channel, value: ChannelValue): Channel {
  if (channel.type === "boolean" && typeof value === "boolean") return { ...channel, value };
  if (channel.type === "number" && typeof value === "number") return { ...channel, value };
  if (channel.type === "string" && typeof value === "string") return { ...channel, value };
  throw new Error("Sai kiểu dữ liệu của kênh.");
}

type TelemetryStore = IDBPObjectStore<StudioSchema, ["devices", "telemetry"] | ["devices", "commands", "telemetry", "settings"], "telemetry", "readwrite">;
async function addTelemetry(store: TelemetryStore, deviceId: string, channel: Channel, timestamp: string): Promise<Telemetry> {
  const record = { id: crypto.randomUUID(), deviceId, channelId: channel.id, value: channel.value, timestamp };
  await store.add(record);
  const index = store.index("by-channel-time");
  const range = prefix(deviceId, channel.id);
  const surplus = (await index.count(range)) - MAX_HISTORY;
  if (surplus > 0) for (const id of await index.getAllKeys(range, surplus)) await store.delete(id);
  return record;
}

class LocalIoTTransport implements IoTTransport {
  private connection?: Promise<void>;
  private epoch = 0;
  private listeners = new Set<(event: IoTEvent) => void>();
  private pending = new Map<string, { finish: (reason?: string) => void; command: Command }>();
  private movement?: ReturnType<typeof setTimeout>;

  connect() {
    this.connection ??= seedDemoData().catch((error: unknown) => { this.connection = undefined; throw error; });
    return this.connection;
  }

  async disconnect() {
    this.epoch++;
    this.connection = undefined;
    for (const pending of this.pending.values()) pending.finish("Đã đóng phiên mô phỏng.");
    clearTimeout(this.movement);
    await this.stopRobot();
  }

  subscribe(listener: (event: IoTEvent) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  async sendCommand(command: Command) { await this.submit(command); }

  reportStatus(id: string, status: Device["status"]) {
    if (status === "offline") {
      for (const entry of this.pending.values()) {
        if (entry.command.deviceId === id) entry.finish("Thiết bị đang ngoại tuyến.");
      }
      if (id === robotId) clearTimeout(this.movement);
    }
    this.emit({ type: "status", deviceId: id, status });
  }

  private emit(event: IoTEvent) {
    for (const listener of this.listeners) listener(event);
    publishIoTChange();
  }

  async submit(input: Command): Promise<Ack> {
    const command = commandSchema.parse(input);
    const epoch = this.epoch;
    if (!this.connection) throw new Error("Chưa mở phiên mô phỏng.");
    await this.connection;
    const db = await openStudioDatabase();
    const initial = db.transaction(["commands", "devices", "settings"], "readwrite");
    const versionKey = deviceConnectionKey(command.deviceId);
    let deviceVersion: unknown;
    const history = initial.objectStore("commands");
    try {
      checkedChannel(await initial.objectStore("devices").get(command.deviceId), command);
      if (epoch !== this.epoch) throw new Error("Đã đóng phiên mô phỏng.");
      deviceVersion = (await initial.objectStore("settings").get(versionKey))?.value;
      await history.add(command);
    } catch (error) {
      await initial.done.catch(() => {});
      throw error;
    }
    await initial.done;
    publishIoTChange();
    if (command.deviceId === robotId && command.channelId === "direction") {
      for (const entry of this.pending.values()) {
        if (entry.command.deviceId === robotId && entry.command.channelId === "direction") entry.finish("Đã có lệnh di chuyển mới.");
      }
    }
    const expires = Date.parse(command.issuedAt) + command.ttlMs;
    const reason = await new Promise<string | undefined>((resolve) => {
      const finish = (reason?: string) => { clearTimeout(timer); this.pending.delete(command.commandId); resolve(reason); };
      const timer = setTimeout(finish, Math.max(0, Math.min(RESPONSE_MS, expires - Date.now())));
      this.pending.set(command.commandId, { command, finish });
      if (epoch !== this.epoch) finish("Đã đóng phiên mô phỏng.");
    });

    const tx = db.transaction(["devices", "commands", "telemetry", "settings"], "readwrite");
    const devices = tx.objectStore("devices");
    const current = await devices.get(command.deviceId);
    const commands = tx.objectStore("commands");
    const preserved = await commands.get(command.commandId);
    const version = (await tx.objectStore("settings").get(versionKey))?.value;
    let telemetry: Telemetry | undefined;
    let ack: Ack;
    if (Date.now() >= expires) ack = { commandId: command.commandId, status: "expired", error: "Lệnh đã hết thời hạn." };
    else if (reason || epoch !== this.epoch) ack = { commandId: command.commandId, status: "failed", error: reason ?? "Đã đóng phiên mô phỏng." };
    else if (!preserved || preserved.ack || version !== deviceVersion) ack = { commandId: command.commandId, status: "failed", error: "Phiên thiết bị đã thay đổi." };
    else {
      try {
        const channel = withValue(checkedChannel(current, command), command.value);
        const timestamp = new Date().toISOString();
        await devices.put({ ...current!, lastSeen: timestamp, channels: current!.channels.map((item) => item.id === channel.id ? channel : item) });
        if (channel.access !== "write") telemetry = await addTelemetry(tx.objectStore("telemetry"), command.deviceId, channel, timestamp);
        ack = { commandId: command.commandId, status: "ack", reportedValue: command.value };
      } catch (error) {
        ack = { commandId: command.commandId, status: "failed", error: error instanceof Error ? error.message : "Lệnh thất bại." };
      }
    }
    if (preserved && !preserved.ack) await commands.put({ ...command, ack });
    const index = commands.index("by-device-time");
    const range = prefix(command.deviceId);
    const excess = await index.count(range) - MAX_HISTORY;
    if (excess > 0) for (const id of await index.getAllKeys(range, excess)) await commands.delete(id);
    await tx.done;
    if (ack.status === "ack" && command.deviceId === robotId && command.channelId === "direction") {
      clearTimeout(this.movement);
      if (command.value !== "stop") this.movement = setTimeout(() => { void this.stopRobot().catch(() => {}); }, Math.max(0, expires - Date.now()));
    }
    if (telemetry) this.emit({ type: "telemetry", telemetry });
    this.emit({ type: "ack", ack });
    return ack;
  }

  async snapshot(id: string) {
    const tx = (await openStudioDatabase()).transaction(["devices", "telemetry"], "readwrite");
    const devices = tx.objectStore("devices");
    const device = await devices.get(id);
    if (!device || device.status === "offline") { await tx.done; throw new Error("Thiết bị đang ngoại tuyến."); }
    const timestamp = new Date().toISOString();
    const channels = device.channels.map((channel) => sampleChannel(device.id, channel, Date.parse(timestamp)));
    await devices.put({ ...device, lastSeen: timestamp, channels });
    const samples: Telemetry[] = [];
    for (const channel of channels) {
      if (channel.access !== "write") samples.push(await addTelemetry(tx.objectStore("telemetry"), id, channel, timestamp));
    }
    await tx.done;
    for (const telemetry of samples) this.emit({ type: "telemetry", telemetry });
    if (!samples.length) publishIoTChange();
  }

  async stopRobot() {
    const tx = (await openStudioDatabase()).transaction(["devices", "telemetry"], "readwrite");
    const store = tx.objectStore("devices");
    const robot = await store.get(robotId);
    const direction = robot?.channels.find((channel) => channel.id === "direction");
    let telemetry: Telemetry | undefined;
    if (robot && direction?.type === "string" && direction.value !== "stop") {
      const stop = { ...direction, value: "stop" };
      await store.put({ ...robot, channels: robot.channels.map((channel) => channel.id === stop.id ? stop : channel) });
      telemetry = await addTelemetry(tx.objectStore("telemetry"), robotId, stop, new Date().toISOString());
    }
    await tx.done;
    if (telemetry) this.emit({ type: "telemetry", telemetry });
  }
}

export const localIoT = new LocalIoTTransport();

export async function sendDemoCommand(deviceId: string, channelId: string, value: ChannelValue, ttlMs = 2500) {
  if (studioApiEnabled) {
    const ack = await studioData<Ack>(studioRecordPath("devices", deviceId) + "/commands", "POST", {
      commandId: crypto.randomUUID(), channelId, value, issuedAt: new Date().toISOString(), ttlMs,
    });
    publishIoTChange();
    return ack;
  }
  await localIoT.connect();
  return localIoT.submit({ commandId: crypto.randomUUID(), deviceId, channelId, value, issuedAt: new Date().toISOString(), ttlMs });
}

export async function takeDemoSnapshot(deviceId: string) {
  if (!studioApiEnabled) return localIoT.snapshot(deviceId);
  await studioData(studioRecordPath("devices", deviceId) + "/snapshot", "POST");
  publishIoTChange();
}

export function reportDemoStatus(deviceId: string, status: Device["status"]) {
  if (!studioApiEnabled) localIoT.reportStatus(deviceId, status);
}
