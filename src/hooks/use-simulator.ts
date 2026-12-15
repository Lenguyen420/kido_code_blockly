"use client";

import { useEffect, useRef, useState } from "react";
import { isYolobit } from "@/core/boards/yolobit";
import { ProgramError } from "@/core/ir/program";
import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import type { RuntimeRequest, RuntimeResponse } from "@/core/runtime/protocol";
import type { BoardId, JsonObject } from "@/types/studio";

export function useSimulator(onActivity?: (text: string, level?: "Info" | "Success" | "Error") => void) {
  const active = useRef<{ worker: Worker; id: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [pins, setPins] = useState<Record<number, boolean>>({});
  const [light, setLight] = useState(50);
  const [logs, setLogs] = useState<string[]>([]);
  const [blockError, setBlockError] = useState<string>();
  const log = (line: string, level?: "Info" | "Success" | "Error") => {
    if (onActivity) onActivity(line, level);
    else setLogs((items) => [...items.slice(-119), line]);
  };
  function release() {
    active.current?.worker.terminate();
    active.current = null;
    setRunning(false);
  }
  function stop() { release(); log("Đã dừng mô phỏng.", "Success"); }
  function reset() { release(); setPins({}); setLogs([]); setBlockError(undefined); }
  useEffect(() => () => { active.current?.worker.terminate(); active.current = null; }, []);

  function run(workspace: JsonObject, board?: BoardId) {
    reset();
    try {
      const yolobit = isYolobit(board);
      if (yolobit && !isSupportedWorkspace(workspace)) throw new ProgramError("Workspace Blockly không hợp lệ.");
      const program = workspaceToProgram(workspace, yolobit);
      const worker = new Worker(new URL("../core/runtime/simulator.worker.ts", import.meta.url));
      const id = crypto.randomUUID();
      active.current = { worker, id };
      worker.onmessage = ({ data }: MessageEvent<RuntimeResponse>) => {
        if (data.runId !== active.current?.id) return;
        if (data.type === "pin") {
          if (onActivity) log(`GPIO${data.pin} · ${data.value ? "Bật" : "Tắt"}`);
          else setPins((old) => ({ ...old, [data.pin]: data.value }));
        }
        if (data.type === "log") log(data.message);
        if (data.type === "finished") { release(); log("Chương trình đã kết thúc.", "Success"); }
        if (data.type === "error") { setBlockError(data.blockId); log("Lỗi: " + data.message, "Error"); release(); }
      };
      worker.onerror = () => { if (active.current?.id === id) { release(); log("Không thể khởi động mô phỏng.", "Error"); } };
      setRunning(true);
      log("Đang chạy chương trình khối.");
      worker.postMessage({ type: "run", runId: id, program, light } satisfies RuntimeRequest);
    } catch (error) {
      release();
      if (error instanceof ProgramError) setBlockError(error.blockId);
      log("Lỗi: " + (error instanceof Error ? error.message : "Không thể chạy chương trình."), "Error");
    }
  }

  function setVirtualLight(value: number) {
    setLight(value);
    if (active.current) active.current.worker.postMessage({ type: "light", runId: active.current.id, value } satisfies RuntimeRequest);
  }
  return { running, pins, light, logs, blockError, run, stop, reset, setVirtualLight };
}
