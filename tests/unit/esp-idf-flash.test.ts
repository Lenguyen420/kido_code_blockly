import { beforeEach, expect, test, vi } from "vitest";
import { flashEspIdf } from "@/core/connection/esp-idf-flash";
import { claimSerialPort } from "@/core/connection/web-serial";
import { flashCompareChunkSize } from "@/types/compiler.types";

type MockTransport = { baudrate: number; connect: (baud?: number) => Promise<void>; changeBaudrate: (baud: number) => Promise<boolean> };

const { transportCalls, loaderCalls } = vi.hoisted(() => ({
  transportCalls: { select: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), setSignals: vi.fn() },
  loaderCalls: {
    main: vi.fn(), connectAttempt: vi.fn(), changeBaud: vi.fn(), detectFlashSize: vi.fn(), flashSizeBytes: vi.fn(),
    writeFlash: vi.fn(), flashMd5sum: vi.fn(), terminal: vi.fn(),
  },
}));

vi.mock("esptool-js", () => ({
  Transport: class {
    baudrate = 115200;
    constructor(port: SerialPort) { transportCalls.select(port); }
    connect(baud?: number, ...args: unknown[]) {
      this.baudrate = baud ?? 115200;
      return transportCalls.connect(baud, ...args);
    }
    disconnect = transportCalls.disconnect;
    setSignals = transportCalls.setSignals;
    async changeBaudrate(baud: number) { await this.connect(baud); return true; }
  },
  ESPLoader: class {
    private transport: MockTransport;
    private baudrate: number;
    constructor(options: { terminal: { writeLine: (line: string) => void }; transport: MockTransport; baudrate: number }) {
      loaderCalls.terminal(options.terminal);
      this.transport = options.transport;
      this.baudrate = options.baudrate;
    }
    chip = { CHIP_NAME: "ESP32" };
    IS_STUB = true;
    async main(mode: string) {
      await loaderCalls.main(mode);
      await this.connect(mode);
      if (this.baudrate !== this.transport.baudrate) await this.changeBaud();
    }
    async connect(mode: string) {
      await this.transport.connect();
      await this._connectAttempt(mode, mode === "default_reset" ? { reset() {} } : null);
    }
    _connectAttempt(...args: unknown[]) { return loaderCalls.connectAttempt(...args); }
    changeBaud() { return loaderCalls.changeBaud(this.transport, this.baudrate, (mode: string) => this.connect(mode)); }
    detectFlashSize = loaderCalls.detectFlashSize;
    flashSizeBytes = loaderCalls.flashSizeBytes;
    writeFlash = loaderCalls.writeFlash;
    flashMd5sum = loaderCalls.flashMd5sum;
  },
  decodeBase64Data: (value: string) => Uint8Array.from(Buffer.from(value, "base64")),
}));

let port: SerialPort;
const firmware = [{ address: 0x10000, data: "bnVsbA==", md5: "37a6259cc0c1dae299a7866489dff0bd" }];

beforeEach(() => {
  vi.resetAllMocks();
  port = {} as SerialPort;
  transportCalls.disconnect.mockResolvedValue(undefined);
  loaderCalls.changeBaud.mockImplementation((transport, baud) => { transport.baudrate = baud; });
  loaderCalls.connectAttempt.mockResolvedValue("success");
  loaderCalls.detectFlashSize.mockResolvedValue("4MB");
  loaderCalls.flashSizeBytes.mockReturnValue(4 * 1024 * 1024);
  loaderCalls.flashMd5sum.mockResolvedValueOnce("0".repeat(32)).mockResolvedValue(firmware[0].md5);
});

