import type { Program } from "@/core/ir/program";

export type RuntimeRequest =
  | { type: "run"; runId: string; program: Program; light: number }
  | { type: "light"; runId: string; value: number };
export type RuntimeResponse =
  | { type: "pin"; runId: string; pin: number; value: boolean }
  | { type: "log"; runId: string; message: string }
  | { type: "error"; runId: string; message: string; blockId?: string }
  | { type: "finished"; runId: string };
