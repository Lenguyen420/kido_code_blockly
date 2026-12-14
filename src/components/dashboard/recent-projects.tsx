"use client";

import Link from "next/link";
import { ArrowRight, FolderOpen, Puzzle } from "lucide-react";
import { Feedback } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useLocalQuery } from "@/hooks/use-local-query";
import { projectRepository } from "@/services/project-repository";
import { boardProfiles } from "@/core/boards/profiles";
import { editorHref } from "@/core/navigation/routes";

const loadRecentProjects = () => projectRepository.list(5);

export function RecentProjects() {
  const { value: projects, error } = useLocalQuery(loadRecentProjects);

  return <section aria-labelledby="recent-title" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="recent-title" className="stem-section-title"><FolderOpen aria-hidden /> Dự án gần đây</h2>
      <Link href="/projects" className="stem-text-link">Tất cả dự án <ArrowRight className="size-4" aria-hidden /></Link>
    </div>
    <Feedback message={error} error />
    {!projects && !error && <LoadingState />}
    {projects && (projects.length === 0
      ? <p className="rounded-2xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">Các dự án em tạo sẽ xuất hiện ở đây.</p>
      : <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{projects.map((project) =>
        <li key={project.id} className="min-w-0"><Link className="group flex h-full flex-col gap-2 rounded-2xl border border-border bg-card p-4 hover:border-primary focus-visible:outline-2 focus-visible:outline-ring" href={editorHref(project.id, "home")}>
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Puzzle className="size-5" aria-hidden /></span>
          <span className="font-bold [overflow-wrap:anywhere] group-hover:text-primary">{project.name}</span>
          <span className="text-xs text-muted-foreground">{boardProfiles[project.boardId].label}</span>
        </Link></li>
      )}</ul>)}
  </section>;
}
