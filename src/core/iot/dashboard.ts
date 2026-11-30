import { z } from "zod";
import type { Channel, Widget } from "@/types/studio";

export const widgetLabels = {
  switch: "Công tắc", button: "Nút bấm", slider: "Thanh trượt", gauge: "Đồng hồ", value: "Giá trị",
  "line-chart": "Biểu đồ đường", led: "Đèn LED", terminal: "Nhật ký",
} satisfies Record<Widget["type"], string>;

const valueBox = z.object({ x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(2400), w: z.number().int().min(1).max(12), h: z.number().int().min(2).max(12) }).strict();
const key = z.string().min(1).max(100).refine((value) => !["__proto__", "constructor", "prototype"].includes(value));
const widgetSchema = z.object({
  id: key, type: z.enum(["switch", "button", "slider", "gauge", "value", "line-chart", "led", "terminal"]),
  deviceId: key, channelId: key, config: z.object({ title: z.string().trim().min(1).max(90) }).strict(), layout: valueBox,
}).strict();
export const dashboardSchema = z.object({
  id: key, name: z.string().trim().min(1).max(100), deviceId: key, widgets: z.array(widgetSchema).max(60),
  layouts: z.partialRecord(z.enum(["lg", "md", "sm"]), z.record(key, valueBox)),
}).strict().refine((record) => new Set(record.widgets.map((widget) => widget.id)).size === record.widgets.length, "Mã tiện ích bị trùng.");

export function canBindWidget(type: Widget["type"], channel: Channel) {
  switch (type) {
    case "switch": case "button": return channel.type === "boolean" && channel.access !== "read";
    case "slider": return channel.type === "number" && channel.access !== "read";
    case "gauge": case "line-chart": return channel.type === "number" && channel.access !== "write";
    case "led": return channel.type === "boolean" && channel.access !== "write";
    case "value": case "terminal": return channel.access !== "write";
  }
}
