import { missingRoverApis, roverImport, roverStop, verifyRover } from "./adapter";
import { roverBlockDefinitions } from "./blocks";
import { firstMotorTest, generateRoverProgram } from "./generator";
import { roverFeatureIds, roverManifest } from "./manifest";
import { roverToolbox } from "./toolbox";
import { createRoverSimulation } from "./runtime";
import type { BundledExtension } from "../contract";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { workspaceToProgram } from "@/core/blockly/translate";
import { ProgramError } from "@/core/ir/program";

const hardware = { verify: verifyRover, missingApis: missingRoverApis, firstMotorTest, importCode: roverImport, stopCode: roverStop };

export const roverLibrary = {
  manifest: roverManifest,
  blocks: roverBlockDefinitions,
  featureIds: roverFeatureIds,
  toolbox: roverToolbox,
  generator: generateRoverProgram,
  runtime: {
    prepareSimulation(workspace: Parameters<typeof generateRoverProgram>[0]) {
      if (!isSupportedWorkspace(workspace)) throw new ProgramError("Workspace Blockly không hợp lệ.");
      return workspaceToProgram(workspace, true);
    },
    simulation: createRoverSimulation,
    hardware,
  },
} satisfies BundledExtension<typeof roverManifest, ReturnType<typeof generateRoverProgram>, typeof hardware, typeof createRoverSimulation>;
