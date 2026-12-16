import { boardProfiles, virtualBoardIds } from "@/core/boards/profiles";
import { booleanShadow, numberShadow, toolboxBlock, toolboxCategory, toolboxSection } from "@/core/blockly/toolbox-items";
import type { ExtensionEntry } from "./contract";
import { roverFeatureIds, type RoverFeatureId } from "./rover/manifest";
import { yolobitKits, type YolobitKitId } from "./yolobit-kits";


const esp32Blocks = [
  ...toolboxSection("PWM và servo", [toolboxBlock("kido_pwm", { VALUE: numberShadow(50) }), toolboxBlock("kido_servo", { VALUE: numberShadow(90) })]),
  ...toolboxSection("Động cơ", [toolboxBlock("kido_motor", { VALUE: numberShadow(30) })]),
  ...toolboxSection("Wi-Fi và IoT mẫu", [toolboxBlock("kido_wifi"), toolboxBlock("kido_publish", { VALUE: numberShadow(50) })]),
  ...toolboxSection("Toán mở rộng", [toolboxBlock("kido_abs", { A: numberShadow(-5) }), toolboxBlock("kido_minmax", { A: numberShadow(5), B: numberShadow(10) })]),
  ...toolboxSection("Logic mở rộng", [toolboxBlock("logic_operation", { A: booleanShadow(), B: booleanShadow(false) }), toolboxBlock("logic_negate", { BOOL: booleanShadow() })]),
];

const esp32ExtensionBoards = [...virtualBoardIds, "esp32-c3"] as const;
type Esp32BoardId = (typeof esp32ExtensionBoards)[number];

export function esp32Package(board: Esp32BoardId) {
  const { label } = boardProfiles[board];
  const entry: ExtensionEntry = {
    label: `Thư viện ${label}`,
    category: "Điện tử và IoT",
    tags: "pwm góc servo độ sáng động cơ motor wifi mạng telemetry trị tuyệt đối nhỏ nhất lớn nhất logic điều kiện phủ định",
    description: "Thêm các khối PWM, servo, động cơ, Wi-Fi và IoT mẫu, toán và logic mở rộng.",
    boardIds: [board],
    capabilities: {
      simulation: "Tính toán, logic và nhật ký Wi-Fi, IoT mẫu.",
      exportCode: "Mã ESP-IDF, Arduino hoặc MicroPython cho PWM, servo và động cơ.",
    },
  };
  return { entry, toolbox: toolboxCategory(label, "signals", esp32Blocks), selectionIds: [board] };
}

// Keep these persisted IDs so saved preferences and backups remain compatible.
export const legacyEsp32Ids = ["signals", "drive", "network", "math-tools", "logic-tools"] as const;
export type ExtensionId = Esp32BoardId | (typeof legacyEsp32Ids)[number] | RoverFeatureId | YolobitKitId;
export const extensionIds: ExtensionId[] = [...esp32ExtensionBoards, ...legacyEsp32Ids, ...roverFeatureIds, ...yolobitKits.map(({ entry }) => entry.id)];
