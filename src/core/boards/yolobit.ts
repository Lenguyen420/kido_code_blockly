import type { BoardId, BoardProfile } from "@/types/studio";

export const yolobit = {
  id: "yolobit", label: "Yolo:Bit", virtual: false, pins: [], demoMapping: {},
  hardware: { transport: "Web Serial / Bluetooth", firmware: "MicroPython", baudRate: 115200,
    capabilities: ["USB", "Bluetooth", "Thư viện mở rộng"] },
} as const satisfies BoardProfile;

export function isYolobit(board: BoardId | undefined): board is "yolobit" | "yolobit-rover" {
  return board === "yolobit" || board === "yolobit-rover";
}

export const yolobitRover = {
  id: "yolobit-rover",
  label: "Yolo:Bit Rover",
  virtual: false,
  pins: [],
  demoMapping: {},
  hardware: {
    transport: "Web Serial",
    firmware: "MicroPython",
    baudRate: 115200,
    // Local WebP of the Rover photo from OhStem's Rover documentation.
    image: "/boards/yolobit-rover.webp",
    capabilities: ["USB", "Di chuyển và dừng", "Servo S1/S2", "LED RGB", "Cảm biến khoảng cách và dò đường"],
  },
} as const satisfies BoardProfile;
