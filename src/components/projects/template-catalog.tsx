"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, CloudSun, HousePlug, Lightbulb, MoonStar, Play, RotateCw, Sparkles } from "lucide-react";
import { Feedback, PageTitle, fieldClass } from "@/components/ui/studio-ui";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/layout/loading-state";
import { editorHref } from "@/core/navigation/routes";
import { useLocalQuery } from "@/hooks/use-local-query";
import { createProject } from "@/services/project-repository";
import { listTemplates, type ProjectTemplate } from "@/services/studio-catalog";

const templateArt = {
  led: { icon: Lightbulb, tone: "orange" },
  "auto-light": { icon: MoonStar, tone: "blue" },
  weather: { icon: CloudSun, tone: "sky" },
  "ichi-led-gpio25": { icon: Lightbulb, tone: "orange" },
  "ichi-dht20": { icon: CloudSun, tone: "sky" },
  servo: { icon: RotateCw, tone: "coral" },
  obstacle: { icon: Bot, tone: "mint" },
  home: { icon: HousePlug, tone: "navy" },
} as const;

function TemplateCards({ templates, category = "", starterOnly = false }: {
  templates: readonly ProjectTemplate[]; category?: string; starterOnly?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const shown = templates.filter((template) => (!category || template.category === category) && (!starterOnly || template.workspace !== undefined));
  const Title = starterOnly ? "h3" : "h2";
  return <>
    <Feedback message={error} error />
    <div className={`grid gap-4 sm:grid-cols-2 ${starterOnly ? "" : "xl:grid-cols-3"}`}>
      {shown.map((template) => {
        const { icon: Icon, tone } = templateArt[template.id as keyof typeof templateArt] ?? templateArt.led;
        const { workspace } = template;
        return <article key={template.id} className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-card">
          <div className="stem-template-art" data-tone={tone} aria-hidden>
            <span className="stem-template-orbit" />
            <Sparkles className="stem-template-sparkles" />
            <span className="stem-tile-icon"><Icon /></span>
          </div>
          <div className="flex grow flex-col items-start gap-2 p-5">
            <Title className="text-lg font-black">{template.name}</Title>
            <p className="grow text-sm leading-relaxed text-muted-foreground">{template.description}</p>
            {workspace ? <Button disabled={busy} className="mt-2 rounded-xl" onClick={async () => {
              setBusy(true); setError("");
              try {
                const project = await createProject(template.name, "esp32-devkit-v1", template.description, workspace);
                router.push(editorHref(project.id, starterOnly ? "home" : "templates"));
              } catch { setError("Không thể tạo dự án từ mẫu."); } finally { setBusy(false); }
            }}><Play aria-hidden /> Dùng mẫu</Button> : <p className="mt-2 text-xs font-semibold text-muted-foreground">Đang chuẩn bị</p>}
          </div>
        </article>;
      })}
    </div>
  </>;
}

export function TemplateGallery({ starterOnly = false }: { starterOnly?: boolean }) {
  const templates = useLocalQuery(listTemplates);
  if (templates.error) return <Feedback message={templates.error} error />;
  if (!templates.value) return <LoadingState />;
  return <TemplateCards templates={templates.value} starterOnly={starterOnly} />;
}

export function TemplateCatalog() {
  const [category, setCategory] = useState("");
  const templates = useLocalQuery(listTemplates);
  return <div className="space-y-5">
    <PageTitle title="Mẫu dự án" description="Chọn một bài thực hành để mở và thử trong trình lập trình.">
      <select className={fieldClass} aria-label="Lọc nhóm mẫu" value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Tất cả nhóm</option>{Array.from(new Set(templates.value?.map((template) => template.category))).map((item) => <option key={item}>{item}</option>)}
      </select>
    </PageTitle>
    <Feedback message={templates.error} error />
    {!templates.value && !templates.error && <LoadingState />}
    {templates.value && <TemplateCards templates={templates.value} category={category} />}
  </div>;
}
