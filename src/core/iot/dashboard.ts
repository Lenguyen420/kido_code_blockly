import { z } from "zod";
import type { Channel, Dashboard, Widget, WidgetLayout } from "@/types/studio";

export const widgetLabels = {
  switch: "Công tắc", button: "Nút bấm", slider: "Thanh trượt", gauge: "Đồng hồ", value: "Giá trị",
  "line-chart": "Biểu đồ đường", led: "Đèn LED", terminal: "Nhật ký",
  "text-input": "Nhập văn bản",
} satisfies Record<Widget["type"], string>;

export const maxWidgetHeight = 12;
export const textInputLimit = 300;

export function textInputStatus(value: string) {
  const bytes = new TextEncoder().encode(value).length;
  const error = value.includes("\0") ? "Văn bản chứa ký tự không hợp lệ." :
    bytes > textInputLimit ? "Văn bản vượt quá 300 byte UTF-8." : "";
  return { bytes, error, valid: bytes > 0 && !error };
}

const valueBox = z.object({ x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(2400), w: z.number().int().min(1).max(12), h: z.number().int().min(2).max(maxWidgetHeight) }).strict();
const key = z.string().min(1).max(100).refine((value) => !["__proto__", "constructor", "prototype"].includes(value));
const widgetSchema = z.object({
  id: key, type: z.enum(["switch", "button", "slider", "gauge", "value", "line-chart", "led", "terminal", "text-input"]),
  deviceId: key, channelId: key, config: z.object({ title: z.string().trim().min(1).max(90) }).strict(), layout: valueBox,
}).strict();
export const dashboardSchema = z.object({
  id: key, name: z.string().trim().min(1).max(100), deviceId: key, widgets: z.array(widgetSchema).max(60),
  layouts: z.partialRecord(z.enum(["lg", "md", "sm"]), z.record(key, valueBox)),
}).strict().refine((record) => new Set(record.widgets.map((widget) => widget.id)).size === record.widgets.length, "Mã tiện ích bị trùng.");

export function saveWidgetPositions(dashboard: Dashboard, breakpoint: string, positions: Record<string, WidgetLayout>): Dashboard {
  const current = dashboard.layouts[breakpoint] ?? {};
  const layout = dashboard.widgets.flatMap(({ id }) => {
    if (Object.hasOwn(positions, id)) return [[id, positions[id]]];
    return Object.hasOwn(current, id) ? [[id, current[id]]] : [];
  });
  return { ...dashboard, layouts: { ...dashboard.layouts, [breakpoint]: Object.fromEntries(layout) } };
}

export function widgetChannelDefault(deviceId: string, channels: readonly Pick<Channel, "id">[], widget?: Widget) {
  return widget?.deviceId === deviceId && channels.some((channel) => channel.id === widget.channelId) ? widget.channelId : "";
}

export function canBindWidget(type: Widget["type"], channel: Pick<Channel, "type" | "access">) {
  switch (type) {
    case "switch": case "button": return channel.type === "boolean" && channel.access !== "read";
    case "slider": return channel.type === "number" && channel.access !== "read";
    case "text-input": return channel.type === "string" && channel.access !== "read";
    case "gauge": case "line-chart": return channel.type === "number" && channel.access !== "write";
    case "led": return channel.type === "boolean" && channel.access !== "write";
    case "value": case "terminal": return channel.access !== "write";
  }
}
