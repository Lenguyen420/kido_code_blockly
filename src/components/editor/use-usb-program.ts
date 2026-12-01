import { useEffect, useRef, useState } from "react";
import type { SerialStatus } from "@/core/boards/connection";
import { serialSupported } from "@/core/connection/web-serial";
import { MicroPythonExecutor, type HardwarePhase } from "@/core/micropython/executor";
import type { BoardId, JsonObject } from "@/types/studio";

export function useUsbProgram(board: BoardId, baud: number) {
  const executor = useRef<MicroPythonExecutor | null>(null);
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [phase, setPhase] = useState<HardwarePhase>("idle");
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [traffic, setTraffic] = useState<string[]>([]);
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
        setTraffic((lines) => [...lines.slice(-119), direction + "  " + line]);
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
  }, [board]);

  function connect() {
    if (!serialSupported()) {
      setFeedback({ text: "Kết nối USB cần Chrome hoặc Edge trên HTTPS hoặc localhost.", error: true });
      return;
    }
    if (!executor.current) return;
    setTraffic([]);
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

  return {
    status, phase, disconnecting, feedback, traffic, connect, disconnect, run,
    stop: () => { void executor.current?.stop(); },
    clearTraffic: () => setTraffic([]),
  };
}
