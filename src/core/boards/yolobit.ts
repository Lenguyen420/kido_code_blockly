import type { BoardProfile } from "@/types/studio";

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
