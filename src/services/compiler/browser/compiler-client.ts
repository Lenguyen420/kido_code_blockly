import { buildEventSchema, buildProblemSchema, type BuildErrorCode, type CompilerClient, type FirmwareImage } from "@/types/compiler.types";

export class CompilerClientError extends Error {
  constructor(readonly code: BuildErrorCode, message: string) {
    super(message);
  }
}

export function createHttpCompilerClient(endpoint: string | (() => string), send: typeof fetch = fetch): CompilerClient {
  let guest: { url: string; token: string } | undefined;

  return {
    async build(request, signal, onLine, onTiming) {
      const url = typeof endpoint === "function" ? endpoint() : endpoint;
      if (!url) throw new CompilerClientError("unavailable",
        "Chưa cấu hình dịch vụ biên dịch. Đặt NEXT_PUBLIC_KIDO_FIRMWARE_API_URL rồi triển khai lại frontend.");
      const token = guest?.url === url ? guest.token : undefined;
      const body = JSON.stringify(request);
      const compile = (guestToken?: string) => send(url, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/json", ...(guestToken && { "X-Guest-Token": guestToken }) },
        body,
        signal,
      });

      let response: Response;
      try {
        response = await compile(token);
        if (response.status === 401 && token) {
          if (guest?.url === url && guest.token === token) guest = undefined;
          await response.body?.cancel();
          signal.throwIfAborted();
          response = await compile();
        }
      } catch (error) {
        if (signal.aborted) throw error;
        throw new CompilerClientError("unavailable", "Không thể kết nối API biên dịch firmware. Kiểm tra backend đang chạy và CORS.");
      }
      if (!response.ok) {
        const problem = buildProblemSchema.safeParse(await response.json().catch(() => null));
        if (response.status === 409 || response.status === 429) {
          const retryAfter = Number(response.headers.get("Retry-After"));
          const message = problem.success ? problem.data.message : "Trình biên dịch đang bận.";
          throw new CompilerClientError("busy", retryAfter > 0 ? `${message} Thử lại sau ${retryAfter} giây.` : message);
        }
        if (problem.success) throw new CompilerClientError(problem.data.code, problem.data.message);
        throw new Error("Không thể khởi động trình biên dịch.");
      }
      const nextToken = response.headers.get("X-Guest-Token");
      guest = nextToken ? { url, token: nextToken } : undefined;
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

const firmwareApiUrl = process.env.NEXT_PUBLIC_KIDO_FIRMWARE_API_URL?.trim()
  || (process.env.NODE_ENV === "production" ? "https://firmware.blockly.skilltripx.com.vn/api/v1" : "");

export function resolveFirmwareEndpoint(apiUrl = firmwareApiUrl) {
  const endpoint = apiUrl.trim().replace(/\/+$/, "");
  return endpoint ? endpoint + "/firmware/compile" : "";
}

export const firmwareCompilerClient = createHttpCompilerClient(resolveFirmwareEndpoint);

export function withCompilerLock(operation: () => Promise<void>) {
  return navigator.locks.request("kido-esp32-compiler", { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error("Một tab Kido khác đang biên dịch hoặc nạp firmware.");
    await operation();
  });
}
