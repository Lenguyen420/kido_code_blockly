import type { JsonObject } from "@/types/studio";
import { jsonObject } from "@/core/projects/schema";
import led from "./samples/ichi-led-gpio25.json";
import dht20 from "./samples/ichi-dht20.json";

export const ichiSampleFiles = { "ichi-led-gpio25": led, "ichi-dht20": dht20 };
export type IchiSampleId = keyof typeof ichiSampleFiles;

export const ichiSampleTemplates = Object.entries(ichiSampleFiles).map(([id, { project }]) => ({
  id, name: project.name, description: project.description, category: "IoT", workspace: jsonObject.parse(project.workspace),
}));

export function ichiSampleId(workspace: JsonObject): IchiSampleId | undefined {
  const root = workspace.blocks;
  if (!root || typeof root !== "object" || Array.isArray(root) || !Array.isArray(root.blocks)) return;
  for (const block of root.blocks) {
    if (block && typeof block === "object" && !Array.isArray(block) && block.type === "kido_start" &&
        (block.data === "ichi-led-gpio25" || block.data === "ichi-dht20")) return block.data;
  }
}
