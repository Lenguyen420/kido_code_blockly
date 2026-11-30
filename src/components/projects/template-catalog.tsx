"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PanelsTopLeft } from "lucide-react";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { Button } from "@/components/ui/button";
import { templates } from "@/mocks/templates";
import { createProject } from "@/services/project-repository";

export function TemplateCatalog() {
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  return <div className="space-y-5">
    <PageTitle title="Mẫu dự án" description="Tạo bản sao của mẫu có thể chạy và chỉnh sửa trong trình lập trình.">
      <select className={fieldClass} aria-label="Lọc nhóm mẫu" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Tất cả nhóm</option>{Array.from(new Set(templates.map((template) => template.category))).map((item) => <option key={item}>{item}</option>)}
      </select>
    </PageTitle>
    <Feedback message={error} error />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{templates.filter((template) => !category || template.category === category).map((template) =>
      <article className={panelClass + " flex flex-col gap-3"} key={template.id}>
        <PanelsTopLeft className="text-primary" aria-hidden />
        <p className="text-sm font-semibold text-muted-foreground">{template.category} · {"workspace" in template ? "Chạy được" : "Đang chuẩn bị"}</p>
        <h2 className="text-lg font-bold">{template.name}</h2>
        <p className="grow text-sm text-muted-foreground">{template.description}</p>
        {"workspace" in template && <Button disabled={busy} className="self-start" onClick={async () => {
          setBusy(true); setError("");
          try {
            const project = await createProject(template.name, "esp32-devkit-v1", template.description, template.workspace);
            router.push("/editor/" + project.id);
          } catch { setError("Không thể tạo dự án từ mẫu."); } finally { setBusy(false); }
        }}>Dùng mẫu</Button>}
      </article>)}</div>
  </div>;
}
