import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { exportBackup, parseBackup, restoreBackup } from "@/services/local-backup";
import { createProject, projectRepository } from "@/services/project-repository";
import { deviceRepository } from "@/services/device-repository";

describe("local backup", () => {
  it("validates then restores the snapshot, preferences and demo entities in one transaction", async () => {
    const project = await createProject("Dự án sao lưu", "esp32-devkit-v1");
    const preferences = { theme: "dark" as const, extensions: ["signals" as const], reduceMotion: true };
    const text = await exportBackup(preferences);
    const backup = parseBackup(text);
    expect(backup.preferences).toEqual(preferences);
    expect(() => parseBackup(JSON.stringify({ ...backup, projects: [project, project] }))).toThrow(/trùng/);
    await projectRepository.remove(project.id);
    await restoreBackup(backup);
    expect((await projectRepository.get(project.id))?.name).toBe(project.name);
    expect(await deviceRepository.list()).toHaveLength(4);
  });
});
