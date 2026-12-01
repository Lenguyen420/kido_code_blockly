import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bluetooth, Cable } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SerialMonitor({ board, traffic, onClear, bluetooth = false, action, copyLog = false }: {
  board: string; traffic: string[]; onClear: () => void; bluetooth?: boolean; action?: ReactNode; copyLog?: boolean;
}) {
  const title = useId();
  const monitor = useRef<HTMLPreElement>(null);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    if (monitor.current) monitor.current.scrollTop = monitor.current.scrollHeight;
  }, [traffic]);

  return <section className="min-w-0 space-y-3 p-4" aria-label="Thiết bị thật">
    <h2 className="flex items-center gap-3 font-black"><span className="editor-panel-icon">{bluetooth ? <Bluetooth className="size-5" aria-hidden /> : <Cable className="size-5" aria-hidden />}</span>{board} · {bluetooth ? "Bluetooth" : "USB"}</h2>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id={title} className="text-sm font-semibold">{bluetooth ? "Nhật ký BLE" : "Serial Monitor"}</h3>
      <div className="flex flex-wrap gap-1">{action}
        {copyLog && <Button type="button" variant="ghost" disabled={!traffic.length} onClick={async () => {
          try {
            await navigator.clipboard.writeText(traffic.join("\n"));
            setCopyStatus("Đã sao chép nhật ký.");
          } catch {
            setCopyStatus("Không sao chép được. Bạn có thể chọn văn bản trong nhật ký để sao chép.");
          }
        }}>Sao chép nhật ký</Button>}
        <Button type="button" variant="ghost" disabled={!traffic.length} onClick={onClear}>Xóa nhật ký</Button>
      </div>
    </div>
    {copyStatus && <p role="status" className="text-xs text-muted-foreground">{copyStatus}</p>}
    <pre ref={monitor} tabIndex={0} aria-labelledby={title} className="editor-console min-h-36 max-h-72 break-all">
      {traffic.length ? traffic.join("\n") : bluetooth ? "Chưa có dữ liệu BLE." : "Chưa có dữ liệu USB."}
    </pre>
  </section>;
}
