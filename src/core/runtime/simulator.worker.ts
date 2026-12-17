import { runProgram } from "./interpreter";
import { ProgramError } from "@/core/ir/program";
import type { RuntimeRequest, RuntimeResponse } from "./protocol";

let active: { id: string; controller: AbortController } | undefined;
let light = 50;
const buttons = { a: false, b: false };
const presses = { a: 0, b: 0 };

function send(message: RuntimeResponse) { self.postMessage(message); }

self.onmessage = ({ data }: MessageEvent<RuntimeRequest>) => {
  if (data.type === "light") {
    if (active?.id === data.runId) light = Math.min(100, Math.max(0, data.value));
    return;
  }
  if (data.type === "button") {
    if (active?.id === data.runId) {
      if (data.pressed && !buttons[data.button]) presses[data.button]++;
      buttons[data.button] = data.pressed;
    }
    return;
  }
  active?.controller.abort();
  const id = data.runId;
  const controller = new AbortController();
  active = { id, controller };
  light = data.light;
  buttons.a = buttons.b = false;
  presses.a = presses.b = 0;
  void runProgram(data.program, {
    signal: controller.signal, light: () => light,
    write: (pin, value) => send({ type: "pin", runId: id, pin, value }),
    log: (message) => send({ type: "log", runId: id, message }),
    matrix: (pixels) => send({ type: "matrix", runId: id, pixels }),
    tone: (frequency, ms) => send({ type: "tone", runId: id, frequency, ms }),
    button: (button) => buttons[button],
    buttonCount: (button) => {
      const count = presses[button];
      presses[button] = 0;
      return count;
    },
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
