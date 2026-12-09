import { buildEventSchema, buildProblemSchema, type BuildErrorCode, type BuildRequest, type CompilerClient, type FirmwareImage } from "@/types/compiler.types";

export class CompilerClientError extends Error {
  constructor(readonly code: BuildErrorCode, message: string) {
    super(message);
  }
}

export function createHttpCompilerClient(endpoint: string, send: typeof fetch = fetch): CompilerClient {
  return {
    async build(request, signal, onLine) {
      const response = await send(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal,
      });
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

const localClient = createHttpCompilerClient("/api/local/esp-idf");

export function createBuildSession(client: CompilerClient = localClient) {
  let compiled: { key: string; firmware: FirmwareImage[] } | undefined;
  return {
    async compile(request: BuildRequest, signal: AbortSignal, onLine: Parameters<CompilerClient["build"]>[2], onStart?: () => void) {
      const key = JSON.stringify(request);
      signal.throwIfAborted();
      if (compiled?.key === key) return compiled.firmware;
      onStart?.();
      const firmware = await client.build(request, signal, onLine);
      signal.throwIfAborted();
      compiled = { key, firmware };
      return firmware;
    },
  };
}

export function withCompilerLock(operation: () => Promise<void>) {
  return navigator.locks.request("kido-esp32-compiler", { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error("Một tab Kido khác đang biên dịch hoặc nạp firmware.");
    await operation();
  });
}
