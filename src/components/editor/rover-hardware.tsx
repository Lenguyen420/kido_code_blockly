"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { SerialStatus } from "@/core/boards/connection";
import { yolobitRover } from "@/core/boards/yolobit";
import { missingRoverApis, type RoverCapability } from "@/core/extensions/rover/adapter";
import { MicroPythonExecutor, type HardwarePhase } from "@/core/micropython/executor";
import type { JsonObject } from "@/types/studio";
import { appendUsbTraffic, SerialMonitor, UsbControls } from "./usb-controls";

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
  const [disconnecting, setDisconnecting] = useState(false);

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
        if (mounted) setTraffic((lines) => appendUsbTraffic(lines, direction, text));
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

  const missing = missingRoverApis(required ?? [], verified);
  const canRun = status === "connected" && phase === "ready" && !!required && !missing.length && !disconnecting;
  const canStop = status === "connected" && ["ready", "running", "stop-unconfirmed"].includes(phase) && !disconnecting;
  return <section className="min-w-0 space-y-4 p-4" aria-label="Thiết bị thật">
    <UsbControls board={yolobitRover.label} status={status} initialBaud={yolobitRover.hardware.baudRate} onConnect={(baud) => {
      setTraffic([]);
      setFeedback({ text: "", error: false });
      void executor.current?.connect(baud);
    }} onDisconnect={async () => {
      setDisconnecting(true);
      try { await executor.current?.disconnect(); }
      finally { setDisconnecting(false); }
    }} />
    <div className="flex flex-wrap gap-2">
      <Button disabled={!canRun} onClick={() => {
        void executor.current?.run(getWorkspace(), () => window.confirm(
          "Đặt Rover ở vị trí an toàn. Chạy thử động cơ tiến ở tốc độ 30% trong 1 giây?",
        ), () => window.confirm("Lưu tỉ lệ tốc độ mới vào bộ nhớ Rover? Tỉ lệ này sẽ được dùng sau khi bật lại bo mạch."));
      }}>Chạy trên thiết bị</Button>
      <Button variant="outline" disabled={!canStop || phase !== "running"} onClick={() => void executor.current?.stop()}>Dừng chương trình</Button>
      <Button className="bg-red-700 text-white hover:bg-red-800" disabled={!canStop} onClick={() => void executor.current?.stop()}>Dừng khẩn cấp</Button>
    </div>
    {phase === "ready" && missing.length > 0 && <p role="alert" className="text-sm">
      Chưa xác minh API Rover cần dùng: {missing.join(", ")}. Kiểm tra thư viện và phụ kiện rồi kết nối lại.
    </p>}
    {required?.includes("servo_write") && <p className="text-xs text-muted-foreground">Lệnh dừng động cơ áp dụng cho bánh xe.</p>}
    {feedback.text && <p role={feedback.error ? "alert" : "status"} className="max-h-32 overflow-auto whitespace-pre-wrap break-words text-sm">{feedback.text}</p>}
    <SerialMonitor traffic={traffic} onClear={() => setTraffic([])} />
  </section>;
}
