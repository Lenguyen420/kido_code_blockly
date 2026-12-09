import { compilerLabels, idfTargets } from "@/configs/compiler.config";
import { compileProgramSource } from "@/services/generator/code-generator.service";
import { buildRequestSchema, type BuildErrorCode, type BuildEvent, type Esp32Compiler, type Esp32Target, type FirmwareImage } from "@/types/compiler.types";

export type CompilerAdapter = (source: string, target: Esp32Target, onLine: (text: string) => void) => Promise<FirmwareImage[]>;

export class CompilerRequestError extends Error {
  constructor(readonly code: Extract<BuildErrorCode, "invalid_request" | "busy">, message: string) {
    super(message);
  }
}

function lineLevel(text: string): Extract<BuildEvent, { type: "line" }>["level"] {
  if (/\berror\b|\bfailed\b|\bfatal\b|\bexception\b/i.test(text)) return "Error";
  if (/\bwarn(?:ing)?\b/i.test(text)) return "Warning";
  return "Info";
}

export function createCompilerService(adapters: Record<Esp32Compiler, CompilerAdapter>) {
  let building = false;

  async function build(compiler: Esp32Compiler, source: string, target: Esp32Target, emit: (event: BuildEvent) => void) {
    let result: Extract<BuildEvent, { type: "success" | "error" }>;
    try {
      emit({ type: "line", level: "Info", text: `Đang kiểm tra công cụ và biên dịch bằng ${compilerLabels[compiler]}.` });
      const firmware = await adapters[compiler](source, target, (text) => emit({ type: "line", level: lineLevel(text), text }));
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
      let source: string;
      try {
        source = compileProgramSource(program, board);
      } catch (error) {
        throw new CompilerRequestError("invalid_request", error instanceof Error ? error.message : "Chương trình không hợp lệ.");
      }
      if (building) {
        throw new CompilerRequestError("busy", "Một chương trình ESP32 khác đang được biên dịch. Hãy đợi tiến trình hoàn tất.");
      }
      building = true;
      return build(compiler, source, idfTargets[board], emit);
    },
  };
}
