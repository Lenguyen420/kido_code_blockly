import type { Dashboard, Widget } from "@/types/studio";
import { smartHomeId } from "./devices";

const items: [Widget["type"], string, string][] = [
  ["gauge", "V1", "Nhiệt độ"], ["value", "V2", "Độ ẩm"], ["switch", "V3", "Đèn phòng"], ["slider", "V4", "Tốc độ quạt"],
  ["slider", "V5", "Góc servo"], ["line-chart", "V1", "Lịch sử nhiệt độ"],
];

export function demoDashboard(): Dashboard {
  return {
    id: "demo-smart-home", name: "Nhà thông minh", deviceId: smartHomeId, layouts: {},
    widgets: items.map(([type, channelId, title], index) => ({
      id: "demo-widget-" + index, type, channelId, deviceId: smartHomeId, config: { title },
      layout: { x: (index % 3) * 4, y: Math.floor(index / 3) * 3, w: 4, h: 3 },
    })),
  };
}
