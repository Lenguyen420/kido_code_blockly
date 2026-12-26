import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { cloneProject, createProject, exportProject, importProject, projectRepository, updateProject } from "@/services/project-repository";

describe("local project repository", () => {
  it("creates, updates, duplicates and removes without modifying the original", async () => {
    const item = await createProject("Mạch LED", "esp32-devkit-v1");
    const edited = await updateProject(item.id, { name: "Mạch đã sửa" });
    const copy = await cloneProject(edited);
    expect(copy.id).not.toBe(item.id);
    expect(copy.workspace).toEqual(item.workspace);
    await projectRepository.remove(copy.id);
    expect((await projectRepository.get(item.id))?.name).toBe("Mạch đã sửa");
    expect(await projectRepository.get(copy.id)).toBeUndefined();
  });

  it("validates downloads and remaps conflicting project IDs", async () => {
    const item = await createProject("Dự án bàn học", "esp32-s3");
    const exported = exportProject({ ...item, deviceId: "private-binding", editedCode: { javascript: "untrusted source" } });
    const restored = await importProject(exported);
    expect(exported).not.toContain("private-binding");
    expect(restored.id).not.toBe(item.id);
    expect(restored.editedCode.javascript).toBe("untrusted source");
    await expect(importProject('{"format":"kido-project","version":1,"project":{}}')).rejects.toThrow();
    await expect(importProject("x".repeat(1_000_001))).rejects.toThrow();
    await expect(importProject("[".repeat(90) + "0" + "]".repeat(90))).rejects.toThrow();
  });

  it("assigns imports a fresh IoT project identity even when the original project is absent", async () => {
    const original = await createProject("IoT project", "esp32-s3");
    const file = exportProject({ ...original, deviceId: "private-binding" });
    await projectRepository.remove(original.id);
    const restored = await importProject(file);
    expect(restored.id).not.toBe(original.id);
    expect(restored.deviceId).toBeUndefined();
    expect(JSON.parse(file).project).not.toHaveProperty("deviceId");
    expect(restored.workspace).toEqual(original.workspace);
  });

  it("keeps legacy Rover backups and new Yolo:Bit projects distinct", async () => {
    const legacy = await createProject("Rover cũ", "yolobit-rover");
    const restored = await importProject(exportProject(legacy));
    const base = await createProject("Yolo:Bit", "yolobit");
    expect((await projectRepository.get(restored.id))?.boardId).toBe("yolobit-rover");
    expect((await projectRepository.get(base.id))?.boardId).toBe("yolobit");
  });
});
