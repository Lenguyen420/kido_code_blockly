import type { toolboxCategory } from "@/core/blockly/toolbox-items";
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

export interface KitPythonContext {
  use(key: string, lines: string[], dependency?: string): void;
  reserve(resource: string, owner: string): void;
  start(line: string): void;
  cleanup(line: string): void;
}

export interface BundledExtension<Manifest extends ExtensionManifest, Plan, Hardware, Simulation> {
  manifest: Manifest;
  blocks: readonly { type: string }[];
  featureIds: readonly string[];
  toolbox: ReturnType<typeof toolboxCategory>;
  generator(workspace: JsonObject): Plan;
  runtime: { prepareSimulation(workspace: JsonObject): Program; simulation: Simulation; hardware: Hardware };
}