test("chỉ một phiên được giữ cùng cổng USB và có thể nhận lại sau khi đóng", () => {
  const release = claimSerialPort(port);
  expect(() => claimSerialPort(port)).toThrow("Cổng USB đang được sử dụng");
  release();
  expect(() => claimSerialPort(port)()).not.toThrow();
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
    eraseAll: false, fileArray: [expect.objectContaining({ address: 0x10000, data: Uint8Array.from([110, 117, 108, 108]) })],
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

test("nạp ngay khi BOOT/RST đưa bo vào bootloader, dù chưa hết thời gian chờ", async () => {
  vi.useFakeTimers();
  try {
    loaderCalls.connectAttempt.mockResolvedValue("no reply");
    let ready!: () => void;
    const waitingForBoot = new Promise<void>((resolve) => { ready = resolve; });
    const waiting = vi.fn(() => ready());
    const synced = vi.fn();
    const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
      signal: new AbortController().signal, waiting, ready: synced,
    });
    await waitingForBoot;
    expect(transportCalls.connect).toHaveBeenCalledOnce();
    expect(loaderCalls.main).toHaveBeenCalledWith("default_reset");
    expect(waiting).toHaveBeenCalledWith(10);
    expect(synced).not.toHaveBeenCalled();
    expect(transportCalls.setSignals).not.toHaveBeenCalled();
    expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
    loaderCalls.connectAttempt.mockResolvedValue("success");
    await vi.advanceTimersByTimeAsync(150);
    await attempt;
    expect(synced).toHaveBeenCalledOnce();
    expect(synced).toHaveBeenCalledBefore(loaderCalls.writeFlash);
    expect(loaderCalls.writeFlash).toHaveBeenCalledOnce();
    expect(loaderCalls.changeBaud).not.toHaveBeenCalled();
    expect(loaderCalls.flashMd5sum).toHaveBeenCalledWith(0x10000, 4);
    expect(transportCalls.setSignals.mock.calls).toEqual([[false, true], [false, false]]);
    expect(transportCalls.disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("ngắt phiên khi đang chờ BOOT/RST giải phóng cổng và không ghi flash", async () => {
  loaderCalls.connectAttempt.mockResolvedValue("no reply");
  const controller = new AbortController();
  const waiting = Promise.withResolvers<void>();
  const ready = vi.fn();
  const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
    signal: controller.signal, waiting: () => waiting.resolve(), ready,
  });
  await waiting.promise;
  controller.abort();
  await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
  expect(ready).not.toHaveBeenCalled();
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
  expect(transportCalls.disconnect).toHaveBeenCalledOnce();
});

test("hết thời gian chờ bootloader thì giải phóng cổng", async () => {
  vi.useFakeTimers();
  try {
    loaderCalls.connectAttempt.mockResolvedValue("no reply");
    const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
      signal: new AbortController().signal, waiting: vi.fn(), ready: vi.fn(),
    });
    const failure = expect(attempt).rejects.toThrow("Chưa nhận được bootloader");
    await vi.advanceTimersByTimeAsync(10_000);
    await failure;
    expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
    expect(transportCalls.disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("chỉ ghi vùng thay đổi và xác minh lại vùng vừa ghi", async () => {
  const bootloader = { ...firmware[0], address: 0x1000 };
  loaderCalls.flashMd5sum.mockReset()
    .mockResolvedValueOnce(bootloader.md5)
    .mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce(firmware[0].md5);
  await expect(flashEspIdf(port, "esp32-devkit-v1", [bootloader, ...firmware], vi.fn(), vi.fn())).resolves.toBe(1);
  expect(loaderCalls.writeFlash).toHaveBeenCalledWith(expect.objectContaining({
    fileArray: [expect.objectContaining({ address: 0x10000 })],
  }));
  expect(loaderCalls.flashMd5sum.mock.calls).toEqual([[0x1000, 4], [0x10000, 4], [0x10000, 4]]);
});

test("bỏ qua thao tác ghi khi firmware trên bo đã khớp", async () => {
  loaderCalls.flashMd5sum.mockReset().mockResolvedValue(firmware[0].md5);
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn())).resolves.toBe(0);
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();
  expect(loaderCalls.changeBaud).not.toHaveBeenCalled();
  expect(transportCalls.setSignals.mock.calls).toEqual([[false, true], [false, false]]);
});

test("nạp ở 921600 baud và nhả các đường reset trước và sau khi mở lại cổng", async () => {
  loaderCalls.changeBaud.mockImplementation((transport, baud) => transport.changeBaudrate(baud));
  const waiting = vi.fn();
  const speed = vi.fn();
  const beforeWrite = vi.fn();
  const attempt = flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
    signal: new AbortController().signal, waiting, ready: vi.fn(), speed, beforeWrite,
  });
  await expect(attempt).resolves.toBe(1);
  expect(transportCalls.connect.mock.calls.map(([baud]) => baud ?? 115200)).toEqual([115200, 921600]);
  expect(transportCalls.setSignals.mock.calls.slice(0, 2)).toEqual([[false, false], [false, false]]);
  expect(waiting).not.toHaveBeenCalled();
  expect(speed).toHaveBeenCalledWith(921600, 4);
  expect(beforeWrite).toHaveBeenCalledBefore(loaderCalls.writeFlash);
});

test("thử lại lần lượt ở 460800, 230400 và 115200 baud khi tốc độ nhanh mất phản hồi", async () => {
  const dropped = new Error("Serial data stream stopped: Possible serial noise or corruption.");
  loaderCalls.writeFlash.mockRejectedValueOnce(dropped).mockRejectedValueOnce(dropped).mockRejectedValueOnce(dropped);
  const options = { signal: new AbortController().signal, waiting: vi.fn(), ready: vi.fn(), speed: vi.fn(), fallback: vi.fn() };
  loaderCalls.flashMd5sum.mockReset().mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce("0".repeat(32)).mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce("0".repeat(32)).mockResolvedValue(firmware[0].md5);
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), options)).resolves.toBe(1);
  expect(options.speed.mock.calls).toEqual([[921600, 4], [460800, 4], [230400, 4], [115200, 4]]);
  expect(options.fallback.mock.calls).toEqual([[921600, 460800], [460800, 230400], [230400, 115200]]);
  expect(loaderCalls.changeBaud).toHaveBeenCalledTimes(3);
});

