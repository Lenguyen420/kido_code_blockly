import { beforeEach, expect, test, vi } from "vitest";
import { flashEspIdf } from "@/core/connection/esp-idf-flash";

const { transportCalls, loaderCalls } = vi.hoisted(() => ({
  transportCalls: { select: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), setSignals: vi.fn() },
  loaderCalls: {
    main: vi.fn(), detectFlashSize: vi.fn(), flashSizeBytes: vi.fn(),
    writeFlash: vi.fn(), flashMd5sum: vi.fn(), terminal: vi.fn(), transport: vi.fn(),
  },
}));

vi.mock("esptool-js", () => ({
  Transport: class {
    constructor(port: SerialPort) { transportCalls.select(port); }
    connect(...args: unknown[]) { return transportCalls.connect(...args); }
    disconnect = transportCalls.disconnect;
    setSignals = transportCalls.setSignals;
  },
  ESPLoader: class {
    constructor(options: { terminal: { writeLine: (line: string) => void }; transport: { connect: () => Promise<void> } }) {
      loaderCalls.terminal(options.terminal);
      loaderCalls.transport(options.transport);
    }
    chip = { CHIP_NAME: "ESP32" };
    main = loaderCalls.main;
    detectFlashSize = loaderCalls.detectFlashSize;
    flashSizeBytes = loaderCalls.flashSizeBytes;
    writeFlash = loaderCalls.writeFlash;
    flashMd5sum = loaderCalls.flashMd5sum;
  },
  decodeBase64Data: (value: string) => Uint8Array.from(Buffer.from(value, "base64")),
}));

const port = {} as SerialPort;
const firmware = [{ address: 0x10000, data: "bnVsbA==", md5: "37a6259cc0c1dae299a7866489dff0bd" }];

beforeEach(() => {
  vi.resetAllMocks();
  transportCalls.disconnect.mockResolvedValue(undefined);
  loaderCalls.detectFlashSize.mockResolvedValue("4MB");
  loaderCalls.flashSizeBytes.mockReturnValue(4 * 1024 * 1024);
  loaderCalls.flashMd5sum.mockResolvedValue(firmware[0].md5);
});

test("sử dụng cổng đã chọn, tự vào bootloader, xác minh flash rồi tự khởi động", async () => {
  loaderCalls.writeFlash.mockImplementation(async ({ reportProgress }) => {
    reportProgress(0, 1, 4);
    reportProgress(0, 1, 4);
    reportProgress(0, 4, 4);
  });
  const progress = vi.fn();
  await flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), progress);
  expect(transportCalls.select).toHaveBeenCalledWith(port);
  expect(loaderCalls.main).toHaveBeenCalledWith("default_reset");
  expect(loaderCalls.writeFlash).toHaveBeenCalledWith(expect.objectContaining({
    eraseAll: false, fileArray: [{ address: 0x10000, data: Uint8Array.from([110, 117, 108, 108]) }],
  }));
  expect(loaderCalls.flashMd5sum).toHaveBeenCalledWith(0x10000, 4);
  expect(progress.mock.calls).toEqual([[0], [25], [99]]);
  expect(transportCalls.setSignals.mock.calls).toEqual([[false, true], [false, false]]);
  expect(transportCalls.disconnect).toHaveBeenCalledOnce();
});

test("lỗi vào bootloader tự động không ghi flash và giải phóng cổng", async () => {
  loaderCalls.main.mockRejectedValue(new Error("Failed to connect with the device"));
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn()))
    .rejects.toThrow("Chưa vào được bootloader tự động");
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
  expect(transportCalls.disconnect).toHaveBeenCalledOnce();
});

test("báo rõ khi ROM khởi động từ flash thay vì vào bootloader", async () => {
  loaderCalls.main.mockImplementation(async () => {
    loaderCalls.terminal.mock.calls[0][0].writeLine("Debug: bootMode:0x13 downloadMode:false");
    throw new Error("Failed to connect with the device");
  });
  const log = vi.fn();
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, log, vi.fn()))
    .rejects.toThrow("ESP32 khởi động từ flash (0x13)");
  expect(log).toHaveBeenCalledWith("Boot ESP32 · 0x13 · khởi động từ flash\n");
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
});

test("lần nạp thủ công mở cổng và chờ BOOT/RST trước khi ghi", async () => {
  vi.useFakeTimers();
  try {
    loaderCalls.main.mockImplementation(async () => loaderCalls.transport.mock.calls[0][0].connect());
    let ready!: () => void;
    const waitingForBoot = new Promise<void>((resolve) => { ready = resolve; });
    const waiting = vi.fn(() => ready());
    const beforeSync = vi.fn();
    const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
      signal: new AbortController().signal, waiting, beforeSync,
    });
    await waitingForBoot;
    expect(transportCalls.connect).toHaveBeenCalledOnce();
    expect(loaderCalls.main).toHaveBeenCalledWith("no_reset");
    expect(waiting).toHaveBeenCalledWith(15);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(beforeSync).not.toHaveBeenCalled();
    expect(transportCalls.setSignals).not.toHaveBeenCalled();
    expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    await attempt;
    expect(beforeSync).toHaveBeenCalledOnce();
    expect(loaderCalls.flashMd5sum).toHaveBeenCalledWith(0x10000, 4);
    expect(transportCalls.setSignals.mock.calls).toEqual([[false, true], [false, false]]);
    expect(transportCalls.disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("ngắt phiên khi đang chờ BOOT/RST giải phóng cổng và không ghi flash", async () => {
  loaderCalls.main.mockImplementation(async () => loaderCalls.transport.mock.calls[0][0].connect());
  const controller = new AbortController();
  const waiting = Promise.withResolvers<void>();
  const beforeSync = vi.fn();
  const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
    signal: controller.signal, waiting: () => waiting.resolve(), beforeSync,
  });
  await waiting.promise;
  controller.abort();
  await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
  expect(beforeSync).not.toHaveBeenCalled();
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
  expect(transportCalls.disconnect).toHaveBeenCalledOnce();
});
