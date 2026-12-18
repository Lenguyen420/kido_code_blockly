import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CompilerClientError, createHttpCompilerClient, resolveFirmwareEndpoint } from "@/services/compiler/browser/compiler-client";
import { createCompilerService, type CompilerAdapter } from "@/services/compiler/compiler.service";
import { readFirmware } from "@/services/compiler/server/firmware.service";
import { createFirmwareCache } from "@/services/compiler/server/firmware-cache.service";
import { compilerEnvironment } from "@/services/compiler/server/compiler-environment";
import { linuxAdapters } from "@/services/compiler/server/linux-toolchain";
import { flashCompareChunkSize } from "@/types/compiler.types";
import type { BuildEvent, BuildRequest, FirmwareImage } from "@/types/compiler.types";

const request = {
  board: "esp32-devkit-v1",
  compiler: "platformio",
  program: { version: 1, startup: [{ kind: "mode", pin: 2, mode: "OUTPUT" }], forever: [] },
} satisfies BuildRequest;
const firmware: FirmwareImage[] = [{ address: 0x10000, data: "AA==", md5: "0".repeat(32) }];

describe("compiler service", () => {
  it("passes cloud ESP-IDF and PlatformIO builds fixed paths and reads their firmware manifest", async () => {
    const directory = await mkdtemp(join(tmpdir(), "kido-cloud-toolchain-"));
    try {
      const root = join(directory, "kido_code_blockly");
      const framework = join(directory, "idf");
      const config = compilerEnvironment({ IDF_PATH: framework, KIDO_PIO_EXE: "pio" }, root);
      const version = join(framework, "tools", "cmake");
      await mkdir(version, { recursive: true });
      await mkdir(join(config.platformIoProject, "src"), { recursive: true });
      await mkdir(config.espIdfProject, { recursive: true });
      await writeFile(join(config.espIdfProject, "kido-ota.csv"), "test partition table\n");
      await writeFile(join(config.platformIoProject, "src", "CMakeLists.txt"), "idf_component_register()\n");
      await writeFile(join(version, "version.cmake"),
        "set(IDF_VERSION_MAJOR 5)\nset(IDF_VERSION_MINOR 5)\nset(IDF_VERSION_PATCH 4)\n");
      const source = "void kido_run_program() {}";
      const run = vi.fn(async (command: string, args: string[], cwd: string) => {
        const idf = command === join(framework, "tools", "idf.py");
        const build = idf ? join(config.espIdfProject, "build", "studio-esp32")
          : join(config.platformIoProject, ".pio", "build", "esp32dev");
        const program = idf ? join(build, "kido_program.cpp")
          : join(config.platformIoProject, "src", "kido_program.esp32.cpp");
        expect(await readFile(program, "utf8")).toBe(source);
        expect(cwd).toBe(idf ? config.espIdfProject : config.platformIoProject);
        expect(args).toContain(idf ? "IDF_TARGET=esp32" : "esp32dev");
        if (!idf) {
          const override = join(config.platformIoProject, ".pio", "kido-ota.ini");
          expect(args).toContain(override);
          expect(await readFile(override, "utf8")).toContain("board_build.partitions = kido-ota.csv");
          expect(await readFile(join(config.platformIoProject, "src", "CMakeLists.txt"), "utf8")).toContain("idf::esp_driver_ledc");
        }
        await mkdir(build, { recursive: true });
        const partitions = Buffer.alloc(32);
        partitions.writeUInt16LE(0x50aa);
        partitions.writeUInt32LE(0x10000, 4);
        partitions.writeUInt32LE(0xf0000, 8);
        await Promise.all([
          writeFile(join(build, "bootloader.bin"), Buffer.from([0xe9])),
          writeFile(join(build, "partitions.bin"), partitions),
          writeFile(join(build, "app.bin"), Buffer.from([0xe9])),
          writeFile(join(build, idf ? "flasher_args.json" : "kido-flash.json"), JSON.stringify({
            extra_esptool_args: { chip: "esp32" },
            flash_files: { "0x1000": "bootloader.bin", "0x8000": "partitions.bin", "0x10000": "app.bin" },
          })),
        ]);
      });
      const adapters = linuxAdapters(config, run);
      for (const adapter of Object.values(adapters)) {
        const images = await adapter(source, "esp32", vi.fn());
        expect(images.map(({ address }) => address)).toEqual([4096, 32768, 65536]);
      }
      expect(run).toHaveBeenCalledTimes(2);
    } finally {
      await rm(directory, { recursive: true });
    }
  });
  it("includes hashes for partial flashing and pads the final chunk to four bytes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "kido-firmware-"));
    try {
      const first = Buffer.alloc(flashCompareChunkSize, 0x42);
      first[0] = 0xe9;
      const paddedLast = Buffer.from([0x20, 0xff, 0xff, 0xff]);
      const table = Buffer.alloc(32);
      table.writeUInt16LE(0x50aa);
      table.writeUInt32LE(0x10000, 4);
      table.writeUInt32LE(0x100000, 8);
      await Promise.all([
        writeFile(join(directory, "app.bin"), Buffer.concat([first, paddedLast.subarray(0, 1)])),
        writeFile(join(directory, "bootloader.bin"), Buffer.from([0xe9])),
        writeFile(join(directory, "partitions.bin"), table),
        writeFile(join(directory, "manifest.json"), JSON.stringify({
          extra_esptool_args: { chip: "esp32" },
          flash_files: { "0x1000": "bootloader.bin", "0x8000": "partitions.bin", "0x10000": "app.bin" },
        })),
      ]);
      const images = await readFirmware(directory, "manifest.json", "esp32");
      const digest = (data: Buffer) => createHash("md5").update(data).digest("hex");
      expect(images[0].chunkMd5).toBeUndefined();
      expect(images[2].chunkMd5).toEqual([digest(first), digest(paddedLast)]);
      expect(images[2].md5).toBe(digest(Buffer.concat([first, paddedLast])));
      table.writeUInt32LE(0x20000, 4);
      await writeFile(join(directory, "partitions.bin"), table);
      await expect(readFirmware(directory, "manifest.json", "esp32")).rejects.toThrow("Địa chỉ application");
    } finally {
      await rm(directory, { recursive: true });
    }
  });

  it("uses the selected adapter and emits structured diagnostics and firmware", async () => {
    const espIdf = vi.fn<CompilerAdapter>();
    const cacheLine = "Retrieved `.pio\\build\\esp32dev\\mbedtls\\mbedtls\\library\\error.c.o' from cache";
    const platformIo = vi.fn<CompilerAdapter>(async (_source, _target, onLine) => {
      onLine(cacheLine);
      onLine("main.cpp: warning: test");
      onLine("error.c:12: error: invalid conversion");
      return firmware;
    });
    const compiler = createCompilerService({ "esp-idf": espIdf, platformio: platformIo });
    const events: BuildEvent[] = [];
    await compiler.start(request, (event) => events.push(event));
    expect(platformIo).toHaveBeenCalledWith(expect.stringContaining("kido_mode<2, GPIO_MODE_OUTPUT>"), "esp32", expect.any(Function));
    expect(espIdf).not.toHaveBeenCalled();
    expect(events).toContainEqual({ type: "line", level: "Info", text: cacheLine });
    expect(events.filter((event) => event.type === "line" && event.level !== "Info" || event.type === "success")).toEqual([
      { type: "line", level: "Warning", text: "main.cpp: warning: test" },
      { type: "line", level: "Error", text: "error.c:12: error: invalid conversion" },
      { type: "success", firmware },
    ]);
    expect(events.filter((event) => event.type === "timing").map((event) => event.stage))
      .toEqual(["Generate Code", "Cache Lookup", "Compile"]);
  });

  it("reports Ninja object build progress for error.c as info", async () => {
    const progress = "[40/1163] Building C object esp-idf/mbedtls/mbedtls/library/CMakeFiles/mbedcrypto.dir/error.c.obj";
    const adapter: CompilerAdapter = async (_source, _target, onLine) => {
      onLine(progress);
      return firmware;
    };
    const compiler = createCompilerService({ "esp-idf": adapter, platformio: vi.fn<CompilerAdapter>() });
    const emit = vi.fn();

    await compiler.start({ ...request, compiler: "esp-idf" }, emit);

    expect(emit).toHaveBeenCalledWith({ type: "line", level: "Info", text: progress });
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
  it("requires a separate firmware endpoint and uses the configured URL", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ type: "success", firmware }) + "\n"));
    const missing = createHttpCompilerClient(() => resolveFirmwareEndpoint(""), send);
    await expect(missing.build(request, new AbortController().signal, vi.fn()))
      .rejects.toMatchObject({ code: "unavailable" });
    expect(send).not.toHaveBeenCalled();
    const client = createHttpCompilerClient(() => resolveFirmwareEndpoint("https://firmware.kido.example/api/v1/"), send);
    await expect(client.build(request, new AbortController().signal, vi.fn())).resolves.toEqual(firmware);
    expect(send).toHaveBeenCalledWith("https://firmware.kido.example/api/v1/firmware/compile", expect.any(Object));
  });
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

  it("uses the token returned by compile and retries once without a stale token", async () => {
    const success = (token: string) => new Response(JSON.stringify({ type: "success", firmware }) + "\n", {
      headers: { "X-Guest-Token": token },
    });
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(success("first-guest"))
      .mockResolvedValueOnce(Response.json({ code: "forbidden", message: "Token đã hết hạn" }, { status: 401 }))
      .mockResolvedValueOnce(success("new-guest"))
      .mockResolvedValueOnce(success("other-endpoint-guest"));
    let url = "/compiler";
    const client = createHttpCompilerClient(() => url, send);
    const signal = new AbortController().signal;

    await expect(client.build(request, signal, vi.fn())).resolves.toEqual(firmware);
    await expect(client.build(request, signal, vi.fn())).resolves.toEqual(firmware);
    url = "/other-compiler";
    await expect(client.build(request, signal, vi.fn())).resolves.toEqual(firmware);
    expect(send.mock.calls.map(([endpoint, init]) => ({
      endpoint,
      token: new Headers(init?.headers).get("X-Guest-Token"),
      authorization: new Headers(init?.headers).get("Authorization"),
      credentials: init?.credentials,
      body: init?.body,
      signal: init?.signal,
    }))).toEqual([
      ["/compiler", null],
      ["/compiler", "first-guest"],
      ["/compiler", null],
      ["/other-compiler", null],
    ].map(([endpoint, token]) => ({ endpoint, token, authorization: null, credentials: "omit", body: JSON.stringify(request), signal })));
  });

  it("reports a denied anonymous request and uses Retry-After without sending another build", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ code: "forbidden", message: "Token không hợp lệ" }, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ statusCode: 429, message: "Quá nhiều yêu cầu" }, {
        status: 429, headers: { "Retry-After": "15" },
      }));
    const client = createHttpCompilerClient("/compiler", send);
    const signal = new AbortController().signal;
    await expect(client.build(request, signal, vi.fn())).rejects.toMatchObject({ code: "forbidden" });
    expect(send).toHaveBeenCalledTimes(1);
    await expect(client.build(request, signal, vi.fn())).rejects.toMatchObject({ code: "busy", message: expect.stringContaining("15 giây") });
    expect(send).toHaveBeenCalledTimes(2);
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

  it("persists firmware for identical source and invalidates it when libraries or tool metadata change", async () => {
    const directory = await mkdtemp(join(tmpdir(), "kido-cache-"));
    try {
      const root = join(directory, "kido_code_blockly");
      const config = compilerEnvironment({ PLATFORMIO_CORE_DIR: join(directory, "pio") }, root);
      const library = join(config.platformIoProject, "lib");
      const framework = join(config.platformIoCore, "packages", "framework-espidf");
      await Promise.all([mkdir(library, { recursive: true }), mkdir(framework, { recursive: true })]);
      const build = vi.fn<CompilerAdapter>().mockResolvedValue(firmware);
      const controller = () => createCompilerService({ "esp-idf": build, platformio: build }, createFirmwareCache(config));
      const events: BuildEvent[] = [];
      const emit = (event: BuildEvent) => events.push(event);
      await controller().start(request, emit);
      const startup = request.program.startup.map((statement) => ({ ...statement, blockId: "recreated" }));
      await controller().start({ ...request, program: { ...request.program, startup } }, emit);
      expect(build).toHaveBeenCalledTimes(1);
      expect(events).toContainEqual(expect.objectContaining({ type: "timing", stage: "Cache Lookup", cache: "hit" }));
      await writeFile(join(library, "config.h"), "#define CHANGED 1");
      await controller().start(request, emit);
      await writeFile(join(framework, "package.json"), '{"version":"next"}');
      await controller().start(request, emit);
      await controller().start({ ...request, board: "esp32-s3" }, emit);
      expect(build).toHaveBeenCalledTimes(4);
    } finally {
      await rm(directory, { recursive: true });
    }
  });
});
