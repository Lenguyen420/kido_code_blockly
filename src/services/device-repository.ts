import { openStudioDatabase } from "@/db/studio-db";
import { seedDemoData } from "@/db/seed";
import { deviceSchema } from "@/core/iot/validation";
import { publishIoTChange } from "@/stores/iot-state";
import { robotId } from "@/mocks/devices";
import type { Device } from "@/types/studio";
import type { DeviceRepository } from "./contracts";

export const deviceRepository: DeviceRepository = {
  async list() { await seedDemoData(); return (await openStudioDatabase()).getAll("devices"); },
  async get(id) { await seedDemoData(); return (await openStudioDatabase()).get("devices", id); },
  async save(device) { await (await openStudioDatabase()).put("devices", deviceSchema.parse(device)); publishIoTChange(); },
  async remove(id) {
    const tx = (await openStudioDatabase()).transaction(["devices", "commands", "telemetry"], "readwrite");
    await tx.objectStore("devices").delete(id);
    const range = IDBKeyRange.bound([id], [id, []]);
    const commands = tx.objectStore("commands").index("by-device-time");
    const telemetry = tx.objectStore("telemetry").index("by-channel-time");
    for (let cursor = await commands.openCursor(range); cursor; cursor = await cursor.continue()) await cursor.delete();
    for (let cursor = await telemetry.openCursor(range); cursor; cursor = await cursor.continue()) await cursor.delete();
    await tx.done;
    publishIoTChange();
  },
};

export async function changeDevice(id: string, change: (device: Device) => Device) {
  const tx = (await openStudioDatabase()).transaction(["devices", "telemetry", "settings"], "readwrite");
  const devices = tx.objectStore("devices");
  const device = await devices.get(id);
  if (!device) { await tx.done; throw new Error("Thiết bị không còn tồn tại."); }
  const next = deviceSchema.parse(change(device));
  await devices.put(next);
  if (next.status !== device.status) {
    await tx.objectStore("settings").put({ key: deviceConnectionKey(id), value: crypto.randomUUID() });
  }
  const telemetry = tx.objectStore("telemetry");
  for (const old of device.channels) {
    if (next.channels.some((channel) => channel.id === old.id && channel.type === old.type)) continue;
    const range = IDBKeyRange.bound([id, old.id], [id, old.id, []]);
    for (const key of await telemetry.index("by-channel-time").getAllKeys(range)) await telemetry.delete(key);
  }
  await tx.done;
  publishIoTChange();
  return next;
}

export const deviceConnectionKey = (id: string) => "device-connection:" + id;

export async function setDeviceStatus(id: string, status: Device["status"]) {
  return changeDevice(id, (device) => ({
    ...device, status, lastSeen: status === "online" ? new Date().toISOString() : device.lastSeen,
    channels: id === robotId && status === "offline" ?
      device.channels.map((channel) => channel.id === "direction" && channel.type === "string" ? { ...channel, value: "stop" } : channel) : device.channels,
  }));
}

export type DeviceHistory = Awaited<ReturnType<typeof readDeviceHistory>>;
export async function readDeviceHistory(id: string) {
  const db = await openStudioDatabase();
  const tx = db.transaction(["telemetry", "commands"], "readonly");
  const range = IDBKeyRange.bound([id], [id, []]);
  const [telemetry, commands] = await Promise.all([
    tx.objectStore("telemetry").index("by-channel-time").getAll(range),
    tx.objectStore("commands").index("by-device-time").getAll(range),
  ]);
  await tx.done;
  const now = Date.now();
  return { telemetry, commands: commands.reverse().map((command) =>
    !command.ack && Date.parse(command.issuedAt) + command.ttlMs <= now ? {
      ...command, ack: { commandId: command.commandId, status: "expired" as const, error: "Lệnh đã hết thời hạn." },
    } : command) };
}
