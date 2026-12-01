import { virtualBoardIds } from "@/core/boards/profiles";
import { esp32Package, legacyEsp32Ids, type ExtensionId } from "./catalog";
import { roverLibrary } from "./rover/library";
import type { ExtensionEntry } from "./contract";
import type { BoardId } from "@/types/studio";

const libraries = { [roverLibrary.manifest.id]: roverLibrary } as const;
export const managedBlockDefinitions = Object.values(libraries).flatMap((library) => library.blocks);
export function getExtension(id: keyof typeof libraries) { return libraries[id]; }
const packages = {
  [roverLibrary.manifest.id]: { entry: roverLibrary.manifest, toolbox: roverLibrary.toolbox, selectionIds: roverLibrary.featureIds },
  "esp32-devkit-v1": esp32Package("esp32-devkit-v1"),
  "esp32-s3": esp32Package("esp32-s3"),
} as const;
export type CatalogId = keyof typeof packages;
const catalogIds = Object.keys(packages) as CatalogId[];

function compatible(entry: ExtensionEntry, board?: BoardId) {
  return board === undefined || entry.boardIds.includes(board);
}

export function extensionForBoard(board: BoardId) {
  return Object.values(libraries).find(({ manifest }) => compatible(manifest, board));
}

export function extensionCatalog(board?: BoardId) {
  return catalogIds.flatMap((id) => {
    const { entry } = packages[id];
    if (!compatible(entry, board)) return [];
    const source = "upstream" in entry ? { ...entry.upstream, version: entry.version } : undefined;
    return [{ id, entry: entry as ExtensionEntry, source }];
  });
}

function isLegacyEsp32Id(id: ExtensionId) {
  return legacyEsp32Ids.some((legacy) => legacy === id);
}

export function extensionInstalled(id: CatalogId, selection: readonly ExtensionId[]) {
  return packages[id].selectionIds.some((group) => selection.includes(group)) || (id !== "rover" && selection.some(isLegacyEsp32Id));
}

export function setExtensionInstalled(selection: readonly ExtensionId[], id: CatalogId, installed: boolean, board?: BoardId) {
  if (!Object.hasOwn(packages, id) || !compatible(packages[id].entry, board)) return [...selection];
  const groups: readonly ExtensionId[] = packages[id].selectionIds;
  const current = id !== "rover" && selection.some(isLegacyEsp32Id)
    ? [...new Set([...selection.filter((group) => !isLegacyEsp32Id(group)), ...virtualBoardIds])]
    : selection;
  return installed ? [...new Set([...current, ...groups])] : current.filter((group) => !groups.includes(group));
}

export function extensionToolbox(selection: readonly ExtensionId[], board: BoardId) {
  return catalogIds.flatMap((id) => {
    const { entry, toolbox } = packages[id];
    return compatible(entry, board) && extensionInstalled(id, selection) ? [toolbox] : [];
  });
}
