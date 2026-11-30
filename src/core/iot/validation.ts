import { z } from "zod";
import { virtualBoardIds } from "@/core/boards/profiles";
import type { Channel, ChannelValue } from "@/types/studio";

export const channelValueSchema = z.union([z.number(), z.boolean(), z.string().max(300)]);
const shared = { id: z.string().min(1).max(100), name: z.string().trim().min(1).max(100), access: z.enum(["read", "write", "read-write"]) };
export const channelSchema = z.discriminatedUnion("type", [
  z.object({ ...shared, type: z.literal("boolean"), value: z.boolean() }).strict(),
  z.object({ ...shared, type: z.literal("string"), value: z.string().max(300) }).strict(),
  z.object({ ...shared, type: z.literal("number"), value: z.number(), min: z.number().optional(), max: z.number().optional(), unit: z.string().max(24).optional() }).strict(),
]).refine((channel) => channel.type !== "number" || (
  (channel.min ?? -Infinity) <= channel.value && channel.value <= (channel.max ?? Infinity)
), "Giá trị phải nằm trong khoảng đã chọn.");

export const deviceSchema = z.object({
  id: z.string().min(1).max(100), name: z.string().trim().min(1).max(100), boardId: z.enum(virtualBoardIds),
  status: z.enum(["online", "offline"]), lastSeen: z.iso.datetime().nullable(), firmwareVersion: z.string().max(40),
  channels: z.array(channelSchema).max(50),
}).strict().refine((device) => new Set(device.channels.map((channel) => channel.id)).size === device.channels.length, "Mã kênh bị trùng.");

export const commandSchema = z.object({
  commandId: z.uuid(), deviceId: z.string().min(1).max(100), channelId: z.string().min(1).max(100),
  value: channelValueSchema, issuedAt: z.iso.datetime(), ttlMs: z.number().int().min(1).max(10_000),
}).strict();

export function checkCommandValue(channel: Channel, value: ChannelValue) {
  if (channel.access === "read") throw new Error("Kênh này chỉ đọc.");
  if (typeof value !== channel.type) throw new Error("Sai kiểu dữ liệu của kênh.");
  if (channel.type === "number" && typeof value === "number") {
    if (!Number.isFinite(value) || value < (channel.min ?? -Infinity) || value > (channel.max ?? Infinity)) {
      throw new Error("Giá trị vượt ngoài giới hạn của kênh.");
    }
  }
  if (typeof value === "string" && value.length > 300) throw new Error("Văn bản vượt quá 300 ký tự.");
}
