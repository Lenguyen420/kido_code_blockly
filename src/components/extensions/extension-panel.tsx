"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Bot, Check, CircuitBoard, House, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { selectableBoardIds, boardProfiles } from "@/core/boards/profiles";
import type { ExtensionId } from "@/core/extensions/catalog";
import { extensionInstalled, type CatalogId } from "@/core/extensions/manager";
import { useLocalQuery } from "@/hooks/use-local-query";
import { listExtensions } from "@/services/studio-catalog";
import type { BoardId } from "@/types/studio";
import { useStudioPreferences } from "@/stores/studio-preferences";

const icons = {
  rover: Bot, "homebit-v3": House, "esp32-devkit-v1": CircuitBoard, "esp32-s3": CircuitBoard, "esp32-c3": CircuitBoard,
} satisfies Record<CatalogId, typeof Bot>;

function searchable(text: string) {
  return text.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

export function ExtensionCatalog({ board: contextualBoard, focusSearch = false, projectExtensions = [] }: {
  board?: BoardId; focusSearch?: boolean; projectExtensions?: readonly ExtensionId[];
}) {
  const enabled = useStudioPreferences((state) => state.extensions);
  const setExtension = useStudioPreferences((state) => state.setExtension);
  const searchId = useId();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focusSearch) search.current?.focus(); }, [focusSearch]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Tất cả");
  const [announcement, setAnnouncement] = useState("");
  const [boardFilter, setBoardFilter] = useState<BoardId | "">("");
  const board = contextualBoard ?? (boardFilter || undefined);
  const load = useCallback(() => listExtensions(board), [board]);
  const catalog = useLocalQuery(load);
  const available = catalog.value?.filter(({ entry }) => !board || entry.boardIds.includes(board)) ?? [];
  const categories = ["Tất cả", ...new Set(available.map(({ entry }) => entry.category))];
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);

  const shown = available.filter(({ entry: extension }) => {
    const text = searchable([extension.label, extension.tags, extension.description].join(" "));
    return (category === "Tất cả" || extension.category === category) && terms.every((term) => text.includes(term));
  });

  function changeExtension(id: CatalogId, label: string, active: boolean) {
    setExtension(id, !active, board);
    setAnnouncement((active ? "Đã bỏ " : "Đã thêm ") + label +
      (active ? " khỏi hộp công cụ." : " vào hộp công cụ."));
  }

  return <div className="space-y-4">
    <label htmlFor={searchId} className="relative block">
      <span className="sr-only">Tìm tiện ích mở rộng</span>
      <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden />
      <input ref={search} id={searchId} type="search" className={fieldClass + " w-full pl-9"}
        placeholder="Tìm theo tên hoặc chức năng" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
    {contextualBoard === undefined && <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
      Bo mạch tương thích
      <select className={fieldClass} value={boardFilter} onChange={(event) => {
        setBoardFilter(event.currentTarget.value as BoardId | "");
        setCategory("Tất cả");
      }}>
        <option value="">Tất cả bo mạch</option>
        {selectableBoardIds.map((id) => <option key={id} value={id}>{boardProfiles[id].label}</option>)}
      </select>
    </label>}
    {categories.length > 2 && <div role="group" aria-label="Lọc theo nhóm" className="flex flex-wrap gap-2">
      {categories.map((item) => <Button key={item} variant={category === item ? "default" : "outline"}
        aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</Button>)}
    </div>}
    <span className="sr-only" role="status">{announcement}</span>
    <Feedback message={catalog.error} error />
    {shown.length ? <div className="grid gap-3 sm:grid-cols-2">{shown.map(({ id, entry: extension, source }) => {
      const active = extensionInstalled(id, enabled);
      const usedInProject = extensionInstalled(id, projectExtensions);
      const Icon = icons[id];
      const Title = contextualBoard === undefined ? "h2" : "h3";
      return <article key={id} className={panelClass + " flex min-w-0 flex-col items-start gap-3"}>
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="size-5" aria-hidden /></span>
          <div><Title className="font-semibold">{extension.label}</Title>
            <p className="text-xs text-muted-foreground">{id === "rover" && `${boardProfiles[extension.boardIds[0]].label} · `}{extension.category}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{extension.description}</p>
        <ul className="flex-1 space-y-1 text-xs text-muted-foreground">
          {extension.capabilities.simulation && <li><strong>Mô phỏng</strong> · {extension.capabilities.simulation}</li>}
          {extension.capabilities.hardware && <li><strong>Thiết bị thật</strong> · {extension.capabilities.hardware}</li>}
          {extension.capabilities.exportCode && <li><strong>Xuất mã</strong> · {extension.capabilities.exportCode}</li>}
        </ul>
        {source && <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium">Phiên bản {source.version}</summary>
          <p>{source.licenseStatus}</p>
          <a className="underline" href={`${source.repository}/tree/${source.revision}`} target="_blank" rel="noreferrer">Mã nguồn thư viện</a>
        </details>}
        {usedInProject ? <p className="flex items-center gap-2 text-sm font-medium"><Check className="size-4" /> Dự án đang dùng</p> :
          <Button variant={active ? "outline" : "default"} aria-label={(active ? "Bỏ " : "Thêm ") + extension.label}
            onClick={() => changeExtension(id, extension.label, active)}>
            {active ? <><Check /> Đã thêm · Bỏ</> : <><Plus /> Thêm khối</>}
          </Button>}
      </article>;
    })}</div> : catalog.value && <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">Không tìm thấy tiện ích phù hợp.</p>}
  </div>;
}

export function ExtensionPanel() {
  return <div className="space-y-5">
    <PageTitle title="Tiện ích mở rộng" description="Tìm và thêm nhóm khối vào hộp công cụ Blockly." />
    <ExtensionCatalog />
  </div>;
}
