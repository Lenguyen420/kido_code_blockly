import { z } from "zod";
import { compilerIds, defaultCompiler, esp32Boards, idfTargets } from "@/configs/compiler.config";
import type { Program } from "@/core/ir/program";

export type Esp32Compiler = (typeof compilerIds)[number];
export type Esp32Board = (typeof esp32Boards)[number];
export type Esp32Target = (typeof idfTargets)[Esp32Board];

export interface BuildRequest {
  board: Esp32Board;
  compiler: Esp32Compiler;
  program: Program;
}

export const buildRequestSchema = z.object({
  board: z.enum(esp32Boards),
  compiler: z.enum(compilerIds).default(defaultCompiler),
  program: z.unknown(),
}).strict();

export const buildErrorCodes = ["invalid_request", "busy", "build_failed", "unavailable", "forbidden", "unsupported_media_type"] as const;
export type BuildErrorCode = (typeof buildErrorCodes)[number];
export const buildProblemSchema = z.object({ code: z.enum(buildErrorCodes), message: z.string() });

export const flashCompareChunkSize = 16 * 1024;
const flashMd5 = z.string().regex(/^[a-f0-9]{32}$/);
export const firmwareImageSchema = z.object({
  address: z.number().int().nonnegative(),
  data: z.base64().min(1),
  md5: flashMd5,
  chunkMd5: z.array(flashMd5).optional(),
  otaApplication: z.literal(true).optional(),
  otaSlotSize: z.number().int().positive().optional(),
});
export type FirmwareImage = z.infer<typeof firmwareImageSchema>;

export const buildTimingSchema = z.object({
  type: z.literal("timing"),
  stage: z.enum(["Generate Code", "Cache Lookup", "Compile"]),
  ms: z.number().nonnegative(),
  cache: z.enum(["hit", "miss", "unavailable"]).optional(),
});
export type BuildTiming = z.infer<typeof buildTimingSchema>;

export const buildEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("line"), level: z.enum(["Info", "Warning", "Error"]), text: z.string() }),
  buildTimingSchema,
  z.object({ type: z.literal("success"), firmware: z.array(firmwareImageSchema).min(1) }),
  buildProblemSchema.extend({ type: z.literal("error") }),
]);
export type BuildEvent = z.infer<typeof buildEventSchema>;

export interface CompilerClient {
  build(request: BuildRequest, signal: AbortSignal, onLine: (event: Extract<BuildEvent, { type: "line" }>) => void,
    onTiming?: (event: BuildTiming) => void): Promise<FirmwareImage[]>;
}
