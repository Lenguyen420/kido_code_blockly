import { toolboxBlock, toolboxCategory, toolboxSection } from "@/core/blockly/toolbox-items";
import { roverLightBlocks, roverMovementBlocks, roverRemoteBlocks, roverSensorBlocks, roverServoBlocks } from "./blocks";

function section(text: string, definitions: { type: string }[]) {
  return toolboxSection(text, definitions.map(({ type }) => toolboxBlock(type)));
}

export const roverToolbox = toolboxCategory("Rover", "drive", [
  ...section("Di chuyển", roverMovementBlocks),
  ...section("Servo", roverServoBlocks),
  ...section("Cảm biến", roverSensorBlocks),
  ...section("Đèn LED", roverLightBlocks),
  ...section("Điều khiển hồng ngoại", roverRemoteBlocks),
]);
