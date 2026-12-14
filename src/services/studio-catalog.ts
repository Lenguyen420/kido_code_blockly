import { boardIds, boardProfiles } from "@/core/boards/profiles";
import { extensionCatalog } from "@/core/extensions/manager";
import { templates } from "@/mocks/templates";
import type { BoardId, BoardProfile, JsonObject } from "@/types/studio";
import { studioApiEnabled, studioData } from "./studio-api";

export type ProjectTemplate = {
  id: string;
  name: string;
  category: string;
  description: string;
  workspace?: JsonObject;
}; 

export async function listBoards() {
  return studioApiEnabled ? studioData<BoardProfile[]>("/boards") : boardIds.map((id) => boardProfiles[id]);
}

export async function listTemplates(): Promise<readonly ProjectTemplate[]> {
  return studioApiEnabled ? studioData<ProjectTemplate[]>("/templates") : templates;
}

export async function listExtensions(board?: BoardId) {
  if (!studioApiEnabled) return extensionCatalog(board);
  const catalog = await studioData<ReturnType<typeof extensionCatalog>>(
    board ? "/extensions?boardId=" + encodeURIComponent(board) : "/extensions",
  );
  const supported = new Set(extensionCatalog(board).map(({ id }) => id));
  return catalog.filter(({ id }) => supported.has(id));
}
