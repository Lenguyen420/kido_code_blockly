"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Cable, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/studio-ui";
import type { SerialStatus } from "@/core/boards/connection";
import { serialSupported } from "@/core/connection/web-serial";

const statusLabels: Record<SerialStatus, string> = {
  disconnected: "Chưa kết nối",
  connecting: "Đang mở cổng USB…",
  connected: "USB đã kết nối",
  closing: "Đang đóng cổng USB…",
};

export function appendUsbTraffic(lines: string[], direction: "TX" | "RX", text: string) {
  const visible = text.replaceAll("\x01", "⟨Ctrl+A⟩").replaceAll("\x02", "⟨Ctrl+B⟩")
    .replaceAll("\x03", "⟨Ctrl+C⟩").replaceAll("\x04", "⟨Ctrl+D⟩").slice(-2048);
  return [...lines.slice(-119), direction + "  " + visible];
}

export function UsbControls({ board, status, initialBaud = 115200, onConnect, onDisconnect }: {
  board: string;
  status: SerialStatus;
  initialBaud?: number;
  onConnect: (baud: number) => void;
  onDisconnect: () => Promise<void>;
}) {
  const [baud, setBaud] = useState(initialBaud);
  const [disconnecting, setDisconnecting] = useState(false);
  const supported = serialSupported();

  return <>
    <div className="flex items-start gap-3">
      <span className="editor-panel-icon"><Cable className="size-5" aria-hidden /></span>
      <div>
        <h2 className="font-black">{board} · USB</h2>
        <p className="text-sm text-muted-foreground" role="status">
          {supported ? statusLabels[status] : "Kết nối USB cần Chrome hoặc Edge trên HTTPS hoặc localhost."}
        </p>
      </div>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm font-semibold">Tốc độ baud
        <input className={fieldClass + " w-28"} type="number" min={1} step={1} value={Number.isNaN(baud) ? "" : baud}
          disabled={status !== "disconnected" || disconnecting} onChange={(event) => setBaud(event.currentTarget.valueAsNumber)} />
      </label>
      <Button type="button" disabled={!supported || status !== "disconnected" || disconnecting || !Number.isSafeInteger(baud) || baud <= 0}
        onClick={() => onConnect(baud)}><Cable /> Kết nối USB</Button>
      <Button type="button" variant="outline" disabled={status !== "connected" || disconnecting} onClick={async () => {
        setDisconnecting(true);
        try { await onDisconnect(); }
        finally { setDisconnecting(false); }
      }}><Unplug /> Ngắt kết nối</Button>
    </div>
  </>;
}

export function SerialMonitor({ traffic, onClear, visible = true }: { traffic: string[]; onClear: () => void; visible?: boolean }) {
  const title = useId();
  const monitor = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (visible && monitor.current) monitor.current.scrollTop = monitor.current.scrollHeight;
  }, [traffic, visible]);

  return <>
    <div className="flex items-center justify-between gap-2">
      <h3 id={title} className="text-sm font-semibold">Serial Monitor</h3>
      <Button type="button" variant="ghost" disabled={!traffic.length} onClick={onClear}>Xóa nhật ký</Button>
    </div>
    <pre ref={monitor} tabIndex={0} aria-labelledby={title} className="editor-console min-h-36 max-h-72 break-all">
      {traffic.length ? traffic.join("\n") : "Chưa có dữ liệu USB."}
    </pre>
  </>;
}
