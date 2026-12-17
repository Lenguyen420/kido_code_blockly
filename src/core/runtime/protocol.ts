import type { Program } from "@/core/ir/program";

export type RuntimeRequest =
  | { type: "run"; runId: string; program: Program; light: number }
  | { type: "light"; runId: string; value: number }
  | { type: "button"; runId: string; button: "a" | "b"; pressed: boolean };
export type RuntimeResponse =
  | { type: "pin"; runId: string; pin: number; value: boolean }
  | { type: "log"; runId: string; message: string }
  | { type: "matrix"; runId: string; pixels: number[] }
  | { type: "tone"; runId: string; frequency: number; ms: number }
  | { type: "error"; runId: string; message: string; blockId?: string }
  | { type: "finished"; runId: string };
