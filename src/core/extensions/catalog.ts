import { virtualBoardIds } from "@/core/boards/profiles";
import { booleanShadow, numberShadow, toolboxBlock } from "@/core/blockly/toolbox-items";
import type { BlockGroup } from "@/core/blockly/theme";
import type { ExtensionEntry } from "./contract";
import { roverFeatures, roverManifest, type RoverFeatureId } from "./rover/manifest";
import { roverToolbox } from "./rover/toolbox";


interface ToolboxGroup extends ExtensionEntry {
  style: BlockGroup;
  toolbox: ReturnType<typeof toolboxBlock>[];
}

const exportCode = "Xuất mã Arduino hoặc MicroPython.";
const existingGroups = {
  signals: { label: "PWM và servo", category: "Tín hiệu và LED", tags: "góc servo độ sáng pwm",
    description: "Tạo mã PWM và điều khiển góc servo cho ESP32.",
    toolbox: [toolboxBlock("kido_pwm", { VALUE: numberShadow(50) }), toolboxBlock("kido_servo", { VALUE: numberShadow(90) })],
    style: "signals", boardIds: virtualBoardIds, capabilities: { exportCode } },
  drive: { label: "Động cơ", category: "Robot", tags: "motor robotics",
    description: "Tạo mã điều khiển động cơ qua hai chân PWM.", toolbox: [toolboxBlock("kido_motor", { VALUE: numberShadow(30) })],
    style: "drive", boardIds: virtualBoardIds, capabilities: { exportCode } },
  network: { label: "Wi-Fi và IoT mẫu", category: "Kết nối", tags: "wifi mạng telemetry",
    description: "Ghi nhật ký trạng thái và giá trị IoT mẫu.",
    toolbox: [toolboxBlock("kido_wifi"), toolboxBlock("kido_publish", { VALUE: numberShadow(50) })],
    style: "network", boardIds: virtualBoardIds, capabilities: { simulation: "Nhật ký IoT mẫu." } },
  "math-tools": { label: "Toán mở rộng", category: "Lập trình", tags: "math min max abs trị tuyệt đối nhỏ nhất lớn nhất",
    description: "Lấy trị tuyệt đối, giá trị nhỏ hơn và giá trị lớn hơn.",
    toolbox: [toolboxBlock("kido_abs", { A: numberShadow(-5) }), toolboxBlock("kido_minmax", { A: numberShadow(5), B: numberShadow(10) })],
    style: "math", boardIds: virtualBoardIds, capabilities: { simulation: "Tính toán trong trình mô phỏng.", exportCode } },
  "logic-tools": { label: "Logic mở rộng", category: "Lập trình", tags: "boolean and or not điều kiện logic",
    description: "Kết hợp điều kiện với VÀ, HOẶC và phủ định.",
    toolbox: [toolboxBlock("logic_operation", { A: booleanShadow(), B: booleanShadow(false) }), toolboxBlock("logic_negate", { BOOL: booleanShadow() })],
    style: "logic", boardIds: virtualBoardIds, capabilities: { simulation: "Tính điều kiện trong trình mô phỏng.", exportCode } },
} satisfies Record<string, ToolboxGroup>;

const styles: Record<RoverFeatureId, BlockGroup> = {
  "rover-movement": "drive", "rover-servo": "signals", "rover-rgb": "signals", "rover-sensors": "input", "rover-flow": "drive",
};

function roverGroup(id: RoverFeatureId): ToolboxGroup {
  return {
    ...roverFeatures[id], style: styles[id], toolbox: roverToolbox.features[id], boardIds: roverManifest.boardIds,
    capabilities: id === "rover-sensors" ? { hardware: roverManifest.capabilities.hardware } : roverManifest.capabilities,
  };
}

export const extensionGroups = {
  ...existingGroups,
  "rover-movement": roverGroup("rover-movement"),
  "rover-servo": roverGroup("rover-servo"),
  "rover-rgb": roverGroup("rover-rgb"),
  "rover-sensors": roverGroup("rover-sensors"),
  "rover-flow": roverGroup("rover-flow"),
};

export type ExtensionId = keyof typeof extensionGroups;
// Keep these persisted IDs so saved preferences and backups remain compatible.
export const extensionIds = Object.keys(extensionGroups) as ExtensionId[];
