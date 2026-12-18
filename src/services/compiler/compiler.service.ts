import { compilerLabels, idfTargets } from "@/configs/compiler.config";
import { generateEspIdfProgram } from "@/core/generators/generate";
import { validateProgram } from "@/core/ir/program";
import { buildRequestSchema, type BuildErrorCode, type BuildEvent, type Esp32Board, type Esp32Compiler, type Esp32Target, type FirmwareImage } from "@/types/compiler.types";

export type CompilerAdapter = (source: string, target: Esp32Target, onLine: (text: string) => void) => Promise<FirmwareImage[]>;
export type FirmwareCacheKey = { digest: string; inputs: string; sdkconfig: string | null };
export type FirmwareCache = {
  key(compiler: Esp32Compiler, board: Esp32Board, target: Esp32Target, source: string): Promise<FirmwareCacheKey>;
  read(key: string): Promise<FirmwareImage[] | undefined>;
  store(key: string, firmware: FirmwareImage[]): Promise<void>;
};

export class CompilerRequestError extends Error {
  constructor(readonly code: Extract<BuildErrorCode, "invalid_request" | "busy">, message: string) {
    super(message);
  }
}

function lineLevel(text: string): Extract<BuildEvent, { type: "line" }>["level"] {
  if (/^\[\d+\/\d+\]\s+Building (?:C|CXX|ASM) object .+\.o(?:bj)?\s*$/.test(text)) return "Info";
  if (/^\s*Retrieved\s+[`'][^\r\n]+?['`]\s+from cache\s*$/i.test(text)) return "Info";
  if (/\berror\b|\bfailed\b|\bfatal\b|\bexception\b/i.test(text)) return "Error";
  if (/\bwarn(?:ing)?\b/i.test(text)) return "Warning";
  return "Info";
}

export function createCompilerService(adapters: Record<Esp32Compiler, CompilerAdapter>, cache?: FirmwareCache) {
  let building = false;

  async function build(compiler: Esp32Compiler, source: string, board: Esp32Board, emit: (event: BuildEvent) => void) {
    const target = idfTargets[board];
    let result: Extract<BuildEvent, { type: "success" | "error" }>;
    try {
      const lookupStarted = performance.now();
      const key = await cache?.key(compiler, board, target, source).catch(() => undefined);
      let firmware = key ? await cache?.read(key.digest).catch(() => undefined) : undefined;
      emit({ type: "timing", stage: "Cache Lookup", ms: performance.now() - lookupStarted, cache: firmware ? "hit" : key ? "miss" : "unavailable" });
      if (firmware) {
        emit({ type: "timing", stage: "Compile", ms: 0 });
      } else {
        emit({ type: "line", level: "Info", text: `Đang kiểm tra công cụ và biên dịch bằng ${compilerLabels[compiler]}.` });
        const started = performance.now();
        try {
          firmware = await adapters[compiler](source, target, (text) => emit({ type: "line", level: lineLevel(text), text }));
        } finally {
          emit({ type: "timing", stage: "Compile", ms: performance.now() - started });
        }
        if (cache && key) {
          // A first build may create sdkconfig. Never label an artifact with source inputs edited mid-build.
          const finalKey = await cache.key(compiler, board, target, source).catch(() => undefined);
          if (finalKey && key.inputs === finalKey.inputs && (key.sdkconfig === null || key.sdkconfig === finalKey.sdkconfig)) {
            await cache.store(finalKey.digest, firmware).catch(() => {});
          }
        }
      }
      result = { type: "success", firmware };
    } catch (error) {
      result = { type: "error", code: "build_failed", message: error instanceof Error ? error.message : "Biên dịch thất bại." };
    } finally {
      building = false;
    }
    emit(result);
  }

  return {
    start(input: unknown, emit: (event: BuildEvent) => void) {
      const parsed = buildRequestSchema.safeParse(input);
      if (!parsed.success) throw new CompilerRequestError("invalid_request", "Yêu cầu biên dịch không hợp lệ.");
      const { board, compiler, program } = parsed.data;
      if (building) {
        throw new CompilerRequestError("busy", "Một chương trình ESP32 khác đang được biên dịch. Hãy đợi tiến trình hoàn tất.");
      }
      const started = performance.now();
      let source: string;
      try {
        source = generateEspIdfProgram(validateProgram(program), board);
      } catch (error) {
        throw new CompilerRequestError("invalid_request", error instanceof Error ? error.message : "Chương trình không hợp lệ.");
      }
      emit({ type: "timing", stage: "Generate Code", ms: performance.now() - started });
      building = true;
      return build(compiler, source, board, emit);
    },
  };
}
