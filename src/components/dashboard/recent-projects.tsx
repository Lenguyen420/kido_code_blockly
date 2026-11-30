"use client";

import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useLocalQuery } from "@/hooks/use-local-query";
import { projectRepository } from "@/services/project-repository";
import { boardProfiles } from "@/core/boards/profiles";
import { templates } from "@/mocks/templates";

export function RecentProjects() {
  const { value: projects, error } = useLocalQuery(projectRepository.list);

  return <section aria-labelledby="recent-title" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="recent-title" className="text-xl font-bold tracking-tight">Dự án gần đây</h2>
      <Button variant="outline" asChild><Link href="/projects">Tất cả dự án</Link></Button>
    </div>
    <Feedback message={error} error />
    {!projects && !error && <LoadingState />}
    {projects && <div className={panelClass}>
      <p className="mb-3 text-sm text-muted-foreground">{projects.length} dự án · {Object.values(boardProfiles).filter((board) => board.virtual).length} bo mạch ảo · {templates.filter((template) => "workspace" in template).length} mẫu chạy được</p>
      {projects.length === 0 ? <p>Chưa có dự án gần đây.</p> : <ul className="space-y-2">{projects.slice(0, 5).map((project) =>
        <li key={project.id}><Link className="flex items-center gap-2 rounded-lg bg-muted p-3 font-semibold text-primary hover:underline" href={"/editor/" + project.id}><FolderOpen size={17}/> {project.name}</Link></li>
      )}</ul>}
    </div>}
  </section>;
}
