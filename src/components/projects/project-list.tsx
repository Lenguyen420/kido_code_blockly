"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, FolderOpen, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { boardIds, boardProfiles } from "@/core/boards/profiles";
import { editorHref } from "@/core/navigation/routes";
import { useLocalQuery } from "@/hooks/use-local-query";
import { cloneProject, createProject, exportProject, importProject, PROJECT_LIMIT, projectRepository, updateProject } from "@/services/project-repository";
import { downloadText, safeName } from "@/utils/download";
import { ProjectForm } from "./project-form";
import type { ProjectSummary } from "@/services/contracts";

export function ProjectList() {
  const router = useRouter();
  const query = useLocalQuery(projectRepository.list);
  const fileInput = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [board, setBoard] = useState("");
  const [editing, setEditing] = useState<"new" | ProjectSummary | null>(null);
  const [result, setResult] = useState({ message: "", error: false });

  async function act(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      query.reload();
      setResult({ message, error: false });
    } catch (error) {
      setResult({ message: error instanceof Error ? error.message : "Không thể thực hiện thao tác.", error: true });
    }
  }

  async function loadProject(id: string) {
    const project = await projectRepository.get(id);
    if (!project) throw new Error("Dự án không còn tồn tại.");
    return project;
  }

  const search = term.trim().toLocaleLowerCase("vi");
  const projects = query.value?.filter((project) => (!board || project.boardId === board)
    && [project.name, project.description].some((value) => value.toLocaleLowerCase("vi").includes(search)));

  return <div className="space-y-5">
    <PageTitle title="Dự án" description="Mở, sắp xếp và sao lưu chương trình Blockly.">
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setEditing("new")}><Plus /> Tạo dự án</Button>
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}><Upload /> Nhập dự án</Button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void act(async () => {
            if (file.size > PROJECT_LIMIT) throw new Error("Tệp vượt quá 1 MB.");
            await importProject(await file.text());
          }, "Đã nhập dự án.");
        }}/>
      </div>
    </PageTitle>
    {editing && <section className={panelClass + " max-w-xl"}>
      <h2 className="mb-4 text-lg font-semibold">{editing === "new" ? "Dự án mới" : "Chỉnh sửa dự án"}</h2>
      <ProjectForm key={editing === "new" ? editing : editing.id} initial={editing === "new" ? undefined : editing}
        onCancel={() => setEditing(null)} onSave={async (name, boardId, description) => {
          if (editing === "new") {
            const project = await createProject(name, boardId, description);
            router.push(editorHref(project.id, "projects"));
          } else {
            await updateProject(editing.id, { name, boardId, description });
            setEditing(null);
            query.reload();
          }
        }}/>
    </section>}
    <div className="flex flex-wrap gap-3">
      <input className={fieldClass} aria-label="Tìm dự án" placeholder="Tìm dự án…" value={term} onChange={(event) => setTerm(event.target.value)} />
      <select className={fieldClass} aria-label="Lọc theo bo mạch" value={board} onChange={(event) => setBoard(event.target.value)}>
        <option value="">Tất cả bo mạch</option>{boardIds.map((id) => <option key={id} value={id}>{boardProfiles[id].label}</option>)}
      </select>
    </div>
    <Feedback {...result} /><Feedback message={query.error} error />
    {!query.value && !query.error && <LoadingState />}
    {projects?.length === 0 && <p className={panelClass}>Không có dự án phù hợp.</p>}
    <ul className="grid gap-3">
      {projects?.map((project) => <li className={panelClass + " flex flex-wrap items-center justify-between gap-4"} key={project.id}>
        <div className="min-w-0">
          <Link className="flex items-center gap-2 break-all font-semibold text-primary hover:underline" href={editorHref(project.id, "projects")}><FolderOpen size={17}/> {project.name}</Link>
          <p className="mt-1 text-sm text-muted-foreground">{boardProfiles[project.boardId].label}</p>
          {project.description && <p className="mt-1 break-words text-sm">{project.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditing(project)}>Sửa</Button>
          <Button variant="outline" onClick={() => void act(async () => cloneProject(await loadProject(project.id)), "Đã nhân bản dự án.")}>Nhân bản</Button>
          <Button variant="outline" onClick={() => void act(async () => {
            const fullProject = await loadProject(project.id);
            downloadText(safeName(fullProject.name) + ".json", exportProject(fullProject));
          }, "Đã xuất dự án.")}><Download /> Xuất</Button>
          <Button variant="ghost" className="text-red-700 dark:text-red-300" onClick={() => {
            if (window.confirm("Xóa dự án “" + project.name + "”?")) void act(() => projectRepository.remove(project.id), "Đã xóa dự án.");
          }}>Xóa</Button>
        </div>
      </li>)}
    </ul>
  </div>;
}
