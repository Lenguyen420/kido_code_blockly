import { runProgram } from "./interpreter";
import { ProgramError } from "@/core/ir/program";
import type { RuntimeRequest, RuntimeResponse } from "./protocol";

let active: { id: string; controller: AbortController } | undefined;
let light = 50;

function send(message: RuntimeResponse) { self.postMessage(message); }

self.onmessage = ({ data }: MessageEvent<RuntimeRequest>) => {
  if (data.type === "light") {
    if (active?.id === data.runId) light = Math.min(100, Math.max(0, data.value));
    return;
  }
  active?.controller.abort();
  const id = data.runId;
  const controller = new AbortController();
  active = { id, controller };
  light = data.light;
  void runProgram(data.program, {
    signal: controller.signal, light: () => light,
    write: (pin, value) => send({ type: "pin", runId: id, pin, value }),
    log: (message) => send({ type: "log", runId: id, message }),
  }).then(
    () => { if (active?.id === id) send({ type: "finished", runId: id }); },
    (error: unknown) => {
      if (active?.id === id && !controller.signal.aborted) send({
        type: "error", runId: id, message: error instanceof Error ? error.message : "Lỗi chương trình.",
        blockId: error instanceof ProgramError ? error.blockId : undefined,
      });
    },
  );
};
