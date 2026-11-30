import type { toolboxBlock, toolboxCategory } from "@/core/blockly/toolbox-items";
import type { Program } from "@/core/ir/program";
import type { BoardId, JsonObject } from "@/types/studio";

export interface ExtensionEntry {
  label: string;
  category: string;
  tags: string;
  description: string;
  boardIds: readonly BoardId[];
  capabilities: { simulation?: string; hardware?: string; exportCode?: string };
}

export interface ExtensionManifest extends ExtensionEntry {
  id: string;
  version: string;
  upstream: { repository: string; revision: string; licenseStatus: string };
}

export interface BundledExtension<Manifest extends ExtensionManifest, Plan, Hardware, Simulation> {
  manifest: Manifest;
  blocks: readonly { type: string }[];
  featureIds: readonly string[];
  toolbox: {
    base: readonly ReturnType<typeof toolboxCategory>[];
    features: Record<string, readonly ReturnType<typeof toolboxBlock>[]>;
  };
  generator(workspace: JsonObject): Plan;
  runtime: { prepareSimulation(workspace: JsonObject): Program; simulation: Simulation; hardware: Hardware };
}
