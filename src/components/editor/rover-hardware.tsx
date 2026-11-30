"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/studio-ui";
import type { SerialStatus } from "@/core/boards/connection";
import { yolobitRover } from "@/core/boards/yolobit";
import { missingRoverApis, type RoverCapability } from "@/core/extensions/rover/adapter";
import { serialSupported } from "@/core/connection/web-serial";
import { MicroPythonExecutor, type HardwarePhase } from "@/core/micropython/executor";
import type { JsonObject } from "@/types/studio";

const statusLabels: Record<SerialStatus, string> = {
  disconnected: "Chưa kết nối",
  connecting: "Đang mở cổng USB…",
  connected: "USB đã kết nối",
  closing: "Đang đóng cổng USB…",
};

function visibleTraffic(text: string) {
  return text.replaceAll("\x01", "⟨Ctrl+A⟩").replaceAll("\x02", "⟨Ctrl+B⟩")
    .replaceAll("\x03", "⟨Ctrl+C⟩").replaceAll("\x04", "⟨Ctrl+D⟩").slice(-2048);
}

export function RoverHardware({ required, getWorkspace }: {
  required?: readonly RoverCapability[];
  getWorkspace: () => JsonObject | undefined;
}) {
  const executor = useRef<MicroPythonExecutor | null>(null);
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [verified, setVerified] = useState<readonly RoverCapability[]>([]);
  const [phase, setPhase] = useState<HardwarePhase>("idle");
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [traffic, setTraffic] = useState<string[]>([]);
  const [baud, setBaud] = useState<number>(yolobitRover.hardware.baudRate);
  const [disconnecting, setDisconnecting] = useState(false);
  const supported = serialSupported();
  const monitor = useRef<HTMLPreElement>(null);

  useEffect(() => {
    let mounted = true;
    const session = new MicroPythonExecutor({
      capabilities: (methods) => { if (mounted) setVerified(methods); },
      status: (next) => { if (mounted) setStatus(next); },
      phase: (next, text = "", error = false) => {
        if (mounted) {
          setPhase(next);
          setFeedback({ text, error });
        }
      },
      traffic: (direction, text) => {
        if (mounted) setTraffic((lines) => [...lines.slice(-119), direction + "  " + visibleTraffic(text)]);
      },
    });
    executor.current = session;
    const close = () => { void session.disconnect(); };
    window.addEventListener("pagehide", close);
    return () => {
      mounted = false;
      executor.current = null;
      window.removeEventListener("pagehide", close);
      close();
    };
  }, []);

  useEffect(() => {
    if (monitor.current) monitor.current.scrollTop = monitor.current.scrollHeight;
  }, [traffic]);

  const missing = missingRoverApis(required ?? [], verified);
  const canRun = status === "connected" && phase === "ready" && !!required && !missing.length && !disconnecting;
  const canStop = status === "connected" && ["ready", "running", "stop-unconfirmed"].includes(phase) && !disconnecting;
  return <section className="min-w-0 space-y-4 p-4" aria-label="Thiết bị thật">
    <div>
      <h2 className="font-bold">Yolo:Bit Rover · USB</h2>
      <p className="text-sm text-muted-foreground" role="status">
        {supported ? statusLabels[status] : "Web Serial cần trình duyệt hỗ trợ như Chrome hoặc Edge, qua HTTPS hoặc localhost."}
      </p>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">Tốc độ baud
        <input className={fieldClass + " w-28"} type="number" min={1} step={1} value={Number.isNaN(baud) ? "" : baud}
          disabled={status !== "disconnected" || disconnecting} onChange={(e) => setBaud(e.currentTarget.valueAsNumber)} />
      </label>
      <Button disabled={!supported || status !== "disconnected" || disconnecting || !Number.isSafeInteger(baud) || baud <= 0} onClick={() => {
        setTraffic([]);
        setFeedback({ text: "", error: false });
        void executor.current?.connect(baud);
      }}>Kết nối USB</Button>
      <Button variant="outline" disabled={status !== "connected" || disconnecting} onClick={async () => {
        setDisconnecting(true);
        try { await executor.current?.disconnect(); }
        finally { setDisconnecting(false); }
      }}>Ngắt kết nối</Button>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!canRun} onClick={() => {
        void executor.current?.run(getWorkspace(), () => window.confirm(
          "Đặt Rover ở vị trí an toàn. Chạy thử động cơ tiến ở tốc độ 30% trong 1 giây?",
        ));
      }}>Chạy trên thiết bị</Button>
      <Button variant="outline" disabled={!canStop || phase !== "running"} onClick={() => void executor.current?.stop()}>Dừng chương trình</Button>
      <Button className="bg-red-700 text-white hover:bg-red-800" disabled={!canStop} onClick={() => void executor.current?.stop()}>Dừng khẩn cấp</Button>
    </div>
    {phase === "ready" && missing.length > 0 && <p role="alert" className="text-sm">
      Chưa xác minh API Rover cần dùng: {missing.join(", ")}. Kiểm tra thư viện và phụ kiện rồi kết nối lại.
    </p>}
    {required?.includes("servo_write") && <p className="text-xs text-muted-foreground">Lệnh dừng động cơ áp dụng cho bánh xe.</p>}
    {feedback.text && <p role={feedback.error ? "alert" : "status"} className="max-h-32 overflow-auto whitespace-pre-wrap break-words text-sm">{feedback.text}</p>}
    <div className="flex items-center justify-between gap-2">
      <h3 id="rover-serial-title" className="text-sm font-semibold">Serial Monitor</h3>
      <Button variant="ghost" disabled={!traffic.length} onClick={() => setTraffic([])}>Xóa nhật ký</Button>
    </div>
    <pre ref={monitor} tabIndex={0} aria-labelledby="rover-serial-title"
      className="min-h-40 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#0b1831] p-3 text-xs text-slate-200">
      {traffic.length ? traffic.join("\n") : "Chưa có dữ liệu USB."}
    </pre>
  </section>;
}
