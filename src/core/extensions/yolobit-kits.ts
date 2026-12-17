import { homebitBlocks, homebitI2cBlock, homebitToolboxForBoard } from "./homebit-v3/blocks";
import { homebitDriverApis, homebitManifest } from "./homebit-v3/manifest";
import { emitHomebit, homebitReceiver } from "./homebit-v3/python";
import type { KitPythonContext } from "./contract";
import { ProgramError, type KitBlock } from "@/core/ir/program";

export const yolobitKits = [{
  entry: homebitManifest, blocks: homebitBlocks, toolbox: homebitToolboxForBoard, setupBlocks: [homebitI2cBlock],
  selectionIds: [homebitManifest.id], drivers: homebitDriverApis,
  emit: emitHomebit,
  receiver: (fields: KitBlock["fields"], context: KitPythonContext) => homebitReceiver(fields.PIN, context),
}] as const;

export type YolobitKitId = (typeof yolobitKits)[number]["entry"]["id"];
export const yolobitKitBlocks = new Map(yolobitKits.flatMap(({ blocks }) => blocks.map((block) => [block.type, block] as const)));

export const yolobitDriverApis: Readonly<Record<string, readonly string[]>> = Object.assign({}, ...yolobitKits.map(({ drivers }) => drivers));

export function kitForBlock(type: string) {
  const kit = yolobitKits.find(({ blocks }) => blocks.some((block) => block.type === type));
  if (!kit) throw new ProgramError("Chưa có thư viện cho khối " + type + ".");
  return kit;
}

export function checkYolobitDrivers(files: readonly string[]) {
  return files.flatMap((file) => {
    const moduleName = file.slice(0, -3);
    return [`import ${moduleName}`, ...yolobitDriverApis[file].map((api) => {
      const path = [moduleName, ...api.split(".")];
      const attribute = path.pop();
      return `assert hasattr(${path.join(".")}, ${JSON.stringify(attribute)}), ${JSON.stringify(file + " thiếu API " + api)}`;
    })];
  }).join("\n");
}
