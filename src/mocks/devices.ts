import type { Device } from "@/types/studio";

export const robotId = "esp32-001";
export const smartHomeId = "esp32-002";
export const robotDirections = ["stop", "forward", "left", "right", "backward"] as const;
export type RobotDirection = (typeof robotDirections)[number];

export function demoDevices(timestamp: string): Device[] {
  return [
    { id: robotId, name: "Robot Car", boardId: "esp32-devkit-v1", status: "online", lastSeen: timestamp, firmwareVersion: "demo-1.0", channels: [
      { id: "direction", name: "Hướng di chuyển", type: "string", access: "read-write", value: "stop" },
      { id: "speed", name: "Tốc độ", type: "number", access: "read-write", value: 50, min: 0, max: 100, unit: "%" },
      { id: "battery", name: "Pin", type: "number", access: "read", value: 82, min: 0, max: 100, unit: "%" },
      { id: "distance", name: "Khoảng cách", type: "number", access: "read", value: 34, min: 0, max: 300, unit: "cm" },
    ] },
    { id: smartHomeId, name: "Smart Home", boardId: "esp32-devkit-v1", status: "online", lastSeen: timestamp, firmwareVersion: "demo-1.0", channels: [
      { id: "V1", name: "Nhiệt độ", type: "number", access: "read", value: 28.5, min: 0, max: 60, unit: "°C" },
      { id: "V2", name: "Độ ẩm", type: "number", access: "read", value: 65, min: 0, max: 100, unit: "%" },
      { id: "V3", name: "Đèn LED", type: "boolean", access: "read-write", value: false },
      { id: "V4", name: "Tốc độ quạt", type: "number", access: "read-write", value: 60, min: 0, max: 100, unit: "%" },
      { id: "V5", name: "Góc servo", type: "number", access: "read-write", value: 90, min: 0, max: 180, unit: "°" },
    ] },
    { id: "esp32-003", name: "Weather Station", boardId: "esp32-s3", status: "online", lastSeen: timestamp, firmwareVersion: "demo-1.0", channels: [
      { id: "V1", name: "Nhiệt độ", type: "number", access: "read", value: 26, min: 0, max: 60, unit: "°C" },
      { id: "V2", name: "Độ ẩm", type: "number", access: "read", value: 72, min: 0, max: 100, unit: "%" },
    ] },
    { id: "esp32-004", name: "Smart Garden", boardId: "esp32-devkit-v1", status: "offline", lastSeen: null, firmwareVersion: "demo-1.0", channels: [
      { id: "V1", name: "Độ ẩm đất", type: "number", access: "read", value: 42, min: 0, max: 100, unit: "%" },
    ] },
  ];
}