test("tự nạp ở 115200 baud nếu kết nối lại được sau khi đổi tốc độ thất bại", async () => {
  port = { setSignals: vi.fn() } as unknown as SerialPort;
  loaderCalls.connectAttempt.mockResolvedValueOnce("success").mockResolvedValueOnce("no reply").mockResolvedValue("success");
  loaderCalls.changeBaud.mockImplementationOnce(async (transport, baud, reconnect) => {
    await transport.changeBaudrate(baud);
    await reconnect("default_reset");
  });
  loaderCalls.flashMd5sum.mockResolvedValueOnce("0".repeat(32));
  const options = { signal: new AbortController().signal, waiting: vi.fn(), ready: vi.fn(), speed: vi.fn() };
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), options)).resolves.toBe(1);
  expect(options.waiting).not.toHaveBeenCalled();
  expect(options.ready).toHaveBeenCalledOnce();
  expect(transportCalls.connect.mock.calls.map(([baud]) => baud ?? 115200)).toEqual([115200, 921600, 115200]);
  expect(loaderCalls.connectAttempt).toHaveBeenLastCalledWith("default_reset", expect.objectContaining({ reset: expect.any(Function) }));
  expect(options.speed).toHaveBeenCalledExactlyOnceWith(115200, 4);
});

test("dừng nhanh khi không kết nối lại được và giữ 115200 baud cho lần nạp lại", async () => {
  loaderCalls.connectAttempt.mockResolvedValueOnce("success").mockResolvedValueOnce("no reply").mockResolvedValue("success");
  loaderCalls.changeBaud.mockImplementationOnce((_transport, _baud, reconnect) => reconnect("default_reset"));
  const options = { signal: new AbortController().signal, waiting: vi.fn(), ready: vi.fn(), speed: vi.fn() };
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), options))
    .rejects.toThrow("Bấm Nạp lại với nút BOOT");
  expect(options.waiting).not.toHaveBeenCalled();
  expect(options.ready).toHaveBeenCalledOnce();
  expect(loaderCalls.writeFlash).not.toHaveBeenCalled();

  loaderCalls.flashMd5sum.mockReset().mockResolvedValueOnce("0".repeat(32)).mockResolvedValue(firmware[0].md5);
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), options)).resolves.toBe(1);
  expect(loaderCalls.changeBaud).toHaveBeenCalledOnce();
  expect(options.speed).toHaveBeenCalledExactlyOnceWith(115200, 4);
});

test("DTR/RTS đưa bo vào bootloader thành công thì không hiện hướng dẫn thủ công", async () => {
  port = { setSignals: vi.fn() } as unknown as SerialPort;
  loaderCalls.connectAttempt.mockResolvedValueOnce("no reply");
  const waiting = vi.fn();
  await expect(flashEspIdf(port, "esp32-devkit-v1", firmware, vi.fn(), vi.fn(), {
    signal: new AbortController().signal, waiting, ready: vi.fn(),
  })).resolves.toBe(1);
  expect(waiting).not.toHaveBeenCalled();
  expect(loaderCalls.connectAttempt).toHaveBeenCalledWith("default_reset", expect.objectContaining({ reset: expect.any(Function) }));
});

test("chỉ ghi lại các đoạn app khác nhau và xác minh cả app", async () => {
  loaderCalls.connectAttempt.mockResolvedValue("success");
  const block = flashCompareChunkSize;
  const image = {
    ...firmware[0], data: Buffer.alloc(3 * block + 1).toString("base64"),
    chunkMd5: ["1".repeat(32), "2".repeat(32), "3".repeat(32), "4".repeat(32)],
  };
  loaderCalls.flashMd5sum.mockReset()
    .mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce(image.chunkMd5[0])
    .mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce("0".repeat(32))
    .mockResolvedValueOnce(image.chunkMd5[3])
    .mockResolvedValueOnce(image.md5);
  await expect(flashEspIdf(port, "esp32-devkit-v1", [image], vi.fn(), vi.fn())).resolves.toBe(1);
  expect(loaderCalls.writeFlash.mock.calls[0][0].fileArray).toEqual([
    { address: image.address + block, data: new Uint8Array(2 * block) },
  ]);
  expect(loaderCalls.flashMd5sum.mock.calls).toEqual([
    [image.address, 3 * block + 4], [image.address, block], [image.address + block, block],
    [image.address + 2 * block, block], [image.address + 3 * block, 4], [image.address, 3 * block + 4],
  ]);
});
