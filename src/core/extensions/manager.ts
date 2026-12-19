import { virtualBoardIds } from "@/core/boards/profiles";
import { isYolobit } from "@/core/boards/yolobit";
import { esp32Package, legacyEsp32Ids, type ExtensionId } from "./catalog";
import { roverLibrary } from "./rover/library";
import { yolobitKits, type YolobitKitId } from "./yolobit-kits";
import type { ExtensionEntry, ExtensionManifest } from "./contract";
import type { BoardId } from "@/types/studio";

const libraries = { [roverLibrary.manifest.id]: roverLibrary } as const;
export const managedBlockDefinitions = [...roverLibrary.blocks, ...yolobitKits.flatMap(({ blocks, setupBlocks }) => [...blocks, ...setupBlocks])];
export function getExtension(id: keyof typeof libraries) { return libraries[id]; }
const basePackages = {
  [roverLibrary.manifest.id]: { entry: roverLibrary.manifest, toolbox: roverLibrary.toolbox, selectionIds: roverLibrary.featureIds },
  "esp32-devkit-v1": esp32Package("esp32-devkit-v1"),
  "esp32-s3": esp32Package("esp32-s3"),
  "esp32-c3": esp32Package("esp32-c3"),
} as const;
export type CatalogId = keyof typeof basePackages | YolobitKitId;
type CatalogPackage = { entry: ExtensionEntry | ExtensionManifest; toolbox: typeof roverLibrary.toolbox | ((board: BoardId) => typeof roverLibrary.toolbox); selectionIds: readonly ExtensionId[] };
const packages = new Map<CatalogId, CatalogPackage>([
  ...Object.entries(basePackages).map(([id, entry]) => [id as keyof typeof basePackages, entry] as const),
  ...yolobitKits.map((kit) => [kit.entry.id, kit] as const),
]);

function compatible(entry: ExtensionEntry, board?: BoardId) {
  return board === undefined || entry.boardIds.includes(board);
}

export function extensionForBoard(board: BoardId) {
  return Object.values(libraries).find(({ manifest }) => compatible(manifest, board));
}

export function extensionCatalog(board?: BoardId) {
  return [...packages].flatMap(([id, { entry }]) => {
    if (!compatible(entry, board)) return [];
    const source = "upstream" in entry ? { ...entry.upstream, version: entry.version } : undefined;
    return [{ id, entry: entry as ExtensionEntry, source }];
  });
}

function isLegacyEsp32Id(id: ExtensionId) {
  return legacyEsp32Ids.some((legacy) => legacy === id);
}

export function extensionInstalled(id: CatalogId, selection: readonly ExtensionId[]) {
  return packages.get(id)?.selectionIds.some((group) => selection.includes(group)) === true || (virtualBoardIds.some((board) => board === id) && selection.some(isLegacyEsp32Id));
}

export function setExtensionInstalled(selection: readonly ExtensionId[], id: CatalogId, installed: boolean, board?: BoardId) {
  const item = packages.get(id);
  if (!item || !compatible(item.entry, board)) return [...selection];
  const groups = item.selectionIds;
  const current = virtualBoardIds.some((candidate) => candidate === id) && selection.some(isLegacyEsp32Id)
    ? [...new Set([...selection.filter((group) => !isLegacyEsp32Id(group)), ...virtualBoardIds])]
    : selection;
  return installed ? [...new Set([...current, ...groups])] : current.filter((group) => !groups.includes(group));
}

export function extensionToolbox(selection: readonly ExtensionId[], board: BoardId) {
  return [...packages].flatMap(([id, { entry, toolbox }]) => {
    return compatible(entry, board) && extensionInstalled(id, selection) ? [typeof toolbox === "function" ? toolbox(board) : toolbox] : [];
  });
}

export function workspaceExtensions(blockTypes: ReadonlySet<string>, board: BoardId): ExtensionId[] {
  if (isYolobit(board)) return [];
  return yolobitKits.flatMap(({ entry, blocks, setupBlocks, selectionIds }) =>
    compatible(entry, board) && [...blocks, ...setupBlocks].some(({ type }) => blockTypes.has(type)) ? selectionIds : []);
}
