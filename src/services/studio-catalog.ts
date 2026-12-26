import { selectableBoardIds, boardProfiles } from "@/core/boards/profiles";
import { isYolobit, yolobit } from "@/core/boards/yolobit";
import { extensionCatalog } from "@/core/extensions/manager";
import { ichiSampleFiles, ichiSampleTemplates } from "@/core/iot/sample-projects";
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

export async function listBoards(): Promise<BoardProfile[]> {
  if (!studioApiEnabled) return selectableBoardIds.map((id) => boardProfiles[id]);
  const boards = await studioData<BoardProfile[]>("/boards");
  return [...boards.filter(({ id }) => !isYolobit(id)), yolobit];
}

export async function listTemplates(): Promise<readonly ProjectTemplate[]> {
  const catalog = studioApiEnabled ? await studioData<ProjectTemplate[]>("/templates") : templates;
  return [...catalog.filter(({ id }) => !Object.hasOwn(ichiSampleFiles, id)), ...ichiSampleTemplates];
}

export async function listExtensions(board?: BoardId) {
  const local = extensionCatalog(board);
  if (!studioApiEnabled || isYolobit(board)) return local;
  const catalog = await studioData<ReturnType<typeof extensionCatalog>>(
    board ? "/extensions?boardId=" + encodeURIComponent(board) : "/extensions",
  );
  const supported = new Set(local.map(({ id }) => id));
  return [...catalog.filter(({ id, entry }) => supported.has(id) && !entry.boardIds.some(isYolobit)),
    ...local.filter(({ entry }) => entry.boardIds.some(isYolobit))];
}
