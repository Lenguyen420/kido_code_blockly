"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectForm } from "@/components/projects/project-form";
import { editorHref } from "@/core/navigation/routes";
import { createProject } from "@/services/project-repository";

export function QuickCreate() {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  return <>
    <button type="button" className="stem-hero-primary" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Plus className="size-5" aria-hidden /> Tạo dự án</button>
    <dialog ref={dialog} aria-labelledby="quick-create-title" className="fixed inset-0 m-auto w-[min(32rem,calc(100%-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl border border-border bg-card p-5 text-foreground backdrop:bg-slate-950/60 sm:p-7">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="quick-create-title" className="text-2xl font-black">Dự án mới</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Đóng tạo dự án" onClick={() => dialog.current?.close()}><X /></Button>
      </div>
      <ProjectForm onCancel={() => dialog.current?.close()} onSave={async (name, board, description) => {
        const project = await createProject(name, board, description);
        dialog.current?.close();
        router.push(editorHref(project.id, "home"));
      }}/>
    </dialog>
  </>;
}
