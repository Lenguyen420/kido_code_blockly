"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, CloudSun, HousePlug, Lightbulb, MoonStar, Play, RotateCw, Sparkles } from "lucide-react";
import { Feedback, PageTitle, fieldClass } from "@/components/ui/studio-ui";
import { Button } from "@/components/ui/button";
import { editorHref } from "@/core/navigation/routes";
import { templates } from "@/mocks/templates";
import { createProject } from "@/services/project-repository";

const templateArt = {
  led: { icon: Lightbulb, tone: "amber" },
  "auto-light": { icon: MoonStar, tone: "violet" },
  weather: { icon: CloudSun, tone: "sky" },
  servo: { icon: RotateCw, tone: "rose" },
  obstacle: { icon: Bot, tone: "mint" },
  home: { icon: HousePlug, tone: "lilac" },
} as const;

export function TemplateGallery({ category = "", starterOnly = false }: { category?: string; starterOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const shown = templates.filter((template) => (!category || template.category === category) && (!starterOnly || "workspace" in template));
  const Title = starterOnly ? "h3" : "h2";
  return <>
    <Feedback message={error} error />
    <div className={`grid gap-4 sm:grid-cols-2 ${starterOnly ? "" : "xl:grid-cols-3"}`}>
      {shown.map((template) => {
        const { icon: Icon, tone } = templateArt[template.id];
        return <article key={template.id} className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-card">
          <div className="stem-template-art" data-tone={tone} aria-hidden>
            <span className="stem-template-orbit" />
            <Sparkles className="stem-template-sparkles" />
            <span className="stem-tile-icon"><Icon /></span>
          </div>
          <div className="flex grow flex-col items-start gap-2 p-5">
            <Title className="text-lg font-black">{template.name}</Title>
            <p className="grow text-sm leading-relaxed text-muted-foreground">{template.description}</p>
            {"workspace" in template ? <Button disabled={busy} className="mt-2 rounded-xl" onClick={async () => {
              setBusy(true); setError("");
              try {
                const project = await createProject(template.name, "esp32-devkit-v1", template.description, template.workspace);
                router.push(editorHref(project.id, starterOnly ? "home" : "templates"));
              } catch { setError("Không thể tạo dự án từ mẫu."); } finally { setBusy(false); }
            }}><Play aria-hidden /> Dùng mẫu</Button> : <p className="mt-2 text-xs font-semibold text-muted-foreground">Đang chuẩn bị</p>}
          </div>
        </article>;
      })}
    </div>
  </>;
}

export function TemplateCatalog() {
  const [category, setCategory] = useState("");
  return <div className="space-y-5">
    <PageTitle title="Mẫu dự án" description="Chọn một bài thực hành để mở và thử trong trình lập trình.">
      <select className={fieldClass} aria-label="Lọc nhóm mẫu" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Tất cả nhóm</option>{Array.from(new Set(templates.map((template) => template.category))).map((item) => <option key={item}>{item}</option>)}
      </select>
    </PageTitle>
    <TemplateGallery category={category} />
  </div>;
}
