import { useEffect, useRef, useState } from "react";
import type { SerialStatus } from "@/core/boards/connection";
import { serialSupported } from "@/core/connection/web-serial";
import { MicroPythonExecutor, type HardwarePhase } from "@/core/micropython/executor";
import type { BoardId, JsonObject } from "@/types/studio";
import type { LogActivity } from "@/types/activity";

export function useUsbProgram(board: BoardId, baud: number, log: LogActivity) {
  const executor = useRef<MicroPythonExecutor | null>(null);
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [phase, setPhase] = useState<HardwarePhase>("idle");
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    let mounted = true;
    const session = new MicroPythonExecutor(board, {
      status: (next) => { if (mounted) setStatus(next); },
      phase: (next, text = "", error = false) => {
        if (mounted) {
          setPhase(next);
          setFeedback({ text, error });
        }
      },
      traffic: (direction, text) => {
        if (!mounted) return;
        const line = text.replaceAll("\x01", "⟨Ctrl+A⟩").replaceAll("\x02", "⟨Ctrl+B⟩")
          .replaceAll("\x03", "⟨Ctrl+C⟩").replaceAll("\x04", "⟨Ctrl+D⟩").slice(-2048);
        log(`Serial · ${direction}  ${line}`);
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
  }, [board, log]);

  function connect() {
    if (!serialSupported()) {
      setFeedback({ text: "Kết nối USB cần Chrome hoặc Edge trên HTTPS hoặc localhost.", error: true });
      return;
    }
    if (!executor.current) return;
    setFeedback({ text: "", error: false });
    void executor.current.connect(baud);
  }

  async function disconnect() {
    const session = executor.current;
    if (!session) return;
    setDisconnecting(true);
    try { await session.disconnect(); }
    finally { if (executor.current === session) setDisconnecting(false); }
  }

  function run(workspace: JsonObject) {
    void executor.current?.run(workspace, () => window.confirm(
      "Đặt Rover ở vị trí an toàn. Chạy thử động cơ tiến ở tốc độ 30% trong 1 giây?",
    ), () => window.confirm("Lưu tỉ lệ tốc độ mới vào bộ nhớ Rover? Tỉ lệ này sẽ được dùng sau khi bật lại bo mạch."));
  }

  async function uploadRover(workspace: JsonObject) {
    const session = executor.current;
    if (session && await session.uploadRover(workspace) && executor.current === session) {
      log("Đã nạp chương trình vào Yolo:Bit qua USB (main.py).", "Success");
    }
  }

  async function installDrivers(files: File[]) {
    const session = executor.current;
    if (files.length && session && await session.installDrivers(files) && executor.current === session) {
      log("Đã cài driver qua USB: " + files.map(({ name }) => name).join(", ") + ".", "Success");
    }
  }

  return {
    status, phase, disconnecting, feedback, connect, disconnect, run, uploadRover, installDrivers,
    stop: () => { void executor.current?.stop(); },
  };
}
