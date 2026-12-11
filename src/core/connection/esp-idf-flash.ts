import type { Before, FlashSizeValues, ResetStrategy, SerialOptions } from "esptool-js";
import { idfTargets } from "@/configs/compiler.config";
import { flashCompareChunkSize, type Esp32Board, type FirmwareImage } from "@/types/compiler.types";

export class EspIdfBootloaderError extends Error {}

const bootWaitMs = 10_000;
const initialSyncMs = 150;
const flashSectorSize = 4096;
const romBaud = 115200;
const flashBauds = [921600, 460800, 230400, romBaud] as const;
const preferredBaud = new WeakMap<SerialPort, number>();
const manualPorts = new WeakSet<SerialPort>();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
class FlashLinkError extends Error {}
class BaudChangeError extends FlashLinkError {}

type FlashOptions = {
  signal: AbortSignal;
  waiting: (seconds: number) => void;
  ready: () => void;
  beforeWrite?: () => void;
  speed?: (baud: number, bytes: number) => void;
  fallback?: (failedBaud: number, nextBaud: number) => void;
  timing?: (stage: "Bootloader Connect" | "Flash" | "Verify", duration: number) => void;
};

export async function flashEspIdf(
  port: SerialPort, board: Esp32Board, images: FirmwareImage[],
  log: ((line: string) => void) | undefined, progress: (percent: number) => void, options?: FlashOptions,
) {
  const { ESPLoader, Transport, decodeBase64Data } = await import("esptool-js");
  const initialBaud = preferredBaud.get(port) ?? flashBauds[0];
  let bootConfirmed = false;
  const files = images.map(({ address, data, md5, chunkMd5 }) => {
    const bytes = decodeBase64Data(data);
    return { address, data: bytes, md5, chunkMd5, size: Math.ceil(bytes.length / 4) * 4 };
  });
  let lastPercent = -1;
  function report(percent: number) {
    if (percent > lastPercent) {
      lastPercent = percent;
      progress(percent);
    }
  }

  let baud: number = initialBaud;
  for (;;) {
    options?.signal.throwIfAborted();
    try {
      return await attempt(baud);
    } catch (error) {
      options?.signal.throwIfAborted();
      if (!(error instanceof FlashLinkError) || baud === romBaud) throw error;
      // Lower high baud rates would still reopen the port that just lost the bootloader.
      const next = error instanceof BaudChangeError ? romBaud : flashBauds.find((rate) => rate < baud) ?? romBaud;
      preferredBaud.set(port, next);
      options?.fallback?.(baud, next);
      baud = next;
    }
  }

  async function attempt(baud: number) {
    let bootDeadline: number | undefined;
    const checkBootDeadline = () => {
      options?.signal.throwIfAborted();
      if (bootDeadline !== undefined && performance.now() >= bootDeadline) {
        throw new Error("Bootloader sync timeout");
      }
    };
    const transport = new class extends Transport {
      override async read(timeout: number) {
        checkBootDeadline();
        if (bootDeadline !== undefined) {
          timeout = Math.min(timeout, Math.ceil(bootDeadline - performance.now()));
        }
        return super.read(timeout);
      }

      override async changeBaudrate(rate: number, serialOptions?: SerialOptions) {
        options?.signal.throwIfAborted();
        // Release the reset lines before closing the handle, and keep them released on reopen.
        await this.setSignals(false, false);
        const reopened = await super.changeBaudrate(rate, serialOptions);
        if (reopened) await this.setSignals(false, false);
        options?.signal.throwIfAborted();
        return reopened;
      }
    }(port);
    let bootMode: string | undefined;
    let sawDownloadMode = false;
    let previousBootMessage: string | undefined;
    const writeLog = (line: string) => {
      const boot = /^Debug: bootMode:(0x[0-9a-f]+) downloadMode:(true|false)/i.exec(line);
      if (boot) {
        bootMode = boot[1].toLowerCase();
        sawDownloadMode ||= boot[2] === "true";
        const message = `Boot ESP32 · ${bootMode} · ${boot[2] === "true" ? "đang chờ nạp" : "khởi động từ flash"}\n`;
        if (message !== previousBootMessage) log?.(message);
        previousBootMessage = message;
      } else if (!line.startsWith("Debug:")) {
        log?.(line);
      }
    };
    const loader = new class extends ESPLoader {
      private changing = false;

      override async connect(mode?: Before, attempts?: number, detecting?: boolean) {
        // Let the caller retry at the next baud instead of esptool jumping directly to 115200.
        if (this.changing) throw new FlashLinkError("ESP32 mất phản hồi sau khi đổi tốc độ USB.");
        return super.connect(mode, attempts, detecting);
      }

      override async changeBaud() {
        // Keep the verified bootloader session at ROM speed until a write is needed.
      }

      override async sync() {
        checkBootDeadline();
        return super.sync();
      }

      async enableWriteSpeed() {
        // Closing a Web Serial handle can reset a board that needed manual BOOT.
        if (baud === romBaud || manualPorts.has(port) || this.secureDownloadMode) return;
        this.changing = true;
        try {
          await super.changeBaud();
        } catch (error) {
          options?.signal.throwIfAborted();
          throw new BaudChangeError(`Không đồng bộ được USB ở ${baud} baud.`, { cause: error });
        } finally {
          this.changing = false;
        }
      }

      override async _connectAttempt(mode: string | undefined, resetStrategy: ResetStrategy | null) {
        if (!options) return super._connectAttempt(mode, resetStrategy);
        const sync = async (strategy: ResetStrategy | null) => {
          options.signal.throwIfAborted();
          const result = await super._connectAttempt(strategy ? mode : "no_reset", strategy);
          options.signal.throwIfAborted();
          if (result !== "success") return false;
          if (!bootConfirmed) {
            bootConfirmed = true;
            options.ready();
          }
          return true;
        };
        bootDeadline = performance.now() + initialSyncMs;
        try {
          if (await sync(null)) return "success";
        } finally {
          bootDeadline = undefined;
        }
        if (resetStrategy && !manualPorts.has(port) && typeof port.setSignals === "function") {
          if (await sync(resetStrategy)) return "success";
        }
        if (bootConfirmed) {
          manualPorts.add(port);
          throw new EspIdfBootloaderError("ESP32 mất kết nối USB. Bấm Nạp lại với nút BOOT để nạp ở 115200 baud.");
        }
        if (bootMode === "0x13") manualPorts.add(port);
        const deadline = performance.now() + bootWaitMs;
        bootDeadline = deadline;
        try {
          options.waiting(bootWaitMs / 1000);
          while (performance.now() < deadline) {
            if (await sync(null)) {
              manualPorts.add(port);
              return "success";
            }
            // Yield if the serial driver fails immediately instead of waiting for a reply.
            await sleep(Math.min(25, Math.max(0, deadline - performance.now())));
          }
        } finally {
          bootDeadline = undefined;
        }
        options.signal.throwIfAborted();
        throw new Error("Failed to connect with the device");
      }
    }({
      transport,
      romBaudrate: romBaud,
      baudrate: baud,
      debugLogging: true,
      terminal: { clean() {}, write: writeLog, writeLine: (line) => writeLog(line + "\n") },
    });
    const reset = async () => {
      await transport.setSignals(false, true);
      await sleep(100);
      await transport.setSignals(false, false);
    };

    try {
      const connectStarted = performance.now();
      let connectMs: number;
      try {
        await loader.main("default_reset");
      } catch (error) {
        options?.timing?.("Bootloader Connect", performance.now() - connectStarted);
        const message = error instanceof Error ? error.message : String(error);
        log?.(message + "\n");
        if (message !== "Failed to connect with the device") throw error;
        if (sawDownloadMode) {
          throw new EspIdfBootloaderError("ESP32 đã vào bootloader nhưng chưa trả lời lệnh đồng bộ. Kiểm tra đường USB–UART.");
        }
        if (bootMode === "0x13") {
          throw new EspIdfBootloaderError(options
            ? "ESP32 vẫn khởi động từ flash (0x13). Bấm Nạp lại với nút BOOT, giữ BOOT trong lúc bấm và thả EN/RST, rồi mới thả BOOT."
            : "ESP32 khởi động từ flash (0x13). Kiểm tra GPIO0 và mạch tự reset khi nhả EN.");
        }
        throw new EspIdfBootloaderError(options
          ? "Chưa nhận được bootloader. Bấm Nạp lại với nút BOOT và làm theo hướng dẫn trong nhật ký."
          : "Chưa vào được bootloader tự động. Kiểm tra mạch DTR/RTS của bo.");
      } finally {
        connectMs = performance.now() - connectStarted;
      }
      const chip = loader.chip.CHIP_NAME.replaceAll("-", "").toLowerCase();
      if (chip !== idfTargets[board]) {
        await reset();
        throw new Error(`Bo USB là ${loader.chip.CHIP_NAME}. Hãy chọn đúng cấu hình bo của dự án.`);
      }
      options?.signal.throwIfAborted();
      const verifyStarted = performance.now();
      const size = await loader.detectFlashSize();
      const capacity = size ? loader.flashSizeBytes(size as FlashSizeValues) : 0;
      if (!capacity || !files.length || files.some(({ address, size }) => address + size > capacity)) {
        await reset();
        throw new Error("Không xác minh được dung lượng flash phù hợp cho firmware này.");
      }
      // Rewriting a sector may erase bytes from another image in the same sector.
      const sorted = files.toSorted((a, b) => a.address - b.address);
      const independent = sorted.every((file, i) => i === 0 ||
        Math.ceil((sorted[i - 1].address + sorted[i - 1].size) / flashSectorSize) <= Math.floor(file.address / flashSectorSize));
      const flashHash = async (address: number, size: number) => (await loader.flashMd5sum(address, size)).toLowerCase();
      const changed: typeof files = [];
      const writes: { address: number; data: Uint8Array }[] = [];
      for (const file of files) {
        options?.signal.throwIfAborted();
        if (independent && (await flashHash(file.address, file.size)) === file.md5) continue;
        changed.push(file);
        const { address, data, size, chunkMd5 } = file;
        if (!independent || !loader.IS_STUB || address % flashSectorSize !== 0 ||
          chunkMd5?.length !== Math.ceil(size / flashCompareChunkSize)) {
          writes.push({ address, data });
          continue;
        }
        const ranges: { start: number; end: number }[] = [];
        for (const [index, md5] of chunkMd5.entries()) {
          options?.signal.throwIfAborted();
          const start = index * flashCompareChunkSize;
          const end = Math.min(size, start + flashCompareChunkSize);
          if (await flashHash(address + start, end - start) === md5) continue;
          const previous = ranges.at(-1);
          if (previous?.end === start) previous.end = end;
          else ranges.push({ start, end });
        }
        if (!ranges.length) writes.push({ address, data });
        else for (const { start, end } of ranges) {
          writes.push({ address: address + start, data: data.subarray(start, end) });
        }
      }
      const preflightMs = performance.now() - verifyStarted;
      options?.signal.throwIfAborted();
      options?.beforeWrite?.();
      if (!changed.length) {
        options?.timing?.("Bootloader Connect", connectMs);
        options?.timing?.("Flash", 0);
        options?.timing?.("Verify", preflightMs);
        await reset();
        return 0;
      }
      const changeStarted = performance.now();
      try {
        await loader.enableWriteSpeed();
      } finally {
        options?.timing?.("Bootloader Connect", connectMs + performance.now() - changeStarted);
      }
      options?.signal.throwIfAborted();
      options?.beforeWrite?.();
      let total = 0;
      const offsets = writes.map(({ data }) => {
        const offset = total;
        total += data.length;
        return offset;
      });
      options?.speed?.(transport.baudrate, total);
      report(0);
      const flashStarted = performance.now();
      try {
        await loader.writeFlash({
          fileArray: writes, flashSize: "keep", flashFreq: "keep", flashMode: "keep", eraseAll: false, compress: true,
          reportProgress(index, written, length) {
            const percent = Math.min(99, Math.round(100 * (offsets[index] + writes[index].data.length * written / length) / total));
            report(percent);
          },
        });
      } finally { options?.timing?.("Flash", performance.now() - flashStarted); }
      const checksumStarted = performance.now();
      try {
        for (const { address, size, md5 } of changed) {
          options?.signal.throwIfAborted();
          if (await flashHash(address, size) !== md5) {
            const message = `Dữ liệu flash sai tại 0x${address.toString(16)}.`;
            throw transport.baudrate > romBaud ? new FlashLinkError(message) : new Error(message);
          }
        }
      } finally { options?.timing?.("Verify", preflightMs + performance.now() - checksumStarted); }
      await reset();
      return changed.length;
    } catch (error) {
      if (error instanceof Error && transport.baudrate > romBaud &&
        (error.name === "NetworkError" || error.name === "TimeoutError" ||
          /^(Serial data stream stopped|No serial data received|Invalid head of packet|Invalid SLIP escape|invalid response)/.test(error.message))) {
        throw new FlashLinkError(`Mất phản hồi ở ${baud} baud.`, { cause: error });
      }
      throw error;
    } finally {
      await transport.disconnect().catch(() => {});
    }
  }
}
