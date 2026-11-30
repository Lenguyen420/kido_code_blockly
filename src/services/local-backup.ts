import { z } from "zod";
import { extensionIds } from "@/core/extensions/catalog";
import { openStudioDatabase } from "@/db/studio-db";
import { seedDemoData } from "@/db/seed";
import { parseLocalJson, projectSchema } from "@/core/projects/schema";
import { channelValueSchema, commandSchema, deviceSchema } from "@/core/iot/validation";
import { dashboardSchema } from "@/core/iot/dashboard";
import { robotId } from "@/mocks/devices";
import { publishIoTChange } from "@/stores/iot-state";
import { themeModes } from "@/types/theme";
import { omitCredentialKeys } from "@/utils/credential-keys";
import type { ThemeMode } from "@/types/theme";

const telemetry = z.object({
  id: z.uuid(), deviceId: z.string().min(1).max(100), channelId: z.string().min(1).max(100),
  value: channelValueSchema, timestamp: z.iso.datetime(),
}).strict();
const ack = z.discriminatedUnion("status", [
  z.object({ commandId: z.uuid(), status: z.literal("ack"), reportedValue: channelValueSchema }).strict(),
  z.object({ commandId: z.uuid(), status: z.enum(["failed", "expired"]), error: z.string().max(300) }).strict(),
]);
const command = commandSchema.extend({ ack: ack.optional() }).refine((item) => !item.ack || item.ack.commandId === item.commandId);
const backupSchema = z.object({
  format: z.literal("kido-studio"), version: z.literal(1),
  projects: z.array(projectSchema).max(2000), devices: z.array(deviceSchema).max(500),
  dashboards: z.array(dashboardSchema).max(500), telemetry: z.array(telemetry).max(24_000),
  commands: z.array(command).max(24_000),
  preferences: z.object({
    theme: z.enum(themeModes), extensions: z.array(z.enum(extensionIds)).max(extensionIds.length),
    reduceMotion: z.boolean(),
  }).strict(),
}).strict();
export const BACKUP_LIMIT = 15_000_000;
type Backup = z.infer<typeof backupSchema>;

export async function exportBackup(preferences: { theme: ThemeMode; extensions: Backup["preferences"]["extensions"]; reduceMotion: boolean }) {
  await seedDemoData();
  const tx = (await openStudioDatabase()).transaction(["projects", "devices", "dashboards", "telemetry", "commands"], "readonly");
  const [projects, devices, dashboards, telemetry, commands] = await Promise.all([
    tx.objectStore("projects").getAll(), tx.objectStore("devices").getAll(), tx.objectStore("dashboards").getAll(),
    tx.objectStore("telemetry").getAll(), tx.objectStore("commands").getAll(),
  ]);
  await tx.done;
  const content = JSON.stringify({ format: "kido-studio", version: 1, projects, devices, dashboards, telemetry, commands, preferences }, omitCredentialKeys, 2);
  if (new TextEncoder().encode(content).length > BACKUP_LIMIT) throw new Error("Dữ liệu vượt giới hạn 15 MB của bản sao lưu.");
  return content;
}

function assertUnique(values: string[]) {
  if (new Set(values).size !== values.length) throw new Error("Tệp sao lưu có mã dữ liệu trùng lặp.");
}

export function parseBackup(text: string) {
  const result = backupSchema.safeParse(parseLocalJson(text, BACKUP_LIMIT));
  if (!result.success) throw new Error("Tệp sao lưu Kido Code không đúng định dạng.");
  const data = result.data;
  for (const list of [data.projects, data.devices, data.dashboards, data.telemetry]) assertUnique(list.map((item) => item.id));
  assertUnique(data.commands.map((item) => item.commandId));
  return data;
}

export async function restoreBackup(data: Backup) {
  const tx = (await openStudioDatabase()).transaction(["projects", "devices", "dashboards", "telemetry", "commands", "settings"], "readwrite");
  try {
    for (const name of tx.objectStoreNames) await tx.objectStore(name).clear();
    for (const item of data.projects) await tx.objectStore("projects").add(item);
    for (const item of data.devices) await tx.objectStore("devices").add(item.id === robotId ? {
      ...item, channels: item.channels.map((channel) => channel.id === "direction" && channel.type === "string" ? { ...channel, value: "stop" } : channel),
    } : item);
    for (const item of data.dashboards) await tx.objectStore("dashboards").add(item);
    for (const item of data.telemetry) await tx.objectStore("telemetry").add(item);
    for (const item of data.commands) await tx.objectStore("commands").add(item.ack ? item : {
      ...item, ack: { commandId: item.commandId, status: "failed", error: "Đã đóng phiên mô phỏng." },
    });
    await tx.objectStore("settings").add({ key: "demo-seed-v1", value: true });
    await tx.done;
  } catch (error) {
    try { tx.abort(); } catch { /* A request error may already have aborted the transaction. */ }
    await tx.done.catch(() => {});
    throw error;
  }
  publishIoTChange();
}
