import { CompilerRequestError } from "@/services/compiler/compiler.service";
import { localCompiler } from "@/services/compiler/server/local-compiler";
import type { BuildErrorCode } from "@/types/compiler.types";

export const runtime = "nodejs";
const maxRequestSize = 512 * 1024;

function problem(code: BuildErrorCode, message: string, status: number) {
  return Response.json({ code, message }, { status });
}

function localAccess(request: Request) {
  if (process.platform !== "win32" || process.env.KIDO_LOCAL_ESP_IDF !== "1") {
    return problem("unavailable", "Mở Kido bằng npm run dev:esp32 trên máy Windows để biên dịch cục bộ.", 503);
  }
  const host = request.headers.get("host");
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const local = host && /^(localhost|127\.0\.0\.1)(:[0-9]{1,5})?$/.test(host) && origin === `http://${host}`;
  const lan = host && origin === `https://${host}` && origin === process.env.KIDO_LOCAL_COMPILER_ORIGIN;
  if (!(local || lan) || (site && site !== "same-origin")) {
    return problem("forbidden", "Hãy mở Kido trực tiếp trên localhost hoặc địa chỉ HTTPS nội bộ đã cấu hình.", 403);
  }
}

async function readRequest(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxRequestSize) throw new Error("Chương trình quá lớn.");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Yêu cầu biên dịch không hợp lệ.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > maxRequestSize) {
        await reader.cancel();
        throw new Error("Chương trình quá lớn.");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const denied = localAccess(request);
  if (denied) return denied;
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return problem("unsupported_media_type", "Dữ liệu chương trình phải ở dạng JSON.", 415);
  }
  try {
    const input = await readRequest(request);
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        return localCompiler().start(input, (event) => {
          if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }).finally(() => {
          if (!cancelled) controller.close();
        });
      },
      cancel() { cancelled = true; },
    });
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof CompilerRequestError) return problem(error.code, error.message, error.code === "busy" ? 409 : 400);
    const message = error instanceof Error && !(error instanceof SyntaxError) ? error.message : "Yêu cầu biên dịch không hợp lệ.";
    return problem("invalid_request", message, 400);
  }
}
