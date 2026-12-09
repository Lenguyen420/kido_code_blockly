import { describe, expect, it, vi } from "vitest";
import { CompilerClientError, createBuildSession, createHttpCompilerClient } from "@/services/compiler/browser/compiler-client";
import { createCompilerService, type CompilerAdapter } from "@/services/compiler/compiler.service";
import type { BuildEvent, BuildRequest, CompilerClient, FirmwareImage } from "@/types/compiler.types";

const request = {
  board: "esp32-devkit-v1",
  compiler: "platformio",
  program: { version: 1, startup: [{ kind: "mode", pin: 2, mode: "OUTPUT" }], forever: [] },
} satisfies BuildRequest;
const firmware: FirmwareImage[] = [{ address: 0x10000, data: "AA==", md5: "0".repeat(32) }];

describe("compiler service", () => {
  it("uses the selected adapter and emits structured diagnostics and firmware", async () => {
    const espIdf = vi.fn<CompilerAdapter>();
    const platformIo = vi.fn<CompilerAdapter>(async (_source, _target, onLine) => {
      onLine("main.cpp: warning: test");
      return firmware;
    });
    const compiler = createCompilerService({ "esp-idf": espIdf, platformio: platformIo });
    const events: BuildEvent[] = [];
    await compiler.start(request, (event) => events.push(event));
    expect(platformIo).toHaveBeenCalledWith(expect.stringContaining("kido_mode<2, GPIO_MODE_OUTPUT>"), "esp32", expect.any(Function));
    expect(espIdf).not.toHaveBeenCalled();
    expect(events.slice(1)).toEqual([
      { type: "line", level: "Warning", text: "main.cpp: warning: test" },
      { type: "success", firmware },
    ]);
  });

  it("rejects invalid requests, prevents overlapping builds and unlocks after a failure", async () => {
    const build = Promise.withResolvers<FirmwareImage[]>();
    const adapter = vi.fn<CompilerAdapter>().mockReturnValueOnce(build.promise).mockResolvedValueOnce(firmware);
    const compiler = createCompilerService({ "esp-idf": adapter, platformio: adapter });
    const emit = vi.fn();
    expect(() => compiler.start({ ...request, board: "yolobit-rover" }, emit)).toThrow(expect.objectContaining({ code: "invalid_request" }));
    expect(adapter).not.toHaveBeenCalled();
    const first = compiler.start(request, emit);
    expect(() => compiler.start(request, emit)).toThrow(expect.objectContaining({ code: "busy" }));
    build.reject(new Error("toolchain failed"));
    await first;
    expect(emit).toHaveBeenLastCalledWith({ type: "error", code: "build_failed", message: "toolchain failed" });
    await compiler.start({ board: request.board, program: request.program }, emit);
    expect(emit).toHaveBeenLastCalledWith({ type: "success", firmware });
  });
});

describe("compiler client", () => {
  it("decodes a fragmented NDJSON response through an injected transport", async () => {
    const line: BuildEvent = { type: "line", level: "Warning", text: "Cảnh báo" };
    const payload = new TextEncoder().encode(JSON.stringify(line) + "\n" + JSON.stringify({ type: "success", firmware }) + "\n");
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < payload.length; index += 7) controller.enqueue(payload.slice(index, index + 7));
        controller.close();
      },
    });
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream));
    const log = vi.fn();
    const signal = new AbortController().signal;
    await expect(createHttpCompilerClient("/compiler", send).build(request, signal, log)).resolves.toEqual(firmware);
    expect(log).toHaveBeenCalledWith(line);
    expect(send).toHaveBeenCalledWith("/compiler", expect.objectContaining({ body: JSON.stringify(request), signal }));
  });

  it("returns typed HTTP failures and rejects a truncated firmware result", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: "busy", message: "Đang bận" }, { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ type: "success", firmware })));
    const client = createHttpCompilerClient("/compiler", send);
    const signal = new AbortController().signal;
    const busy = client.build(request, signal, vi.fn());
    await expect(busy).rejects.toBeInstanceOf(CompilerClientError);
    await expect(busy).rejects.toMatchObject({ code: "busy" });
    await expect(client.build(request, signal, vi.fn())).rejects.toThrow("Không nhận được firmware hoàn chỉnh");
  });

  it("reuses firmware only for the same compiler, board and program", async () => {
    const build = vi.fn<CompilerClient["build"]>().mockResolvedValue(firmware);
    const session = createBuildSession({ build });
    const signal = new AbortController().signal;
    const log = vi.fn();
    const onStart = vi.fn();
    await expect(session.compile(request, signal, log, onStart)).resolves.toEqual(firmware);
    await expect(session.compile(request, signal, log, onStart)).resolves.toEqual(firmware);
    expect(build).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    await expect(session.compile({ ...request, compiler: "esp-idf" }, signal, log, onStart)).resolves.toEqual(firmware);
    expect(build).toHaveBeenCalledTimes(2);
    expect(onStart).toHaveBeenCalledTimes(2);
  });
});
