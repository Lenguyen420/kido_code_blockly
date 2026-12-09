import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { Button } from "@/components/ui/button";

import type { FlashProgress, LogEntry } from "@/types/activity";

const colors: Record<LogEntry["level"], string> = {
  Info: "text-sky-300",
  Success: "text-emerald-300",
  Warning: "text-amber-300",
  Error: "text-rose-300",
};
const timeFormat = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function ActivityLog({ entries, clear, collapsed, toggle, notice, progress, action }: {
  entries: LogEntry[];
  clear: () => void;
  collapsed: boolean;
  toggle: () => void;
  notice?: string;
  progress?: FlashProgress;
  action?: ReactNode;
}) {
  const output = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copyStatus, setCopyStatus] = useState("");
  const showingProgress = progress !== undefined;
  useEffect(() => {
    if (autoScroll && output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [autoScroll, collapsed, entries, showingProgress]);

  async function copy() {
    try {
      const lines = entries.map(({ time, level, text }) => `[${timeFormat.format(time)}] [${level}] ${text}`);
      if (progress) lines.push(`[${timeFormat.format(progress.time)}] [Info] ${progress.percent}%`);
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyStatus("Đã sao chép nhật ký.");
    } catch {
      setCopyStatus("Không thể truy cập bảng tạm.");
    }
  }

  return <aside className="editor-dock relative flex min-h-0 min-w-0 flex-1 flex-col border-border lg:border-r" aria-label="Nhật ký hoạt động">
    <Button type="button" variant="ghost" size="icon"
      className={collapsed ? "self-center" : "absolute right-2 top-2"}
      aria-label={collapsed ? "Mở nhật ký hoạt động" : "Thu gọn nhật ký hoạt động"}
      aria-expanded={!collapsed} aria-controls="editor-activity-log" onClick={toggle}>
      {collapsed ? <ChevronRight /> : <ChevronLeft />}
    </Button>
    <section hidden={collapsed} id="editor-activity-log" aria-labelledby="editor-activity-title"
      className={collapsed ? "" : "flex min-h-0 flex-1 flex-col gap-2 p-2"}>
      <h2 id="editor-activity-title" className="flex shrink-0 items-center gap-2 pr-8 font-bold">
        <span className="editor-panel-icon"><List className="size-5" aria-hidden /></span>Nhật ký hoạt động
      </h2>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2">
        <Button type="button" variant="ghost" className="h-8 px-2 text-xs" disabled={!entries.length} onClick={() => { setCopyStatus(""); clear(); }}>Xóa nhật ký</Button>
        <Button type="button" variant="ghost" className="h-8 px-2 text-xs" disabled={!entries.length && !showingProgress} onClick={() => void copy()}>Sao chép nhật ký</Button>
        <label className="flex items-center gap-1.5 px-2 py-1 text-xs">
          <input type="checkbox" className="accent-primary" checked={autoScroll} onChange={(event) => setAutoScroll(event.target.checked)} />
          Tự động cuộn
        </label>
        {action}
      </div>
      {copyStatus && <p role="status" className="shrink-0 text-xs text-muted-foreground">{copyStatus}</p>}
      {notice && <p role="status" className="shrink-0 rounded-lg bg-[var(--console)] p-2 text-xs font-medium text-amber-300">{notice}</p>}
      <div ref={output} role="log" aria-label="Nội dung nhật ký hoạt động" tabIndex={0}
        className="editor-console max-h-[min(16rem,45dvh)] min-h-[min(9rem,30dvh)] flex-1 overscroll-y-contain break-words font-mono text-xs lg:max-h-none lg:min-h-0">
        {entries.map(({ id, time, text, level }) => <p key={id} className="mb-1">
          <time dateTime={time.toISOString()}>{timeFormat.format(time)}</time>{" "}
          <span className={colors[level]}>[{level}]</span>{" "}<span>{text}</span>
        </p>)}
        {progress && <p className="mb-1">
          <time dateTime={progress.time.toISOString()}>{timeFormat.format(progress.time)}</time>{" "}
          <span className={colors.Info}>[Info]</span>{" "}
          <span role="progressbar" aria-label="Tiến độ nạp firmware" aria-valuenow={progress.percent}>{progress.percent}%</span>
        </p>}
        {!entries.length && !showingProgress && <p>Chưa có nhật ký.</p>}
      </div>
    </section>
  </aside>;
}
