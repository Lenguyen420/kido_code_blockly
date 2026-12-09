import type { FlashSizeValues, SerialOptions } from "esptool-js";
import { idfTargets } from "@/configs/compiler.config";
import type { Esp32Board, FirmwareImage } from "@/types/compiler.types";

export class EspIdfBootloaderError extends Error {}

const bootWaitMs = 15_000;

type ManualBoot = {
  signal: AbortSignal;
  waiting: (seconds: number) => void;
  beforeSync: () => void;
};

function waitForBootAction(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, bootWaitMs);
    const abort = () => {
      clearTimeout(timeout);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function flashEspIdf(
  port: SerialPort, board: Esp32Board, firmware: FirmwareImage[],
  log: ((line: string) => void) | undefined, progress: (percent: number) => void, manualBoot?: ManualBoot,
) {
  const { ESPLoader, Transport, decodeBase64Data } = await import("esptool-js");
  let prompted = false;
  const transport = manualBoot ? new class extends Transport {
    override async connect(baud?: number, options?: SerialOptions) {
      manualBoot.signal.throwIfAborted();
      await super.connect(baud, options);
      if (!prompted) {
        prompted = true;
        manualBoot.waiting(bootWaitMs / 1000);
        await waitForBootAction(manualBoot.signal);
      }
      manualBoot.signal.throwIfAborted();
      manualBoot.beforeSync();
    }
  }(port) : new Transport(port);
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
  const loader = new ESPLoader({
    transport,
    baudrate: 115200,
    debugLogging: true,
    terminal: { clean() {}, write: writeLog, writeLine: (line) => writeLog(line + "\n") },
  });
  const reset = async () => {
    await transport.setSignals(false, true);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await transport.setSignals(false, false);
  };

  try {
    try {
      await loader.main(manualBoot ? "no_reset" : "default_reset");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log?.(message + "\n");
      if (message !== "Failed to connect with the device") throw error;
      if (sawDownloadMode) {
        throw new EspIdfBootloaderError("ESP32 đã vào bootloader nhưng chưa trả lời lệnh đồng bộ. Kiểm tra đường USB–UART.");
      }
      if (bootMode === "0x13") {
        throw new EspIdfBootloaderError(manualBoot
          ? "ESP32 vẫn khởi động từ flash (0x13). Bấm Nạp lại với nút BOOT, giữ BOOT trong lúc bấm và thả EN/RST, rồi mới thả BOOT."
          : "ESP32 khởi động từ flash (0x13). Kiểm tra GPIO0 và mạch tự reset khi nhả EN.");
      }
      throw new EspIdfBootloaderError(manualBoot
        ? "Chưa nhận được bootloader. Bấm Nạp lại với nút BOOT và làm theo hướng dẫn trong nhật ký."
        : "Chưa vào được bootloader tự động. Kiểm tra mạch DTR/RTS của bo.");
    }
    const chip = loader.chip.CHIP_NAME.replaceAll("-", "").toLowerCase();
    if (chip !== idfTargets[board]) {
      await reset();
      throw new Error(`Bo USB là ${loader.chip.CHIP_NAME}. Hãy chọn đúng cấu hình bo của dự án.`);
    }
    const files = firmware.map(({ address, data }) => ({ address, data: decodeBase64Data(data) }));
    const size = await loader.detectFlashSize();
    const capacity = size ? loader.flashSizeBytes(size as FlashSizeValues) : 0;
    if (!capacity || !files.length || files.some(({ address, data }) => address + data.length > capacity)) {
      await reset();
      throw new Error("Không xác minh được dung lượng flash phù hợp cho firmware này.");
    }
    manualBoot?.signal.throwIfAborted();
    let total = 0;
    const offsets = files.map(({ data }) => {
      const offset = total;
      total += data.length;
      return offset;
    });
    let lastPercent = 0;
    progress(lastPercent);
    await loader.writeFlash({
      fileArray: files, flashSize: "keep", flashFreq: "keep", flashMode: "keep", eraseAll: false, compress: true,
      reportProgress(index, written, length) {
        const percent = Math.min(99, Math.round(100 * (offsets[index] + files[index].data.length * written / length) / total));
        if (percent > lastPercent) {
          lastPercent = percent;
          progress(percent);
        }
      },
    });
    for (const [index, { address, md5 }] of firmware.entries()) {
      const size = Math.ceil(files[index].data.length / 4) * 4;
      const actual = await loader.flashMd5sum(address, size);
      if (actual.toLowerCase() !== md5) throw new Error(`Dữ liệu flash sai tại 0x${address.toString(16)}.`);
    }
    await reset();
  } finally {
    await transport.disconnect().catch(() => {});
  }
}
