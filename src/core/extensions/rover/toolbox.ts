import { sharedBlocks, toolboxBlock, toolboxCategory } from "@/core/blockly/toolbox-items";
import type { RoverFeatureId } from "./manifest";
import { roverBlocks, roverLightBlocks, roverMovementBlocks, roverSensorBlocks, roverServoBlocks } from "./blocks";

const blocks = (definitions: { type: string }[]) => definitions.map(({ type }) => toolboxBlock(type));

export const roverToolbox = {
  base: [
    toolboxCategory("Chương trình", "program", [toolboxBlock("kido_start")]),
    toolboxCategory("Rover", "drive", blocks(roverBlocks)),
  ],
  features: {
    "rover-movement": blocks(roverMovementBlocks),
    "rover-servo": blocks(roverServoBlocks),
    "rover-rgb": blocks(roverLightBlocks),
    "rover-sensors": [...blocks(roverSensorBlocks), sharedBlocks.condition, sharedBlocks.compare, sharedBlocks.log],
    "rover-flow": [sharedBlocks.repeat, sharedBlocks.log],
  } satisfies Record<RoverFeatureId, ReturnType<typeof toolboxBlock>[]>,
} as const;
