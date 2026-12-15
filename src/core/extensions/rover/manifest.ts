import { yolobit, yolobitRover } from "@/core/boards/yolobit";
import type { ExtensionManifest } from "../contract";

export const roverManifest = {
  id: "rover",
  label: "Thư viện Rover",
  version: "1.2.0",
  boardIds: [yolobit.id, yolobitRover.id],
  category: "Robot",
  tags: "di chuyển servo rgb ultrasonic dò đường hồng ngoại điều khiển từ xa",
  description: "Thêm một nhóm Rover với đủ khối di chuyển, servo, cảm biến, LED và điều khiển hồng ngoại.",
  capabilities: {
    simulation: "Mô phỏng lệnh điều khiển qua nhật ký. Cảm biến và mắt nhận hồng ngoại cần thiết bị thật.",
    hardware: "MicroPython qua USB. Thiết bị phải có thư viện rover và vượt qua kiểm tra API.",
  },
  upstream: {
    repository: "https://github.com/AITT-VN/yolobit_extension_rover",
    revision: "87851fccc9fe8ee5e94b3214043d8abbcf78610b",
    licenseStatus: "Chưa thấy giấy phép rõ ràng cho mã Rover. Tích hợp nội bộ chỉ tham chiếu API.",
  },
} as const satisfies ExtensionManifest;

// Keep accepting preferences saved by versions that installed Rover in separate groups.
export const roverFeatureIds = ["rover-movement", "rover-servo", "rover-rgb", "rover-sensors", "rover-flow"] as const;
export type RoverFeatureId = (typeof roverFeatureIds)[number];
