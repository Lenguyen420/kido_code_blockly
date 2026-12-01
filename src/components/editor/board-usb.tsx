"use client";

import { useEffect, useRef, useState } from "react";
import { Feedback } from "@/components/ui/studio-ui";
import type { SerialStatus } from "@/core/boards/connection";
import { WebSerialConnection } from "@/core/connection/web-serial";
import { appendUsbTraffic, SerialMonitor, UsbControls } from "./usb-controls";

export function BoardUsb({ board, visible }: { board: string; visible: boolean }) {
  const connection = useRef<WebSerialConnection | null>(null);
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [error, setError] = useState("");
  const [traffic, setTraffic] = useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    const session = new WebSerialConnection({
      status: (next, message) => {
        if (!mounted) return;
        setStatus(next);
        if (message) setError(message);
      },
      traffic: (direction, text) => {
        if (mounted) setTraffic((lines) => appendUsbTraffic(lines, direction, text));
      },
    });
    connection.current = session;
    const close = () => { void session.disconnect(); };
    window.addEventListener("pagehide", close);
    return () => {
      mounted = false;
      connection.current = null;
      window.removeEventListener("pagehide", close);
      close();
    };
  }, []);

  return <section hidden={!visible} className="min-w-0 space-y-3 p-4" aria-label="Thiết bị thật">
    <UsbControls board={board} status={status} onConnect={(baud) => {
      setError("");
      const session = connection.current;
      void session?.connect(baud).catch((failure: unknown) => {
        if (connection.current === session) setError(failure instanceof Error ? failure.message : "Không thể kết nối USB.");
      });
    }} onDisconnect={async () => { await connection.current?.disconnect(); }} />
    <p className="text-xs leading-relaxed text-muted-foreground">Xem dữ liệu Serial từ chương trình đang chạy trên bo mạch.</p>
    <Feedback message={error} error />
    <SerialMonitor traffic={traffic} visible={visible} onClear={() => setTraffic([])} />
  </section>;
}
