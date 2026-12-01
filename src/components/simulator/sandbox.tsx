"use client";

import { useState } from "react";
import Link from "next/link";
import { editorHref } from "@/core/navigation/routes";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, labelClass, panelClass } from "@/components/ui/studio-ui";
import { useLocalQuery } from "@/hooks/use-local-query";
import { useSimulator } from "@/hooks/use-simulator";
import { projectRepository } from "@/services/project-repository";
import { templates } from "@/mocks/templates";
import { SimulationConsole, SimulationControls, SimulatorPanel } from "./simulator-panel";

const samples = templates.flatMap((template) => "workspace" in template ? [template] : []);

export function Sandbox() {
  const simulation = useSimulator();
  const projects = useLocalQuery(projectRepository.list);
  const [id, setId] = useState<string>(samples[0].id);
  const project = projects.value?.find((item) => item.id === id);
  const workspace = project?.workspace ?? samples.find((item) => item.id === id)?.workspace;
  return <div className="space-y-5">
    <PageTitle title="Mô phỏng" description="Chạy thử chương trình khối và điều chỉnh ánh sáng trên mạch ảo."/>
    <div className="flex flex-wrap items-end gap-3">
      <label className={labelClass}>Chương trình<select className={fieldClass} value={id} onChange={(event) => { setId(event.target.value); simulation.reset(); }}>
        <optgroup label="Mẫu mô phỏng">{samples.map((sample) => <option key={sample.id} value={sample.id}>{sample.name}</option>)}</optgroup>
        {projects.value?.length ? <optgroup label="Dự án cục bộ">{projects.value.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup> : null}
      </select></label>
      <SimulationControls simulator={simulation} onRun={() => { if (workspace) simulation.run(workspace); }} />
      {project && <Button asChild variant="outline"><Link href={editorHref(project.id, "simulator")}>Mở dự án</Link></Button>}
    </div>
    <Feedback message={projects.error} error/>
    <div className={panelClass + " grid p-0 md:grid-cols-[300px_minmax(0,1fr)]"}>
      <SimulatorPanel simulator={simulation} board={project?.boardId ?? "esp32-devkit-v1"}/>
      <SimulationConsole logs={simulation.logs}/>
    </div>
  </div>;
}
