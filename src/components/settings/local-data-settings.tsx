"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, panelClass } from "@/components/ui/studio-ui";
import { useStudioTheme } from "@/hooks/use-studio-theme";
import { BACKUP_LIMIT, exportBackup, parseBackup, restoreBackup } from "@/services/local-backup";
import { localIoT } from "@/services/local-iot-transport";
import { studioApiEnabled } from "@/services/studio-api";
import { useStudioPreferences } from "@/stores/studio-preferences";
import { downloadText } from "@/utils/download";
import type { ThemeMode } from "@/types/theme";

export function LocalDataSettings() {
  const file = useRef<HTMLInputElement>(null);
  const { theme, setTheme } = useStudioTheme();
  const preferences = useStudioPreferences();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ message: "", error: false });

  async function perform(task: () => Promise<string>) {
    setBusy(true); setFeedback({ message: "", error: false });
    try { setFeedback({ message: await task(), error: false }); }
    catch (error) { setFeedback({ message: error instanceof Error ? error.message : "Không thể xử lý tệp.", error: true }); }
    finally { setBusy(false); }
  }
  return <>
    <section className={panelClass + " space-y-4"} aria-labelledby="data-title">
      <h2 id="data-title" className="text-xl font-semibold">Dữ liệu cục bộ</h2>
      <p className="text-muted-foreground">{studioApiEnabled
        ? "Sao lưu và khôi phục dữ liệu IndexedDB của trình duyệt này. Dữ liệu đang dùng qua API được lưu trên máy chủ."
        : "Sao lưu dự án, thiết bị mẫu, bảng IoT, lịch sử và tùy chọn giao diện vào tệp JSON."}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void perform(async () => {
          const content = await exportBackup({ theme: (theme ?? "light") as ThemeMode, extensions: preferences.extensions, reduceMotion: preferences.reduceMotion });
          downloadText("kido-code-sao-luu.json", content);
          return "Đã xuất bản sao lưu.";
        })}><Download /> Xuất bản sao lưu</Button>
        <Button variant="outline" disabled={busy} onClick={() => file.current?.click()}><Upload /> Khôi phục từ tệp</Button>
        <input aria-label="Tệp sao lưu" type="file" accept=".json,application/json" ref={file} hidden onChange={(event) => {
          const input = event.currentTarget;
          const selected = input.files?.[0]; input.value = "";
          if (!selected) return;
          void perform(async () => {
            if (selected.size > BACKUP_LIMIT) throw new Error("Tệp vượt quá 15 MB.");
            const data = parseBackup(await selected.text());
            if (!window.confirm("Thay thế dữ liệu cục bộ hiện có bằng bản sao lưu này?")) return "Đã hủy khôi phục.";
            await localIoT.disconnect();
            await restoreBackup(data);
            useStudioPreferences.setState({ extensions: data.preferences.extensions, reduceMotion: data.preferences.reduceMotion });
            setTheme(data.preferences.theme);
            return "Đã khôi phục dữ liệu.";
          });
        }}/>
      </div>
      <Feedback {...feedback}/>
    </section>
    <section className={panelClass + " space-y-3"} aria-labelledby="demo-title">
      <h2 id="demo-title" className="text-xl font-semibold">Tùy chọn trải nghiệm</h2>
      <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-primary" checked={preferences.reduceMotion}
        onChange={(event) => preferences.setReduceMotion(event.target.checked)}/> Giảm chuyển động giao diện</label>
    </section>
  </>;
}
