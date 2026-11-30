import { yolobitRover } from "@/core/boards/yolobit";
import type { ExtensionManifest } from "../contract";

export const roverManifest = {
  id: "rover",
  label: "Thư viện Rover",
  version: "1.0.0",
  boardIds: [yolobitRover.id],
  category: "Robot",
  tags: "yolobit ohstem rover di chuyển servo rgb ultrasonic dò đường",
  description: "Thêm tất cả nhóm Rover vào hộp công cụ Blockly.",
  capabilities: {
    simulation: "Mô phỏng lệnh điều khiển qua nhật ký. Cảm biến cần thiết bị thật.",
    hardware: "MicroPython qua USB. Thiết bị phải có thư viện rover và vượt qua kiểm tra API.",
  },
  upstream: {
    repository: "https://github.com/AITT-VN/yolobit_extension_rover",
    revision: "87851fccc9fe8ee5e94b3214043d8abbcf78610b",
    licenseStatus: "Chưa thấy giấy phép rõ ràng cho mã Rover. Tích hợp nội bộ chỉ tham chiếu API.",
  },
} as const satisfies ExtensionManifest;

export const roverFeatures = {
  "rover-movement": { label: "Di chuyển Rover", category: "Robot",
    tags: "di chuyển đi lùi rẽ trái phải backward turn động cơ motor",
    description: "Đi lùi, xoay trái và xoay phải theo tốc độ đã chọn." },
  "rover-servo": { label: "Servo Rover", category: "Robot", tags: "servo góc S1 S2",
    description: "Đặt góc servo từ 0 đến 180° ở cổng S1 hoặc S2." },
  "rover-rgb": { label: "LED RGB Rover", category: "Tín hiệu và LED", tags: "rgb màu đèn neopixel",
    description: "Đặt màu #RRGGBB cho một đèn hoặc cả sáu đèn." },
  "rover-sensors": { label: "Cảm biến Rover", category: "Cảm biến",
    tags: "khoảng cách siêu âm dò đường dò line vạch đen distance ultrasonic",
    description: "Đọc khoảng cách và mắt dò vạch đen để dùng trong điều kiện hoặc ghi nhật ký." },
  "rover-flow": { label: "Lập trình Rover", category: "Robot", tags: "yolobit loop vòng lặp văn bản in serial",
    description: "Lặp một chuỗi thao tác và ghi văn bản vào nhật ký Rover." },
} as const;

export type RoverFeatureId = keyof typeof roverFeatures;
export const roverFeatureIds = Object.keys(roverFeatures) as RoverFeatureId[];
