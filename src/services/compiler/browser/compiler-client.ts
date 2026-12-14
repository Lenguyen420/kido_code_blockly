import { buildEventSchema, buildProblemSchema, type BuildErrorCode, type CompilerClient, type FirmwareImage } from "@/types/compiler.types";
import { studioApiUrl } from "@/services/studio-api";

export class CompilerClientError extends Error {
  constructor(readonly code: BuildErrorCode, message: string) {
    super(message);
  }
}

export function createHttpCompilerClient(endpoint: string | (() => string), send: typeof fetch = fetch): CompilerClient {
  return {
    async build(request, signal, onLine, onTiming) {
      const url = typeof endpoint === "function" ? endpoint() : endpoint;
      if (!url) throw new CompilerClientError("unavailable",
        "Chưa có URL biên dịch. Đặt NEXT_PUBLIC_KIDO_FIRMWARE_API_URL hoặc NEXT_PUBLIC_KIDO_API_URL rồi khởi động lại frontend.");
      let response: Response;
      try {
        response = await send(url, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal,
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw new CompilerClientError("unavailable", "Không thể kết nối API biên dịch firmware. Kiểm tra backend đang chạy và CORS.");
      }
      if (!response.ok) {
        const problem = buildProblemSchema.safeParse(await response.json().catch(() => null));
        if (problem.success) throw new CompilerClientError(problem.data.code, problem.data.message);
        throw new Error("Không thể khởi động trình biên dịch.");
      }
      if (!response.body) throw new Error("Không nhận được dữ liệu từ trình biên dịch.");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      let firmware: FirmwareImage[] | undefined;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const lines = (pending + value).split("\n");
          pending = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const event = buildEventSchema.parse(JSON.parse(line));
            if (event.type === "error") throw new CompilerClientError(event.code, event.message);
            if (event.type === "success") firmware = event.firmware;
            if (event.type === "line") onLine(event);
            if (event.type === "timing") onTiming?.(event);
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      if (!firmware || pending.trim()) throw new Error("Không nhận được firmware hoàn chỉnh từ trình biên dịch.");
      return firmware;
    },
  };
}

const firmwareApiUrl = (process.env.NEXT_PUBLIC_KIDO_FIRMWARE_API_URL ?? "").trim().replace(/\/+$/, "") || studioApiUrl;

export function resolveFirmwareEndpoint(
  apiUrl = firmwareApiUrl,
  location: Pick<Location, "hostname" | "protocol"> | undefined = globalThis.location,
) {
  if (apiUrl) return apiUrl + "/firmware/compile";
  if (location?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    return "http://127.0.0.1:4001/api/v1/firmware/compile";
  }
  return "";
}

export const firmwareCompilerClient = createHttpCompilerClient(resolveFirmwareEndpoint);

export function withCompilerLock(operation: () => Promise<void>) {
  return navigator.locks.request("kido-esp32-compiler", { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error("Một tab Kido khác đang biên dịch hoặc nạp firmware.");
    await operation();
  });
}
