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
    image: "https://docs.ohstem.vn/en/latest/_images/rover_1.1.png",
    capabilities: ["USB", "Di chuyển và dừng", "Servo S1/S2", "LED RGB", "Cảm biến khoảng cách và dò đường"],
  },
} as const satisfies BoardProfile;
