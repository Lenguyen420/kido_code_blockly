"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectForm } from "@/components/projects/project-form";
import { createProject } from "@/services/project-repository";

export function QuickCreate() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return <>
    <Button className="mt-6 h-11 bg-white px-5 text-blue-900 hover:bg-blue-50 focus-visible:outline-white" onClick={() => setOpen(!open)} aria-expanded={open}><Plus /> Tạo dự án</Button>
    {open && <div className="mt-4 rounded-xl bg-card p-4 text-foreground">
      <ProjectForm onCancel={() => setOpen(false)} onSave={async (name, board, description) => {
        const project = await createProject(name, board, description);
        router.push("/editor/" + project.id);
      }}/>
    </div>}
  </>;
}
