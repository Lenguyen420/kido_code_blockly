import type { BoardProfile } from "@/types/studio";

import { yolobit, yolobitRover } from "./yolobit";

export const virtualBoardIds = ["esp32-devkit-v1", "esp32-s3"] as const;
export const selectableBoardIds = [...virtualBoardIds, "esp32-c3", yolobit.id] as const;
export const boardIds = [...selectableBoardIds, yolobitRover.id] as const;
export const boardProfiles: Record<(typeof boardIds)[number], BoardProfile> = {
  [yolobitRover.id]: yolobitRover,
  [yolobit.id]: yolobit,
  "esp32-devkit-v1": {
    id: "esp32-devkit-v1", label: "ESP32 DevKit V1", virtual: true,
    pins: [{ id: "GPIO2", capabilities: ["Đầu ra số"] }, { id: "GPIO34", capabilities: ["Đầu vào mẫu"] }],
    demoMapping: { GPIO2: "LED ngoài ảo", GPIO34: "Cảm biến ánh sáng ảo" },
  },
  "esp32-s3": {
    id: "esp32-s3", label: "ESP32-S3", virtual: true,
    pins: [{ id: "GPIO2", capabilities: ["Đầu ra số"] }, { id: "GPIO4", capabilities: ["Đầu vào mẫu"] }],
    demoMapping: { GPIO2: "LED ngoài ảo", GPIO4: "Cảm biến ánh sáng ảo" },
  },
  "esp32-c3": {
    id: "esp32-c3", label: "ESP32-C3", virtual: true,
    pins: [{ id: "GPIO2", capabilities: ["Đầu ra số mô phỏng"] }, { id: "GPIO4", capabilities: ["Đầu vào mẫu"] }],
    demoMapping: { GPIO2: "LED ngoài ảo", GPIO4: "Cảm biến ánh sáng ảo" },
  },
};
