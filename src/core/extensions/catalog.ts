import { roverLightBlocks, roverMovementBlocks, roverSensorBlocks, roverServoBlocks } from "./rover/blocks";

export const extensionIds = [
  "signals", "drive", "network", "math-tools", "logic-tools", "rover-flow",
  "rover-movement", "rover-servo", "rover-rgb", "rover-sensors",
] as const;

const blockTypes = (blocks: { type: string }[]) => blocks.map(({ type }) => type);
export type ExtensionId = (typeof extensionIds)[number];

export const extensionGroups = {
  signals: { label: "PWM và servo", category: "Tín hiệu và LED", target: "esp32", tags: "góc servo độ sáng pwm",
    description: "Tạo mã PWM và điều khiển góc servo cho ESP32.", blocks: ["kido_pwm", "kido_servo"], style: "signals" },
  drive: { label: "Động cơ", category: "Robot", target: "esp32", tags: "motor robotics",
    description: "Tạo mã điều khiển động cơ qua hai chân PWM.", blocks: ["kido_motor"], style: "drive" },
  network: { label: "Wi-Fi và IoT mẫu", category: "Kết nối", target: "esp32", tags: "wifi mạng telemetry",
    description: "Ghi nhật ký trạng thái và giá trị IoT mẫu.", blocks: ["kido_wifi", "kido_publish"], style: "network" },
  "math-tools": { label: "Toán mở rộng", category: "Lập trình", target: "esp32", tags: "math min max abs trị tuyệt đối nhỏ nhất lớn nhất",
    description: "Lấy trị tuyệt đối, giá trị nhỏ hơn và giá trị lớn hơn.", blocks: ["kido_abs", "kido_minmax"], style: "math" },
  "logic-tools": { label: "Logic mở rộng", category: "Lập trình", target: "esp32", tags: "boolean and or not điều kiện logic",
    description: "Kết hợp điều kiện với VÀ, HOẶC và phủ định.", blocks: ["kido_logic", "kido_not"], style: "logic" },
  "rover-movement": { label: "Di chuyển Rover", category: "Robot", target: "rover",
    tags: "di chuyển đi lùi rẽ trái phải backward turn động cơ motor",
    description: "Đi lùi, xoay trái và xoay phải theo tốc độ đã chọn.", blocks: blockTypes(roverMovementBlocks), style: "drive" },
  "rover-servo": { label: "Servo Rover", category: "Robot", target: "rover", tags: "servo góc S1 S2",
    description: "Đặt góc servo từ 0 đến 180° ở cổng S1 hoặc S2.", blocks: blockTypes(roverServoBlocks), style: "signals" },
  "rover-rgb": { label: "LED RGB Rover", category: "Tín hiệu và LED", target: "rover", tags: "rgb màu đèn neopixel",
    description: "Đặt màu #RRGGBB cho một đèn hoặc cả sáu đèn.", blocks: blockTypes(roverLightBlocks), style: "signals" },
  "rover-sensors": { label: "Cảm biến Rover", category: "Cảm biến", target: "rover",
    tags: "khoảng cách siêu âm dò đường dò line vạch đen distance ultrasonic",
    description: "Đọc khoảng cách và mắt dò vạch đen để dùng trong điều kiện hoặc ghi nhật ký.",
    blocks: [...blockTypes(roverSensorBlocks), "kido_if", "kido_compare", "kido_log"], style: "input" },
  "rover-flow": { label: "Lập trình Rover", category: "Robot", target: "rover", tags: "yolobit loop vòng lặp văn bản in serial",
    description: "Lặp một chuỗi thao tác và ghi văn bản vào nhật ký Rover.", blocks: ["kido_repeat", "kido_log"], style: "drive" },
} as const;

export function supportsExtension(id: ExtensionId, rover: boolean) {
  return extensionGroups[id]?.target === (rover ? "rover" : "esp32");
}
