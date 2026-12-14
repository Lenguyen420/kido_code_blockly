import { omitCredentialKeys } from "@/utils/credential-keys";
import { z } from "zod";
import { openStudioDatabase } from "@/db/studio-db";
import { yolobitRover } from "@/core/boards/yolobit";
import { parseLocalJson, projectSchema } from "@/core/projects/schema";
import type { BoardId, JsonObject, Project } from "@/types/studio";
import type { ProjectRepository, ProjectSummary } from "./contracts";
import {
  getStudioRecord, listStudioRecords, removeStudioRecord, saveStudioRecord,
  studioApiEnabled, studioData, StudioApiError, studioRecordPath,
} from "./studio-api";

export const projectRepository: ProjectRepository = {
  async list(maximum?: number) {
    if (studioApiEnabled) return listStudioRecords<ProjectSummary>("projects", maximum);
    const projects = await (await openStudioDatabase()).getAllFromIndex("projects", "by-updated-at");
    return projects.reverse().slice(0, maximum ?? projects.length);
  },
  async get(id) {
    if (studioApiEnabled) return getStudioRecord<Project>("projects", id);
    return (await openStudioDatabase()).get("projects", id);
  },
  async save(project) {
    const data = projectSchema.parse(project);
    if (studioApiEnabled) return saveStudioRecord("projects", data);
    await (await openStudioDatabase()).put("projects", data);
  },
  async remove(id) {
    if (studioApiEnabled) return removeStudioRecord("projects", id);
    await (await openStudioDatabase()).delete("projects", id);
  },
};

export const starterWorkspace: JsonObject = {
  blocks: { languageVersion: 0, blocks: [
    { type: "kido_start", id: "start", x: 28, y: 28 },
    { type: "kido_forever", id: "forever", x: 28, y: 135 },
  ] },
};

const roverWorkspace: JsonObject = {
  blocks: { languageVersion: 0, blocks: [{ type: "kido_start", id: "start", x: 28, y: 28 }] },
};

export async function createProject(name: string, boardId: BoardId, description = "",
  workspace = boardId === yolobitRover.id ? roverWorkspace : starterWorkspace) {
  const now = new Date().toISOString();
  const project: Project = {
    id: crypto.randomUUID(), name: name.trim(), description, boardId, language: "blocks",
    workspace, schemaVersion: 1, generatedCode: {}, editedCode: {}, components: [], createdAt: now, updatedAt: now,
  };
  await projectRepository.save(project);
  return project;
}

export async function updateProject(id: string, changes: Partial<Omit<Project, "id" | "createdAt">>) {
  if (studioApiEnabled) {
    const fields = { ...changes };
    delete fields.updatedAt;
    return studioData<Project>(studioRecordPath("projects", id), "PATCH", {
      ...fields,
      ...(Object.hasOwn(fields, "deviceId") ? { deviceId: fields.deviceId ?? null } : {}),
    });
  }
  const tx = (await openStudioDatabase()).transaction("projects", "readwrite");
  const current = await tx.store.get(id);
  if (!current) { await tx.done; throw new Error("Dự án không còn tồn tại."); }
  const next = projectSchema.parse({ ...current, ...changes, updatedAt: new Date().toISOString() });
  await tx.store.put(next);
  await tx.done;
  return next;
}

export async function cloneProject(project: Project) {
  const now = new Date().toISOString();
  const copy = { ...project, id: crypto.randomUUID(), name: project.name.slice(0, 89) + " (bản sao)", createdAt: now, updatedAt: now };
  await projectRepository.save(copy);
  return copy;
}

export const PROJECT_LIMIT = 1_000_000;
const projectFile = z.object({ format: z.literal("kido-project"), version: z.literal(1), project: projectSchema }).strict();

export function exportProject(project: Project) {
  const { id, name, description, boardId, language, workspace, schemaVersion, generatedCode, editedCode, components, createdAt, updatedAt } = project;
  return JSON.stringify({ format: "kido-project", version: 1, project: {
    id, name, description, boardId, language, workspace, schemaVersion, generatedCode, editedCode, components, createdAt, updatedAt,
  } }, omitCredentialKeys, 2);
}

export async function importProject(text: string) {
  const parsed = projectFile.safeParse(parseLocalJson(text, PROJECT_LIMIT));
  if (!parsed.success) throw new Error("Tệp dự án Kido Code không đúng định dạng.");
  const project = { ...parsed.data.project };
  delete project.deviceId;
  if (studioApiEnabled) {
    try {
      return await studioData<Project>("/projects", "POST", project);
    } catch (error) {
      if (!(error instanceof StudioApiError) || error.status !== 409) throw error;
      return studioData<Project>("/projects", "POST", { ...project, id: crypto.randomUUID() });
    }
  }
  const tx = (await openStudioDatabase()).transaction("projects", "readwrite");
  if (await tx.store.getKey(project.id)) project.id = crypto.randomUUID();
  await tx.store.add(project);
  await tx.done;
  return project;
}
