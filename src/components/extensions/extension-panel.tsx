"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bot, Calculator, Check, GitBranch, Lightbulb, Plus, Radar, Radio, Search, SlidersHorizontal, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fieldClass, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { extensionGroups, extensionIds, supportsExtension, type ExtensionId } from "@/core/extensions/catalog";
import { useStudioPreferences } from "@/stores/studio-preferences";

const icons = {
  signals: SlidersHorizontal, drive: Bot, network: Radio,
  "math-tools": Calculator, "logic-tools": GitBranch, "rover-flow": Workflow,
  "rover-movement": Bot, "rover-servo": SlidersHorizontal, "rover-rgb": Lightbulb, "rover-sensors": Radar,
} satisfies Record<ExtensionId, typeof Bot>;

function searchable(text: string) {
  return text.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

export function ExtensionCatalog({ rover, focusSearch = false }: { rover?: boolean; focusSearch?: boolean }) {
  const enabled = useStudioPreferences((state) => state.extensions);
  const toggle = useStudioPreferences((state) => state.toggleExtension);
  const searchId = useId();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusSearch) search.current?.focus(); }, [focusSearch]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tất cả");
  const [announcement, setAnnouncement] = useState("");
  const available = extensionIds.filter((id) => rover === undefined || supportsExtension(id, rover));
  const categories = ["Tất cả", ...new Set(available.map((id) => extensionGroups[id].category))];
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);

  const shown = available.filter((id) => {
    const extension = extensionGroups[id];
    const text = searchable([extension.label, extension.category, extension.tags, extension.description].join(" "));
    return (category === "Tất cả" || extension.category === category) && terms.every((term) => text.includes(term));
  });

  function changeExtension(id: ExtensionId) {
    const active = enabled.includes(id);
    toggle(id);
    setAnnouncement((active ? "Đã bỏ " : "Đã thêm ") + extensionGroups[id].label +
      (active ? " khỏi hộp công cụ." : " vào hộp công cụ."));
  }

  return <div className="space-y-4">
    <label htmlFor={searchId} className="relative block">
      <span className="sr-only">Tìm tiện ích mở rộng</span>
      <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden />
      <input ref={search} id={searchId} type="search" className={fieldClass + " w-full pl-9"}
        placeholder="Tìm theo tên, chức năng hoặc từ khóa" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
    {categories.length > 2 && <div role="group" aria-label="Lọc theo nhóm" className="flex flex-wrap gap-2">
      {categories.map((item) => <Button key={item} variant={category === item ? "default" : "outline"}
        aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</Button>)}
    </div>}
    <span className="sr-only" role="status">{announcement}</span>
    {shown.length ? <div className="grid gap-3 sm:grid-cols-2">{shown.map((id) => {
      const extension = extensionGroups[id];
      const active = enabled.includes(id);
      const Icon = icons[id];
      const Title = rover === undefined ? "h2" : "h3";
      return <article key={id} className={panelClass + " flex min-w-0 flex-col items-start gap-3"}>
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="size-5" aria-hidden /></span>
          <div><Title className="font-semibold">{extension.label}</Title>
            <p className="text-xs text-muted-foreground">{extension.target === "rover" ? "Yolo:Bit Rover" : "ESP32"} · {extension.category}</p>
          </div>
        </div>
        <p className="flex-1 text-sm text-muted-foreground">{extension.description}</p>
        <Button variant={active ? "outline" : "default"} aria-label={(active ? "Bỏ " : "Thêm ") + extension.label}
          onClick={() => changeExtension(id)}>
          {active ? <><Check /> Đã thêm · Bỏ</> : <><Plus /> Thêm khối</>}
        </Button>
      </article>;
    })}</div> : <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">Không tìm thấy tiện ích phù hợp.</p>}
  </div>;
}

export function ExtensionPanel() {
  return <div className="space-y-5">
    <PageTitle title="Tiện ích mở rộng" description="Tìm và thêm nhóm khối vào hộp công cụ Blockly." />
    <ExtensionCatalog />
  </div>;
}
