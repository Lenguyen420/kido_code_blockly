import { extensionGroups, extensionIds, type ExtensionId } from "./catalog";
import { roverLibrary } from "./rover/library";
import type { ExtensionEntry } from "./contract";
import { toolboxCategory } from "@/core/blockly/toolbox-items";
import type { BoardId } from "@/types/studio";

const libraries = { [roverLibrary.manifest.id]: roverLibrary } as const;
export const managedBlockDefinitions = Object.values(libraries).flatMap((library) => library.blocks);
export function getExtension(id: keyof typeof libraries) { return libraries[id]; }
const entries = { ...extensionGroups, [roverLibrary.manifest.id]: roverLibrary.manifest } satisfies Record<string, ExtensionEntry>;
export type CatalogId = keyof typeof entries;
const catalogIds: CatalogId[] = [roverLibrary.manifest.id, ...extensionIds];

function compatible(entry: ExtensionEntry, board?: BoardId) {
  return board === undefined || entry.boardIds.includes(board);
}

export function extensionForBoard(board: BoardId) {
  return Object.values(libraries).find(({ manifest }) => compatible(manifest, board));
}

export function extensionCatalog(board?: BoardId) {
  return catalogIds.flatMap((id) => compatible(entries[id], board) ? [{ id, entry: entries[id] as ExtensionEntry }] : []);
}

function selectionIds(id: CatalogId): readonly ExtensionId[] {
  return id === roverLibrary.manifest.id ? libraries[id].featureIds : [id];
}

export function extensionInstalled(id: CatalogId, selection: readonly ExtensionId[]) {
  return selectionIds(id).every((group) => selection.includes(group));
}

export function setExtensionInstalled(selection: readonly ExtensionId[], id: CatalogId, installed: boolean, board?: BoardId) {
  if (!Object.hasOwn(entries, id) || !compatible(entries[id], board)) return [...selection];
  const groups = selectionIds(id);
  return installed ? [...new Set([...selection, ...groups])] : selection.filter((group) => !groups.includes(group));
}

export function extensionToolbox(selection: readonly ExtensionId[], board: BoardId) {
  const installed = new Set(selection);
  return extensionIds.flatMap((id) => {
    const entry = extensionGroups[id];
    return installed.has(id) && compatible(entry, board) ? [toolboxCategory(entry.label, entry.style, entry.toolbox)] : [];
  });
}
