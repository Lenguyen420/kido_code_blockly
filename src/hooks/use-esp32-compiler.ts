import { isYolobit } from "@/core/boards/yolobit";
import { useEffect, useRef, useState } from "react";
import type { BoardId } from "@/types/studio";
import type { Program } from "@/core/ir/program";
import { compilerLabels, defaultCompiler } from "@/configs/compiler.config";
import { serialError } from "@/core/connection/web-serial";
import { firmwareCompilerClient, withCompilerLock } from "@/services/compiler/browser/compiler-client";
import { EspIdfBootloaderError, FirmwareDevice } from "@/services/device/firmware-device.service";
import type { BuildRequest, Esp32Compiler, FirmwareImage } from "@/types/compiler.types";
import type { BleOtaOptions } from "@/core/connection/ble-ota";
import { rememberOtaImage } from "@/core/connection/ble-ota-delta";
import type { FlashProgress, LogActivity } from "@/types/activity";

type Operation = "connect" | "flash" | "configure";
const compilerPreference = "kido.esp32-compiler";
const secondsFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
type BluetoothUpload = (firmware: FirmwareImage[], options: BleOtaOptions) => Promise<void | "unchanged">;
type PrepareProvisioning = (signal: AbortSignal) => Promise<(port: SerialPort | undefined) => Promise<void>>;

function initialCompiler(): Esp32Compiler {
  try {
    if (localStorage.getItem(compilerPreference) === "platformio") return "platformio";
  } catch {}
  return defaultCompiler;
}

export function useEsp32Compiler(board: BoardId, log: LogActivity, logInfo: (text: string) => void) {
  const [compiler, setCompiler] = useState(initialCompiler);
  const [connected, setConnected] = useState<SerialPort | null>(null);
  const [busy, setBusy] = useState<Operation>();
  const [bootNotice, setBootNotice] = useState("");
  const [progress, setProgress] = useState<FlashProgress>();
  const [retry, setRetry] = useState(false);
  const [pendingConfig, setPendingConfig] = useState<"bluetooth" | "usb">();
  const [monitoring, setMonitoring] = useState(false);
  const port = useRef<SerialPort | null>(null);
  const device = useRef<FirmwareDevice | null>(null);
  const active = useRef<AbortController | null>(null);
  const bluetoothFlash = useRef(false);

  useEffect(() => {
    if (!isYolobit(board)) logInfo(`Trình biên dịch: ${compilerLabels[compiler]}`);
  }, [board, compiler, logInfo]);

  useEffect(() => {
    const session = new FirmwareDevice({
      status(status, error) {
        if (device.current !== session) return;
        setMonitoring(status !== "disconnected");
        if (status === "connected") log("Đã mở Serial Monitor ở 115200 baud.", "Success");
        if (status === "disconnected") log(error ?? "Đã đóng Serial Monitor.", error ? "Error" : "Info");
      },
      traffic(direction, text) {
        if (device.current === session) log(`Serial · ${direction}  ${text.slice(-4096)}`);
      },
    });
    device.current = session;
    return () => {
      device.current = null;
      void session.closeMonitor();
    };
  }, [log]);

  useEffect(() => {
    if (!connected) return;
    const lost = () => {
      if (!bluetoothFlash.current) active.current?.abort();
      port.current = null;
      setConnected(null);
      setRetry(false);
      log("Đã mất kết nối USB nạp firmware.", "Error");
    };
    connected.addEventListener("disconnect", lost);
    return () => connected.removeEventListener("disconnect", lost);
  }, [connected, log]);

  useEffect(() => () => { active.current?.abort(); }, []);

  function select(next: Esp32Compiler) {
    if (active.current) return;
    setRetry(false);
    setCompiler(next);
    try { localStorage.setItem(compilerPreference, next); } catch {}
  }

  async function choosePort(session: FirmwareDevice, signal: AbortSignal) {
    const selected = await session.choosePort();
    signal.throwIfAborted();
    port.current = selected;
    setConnected(selected);
    return selected;
  }

  async function connect() {
    const session = device.current;
    if (active.current || port.current || isYolobit(board) || !session) return;
    const operation = new AbortController();
    active.current = operation;
    setBusy("connect");
    try {
      await choosePort(session, operation.signal);
      log("Đã chọn cổng USB nạp firmware.", "Success");
    } catch (error) {
      if (!operation.signal.aborted) log(serialError(error), "Error");
    } finally {
      active.current = null;
      setBusy(undefined);
    }
  }

  async function disconnect() {
    if (active.current) return;
    active.current = new AbortController();
    setBusy("connect");
    try {
      await device.current?.closeMonitor();
      port.current = null;
      setConnected(null);
      setRetry(false);
      log("Đã ngắt kết nối cổng USB nạp firmware.");
    } finally {
      active.current = null;
      setBusy(undefined);
    }
  }

  async function toggleMonitor() {
    const session = device.current;
    if (!session || active.current) return;
    const operation = new AbortController();
    active.current = operation;
    setBusy("connect");
    try {
      if (monitoring) await session.closeMonitor();
      else {
        const selected = port.current ?? await session.choosePort();
        operation.signal.throwIfAborted();
        await session.openMonitor(selected);
      }
    } catch (error) {
      log(serialError(error), "Error");
    } finally {
      active.current = null;
      setBusy(undefined);
    }
  }

  async function afterFlash(provision: Awaited<ReturnType<PrepareProvisioning>> | undefined, selected?: SerialPort) {
    if (!provision) return;
    setBusy("configure");
    setProgress(undefined);
    const started = performance.now();
    try {
      await provision(selected);
      logInfo(`Ichi provisioning · ${secondsFormat.format((performance.now() - started) / 1000)} giây`);
    } catch (error) {
      setPendingConfig(selected ? "usb" : "bluetooth");
      log("Firmware đã nạp. Chọn Thử lại cấu hình IoT để gửi lại Wi-Fi và Device Token mà không nạp lại firmware.", "Warning");
      throw error;
    }
  }

  async function retryConfig(prepare: PrepareProvisioning) {
    const session = device.current;
    if (!pendingConfig || active.current || !session) return;
    const operation = new AbortController();
    active.current = operation;
    bluetoothFlash.current = pendingConfig === "bluetooth";
    setBusy("configure");
    try {
      const selected = pendingConfig === "usb" ? port.current ?? await choosePort(session, operation.signal) : undefined;
      await withCompilerLock(async () => {
        if (selected) await session.closeMonitor();
        operation.signal.throwIfAborted();
        const provision = await prepare(operation.signal);
        await provision(selected);
        setPendingConfig(undefined);
      });
    } catch (error) {
      if (!operation.signal.aborted) log(error instanceof Error ? error.message : "Không thể gửi cấu hình Ichi IoT.", "Error");
    } finally {
      active.current = null;
      bluetoothFlash.current = false;
      setBusy(undefined);
    }
  }

  async function flash(program: () => Program, uploadBluetooth?: BluetoothUpload, releaseLiveUsb?: () => Promise<SerialPort>,
    prepareProvisioning?: PrepareProvisioning) {
    const session = device.current;
    if (active.current || isYolobit(board) || !session) return;
    const started = performance.now();
    const operation = new AbortController();
    active.current = operation;
    bluetoothFlash.current = !!uploadBluetooth;
    setPendingConfig(undefined);
    setBusy("flash");
    setRetry(false);
    const timing = (stage: string, ms: number, note = "") => {
      const duration = ms < 1000 && stage !== "Total Time"
        ? `${secondsFormat.format(ms)} ms`
        : `${secondsFormat.format(ms / 1000)} giây`;
      logInfo(`${stage} · ${duration}${note ? " · " + note : ""}`);
    };
    const snapshot = (): BuildRequest => ({ board, compiler, program: program() });
    let attemptedFlash = false;
    let closePairingLog: (() => Promise<void>) | undefined;
    try {
      const generated = performance.now();
      const request = snapshot();
      timing("Blockly", performance.now() - generated);
      const key = JSON.stringify(request);
      const selected = uploadBluetooth ? undefined : releaseLiveUsb ? await releaseLiveUsb() : port.current ?? await choosePort(session, operation.signal);
      if (releaseLiveUsb && selected) {
        operation.signal.throwIfAborted();
        port.current = selected;
        setConnected(selected);
      }
      await withCompilerLock(async () => {
        const assertCurrentProgram = () => {
          if (JSON.stringify(snapshot()) !== key) {
            throw new Error("Blockly đã thay đổi. Bấm Nạp chương trình để tạo firmware mới.");
          }
        };
        assertCurrentProgram();
        operation.signal.throwIfAborted();
        const signal = operation.signal;
        const provision = await prepareProvisioning?.(signal);
        logInfo("Đã gửi yêu cầu biên dịch. Đang chờ máy chủ xử lý trước khi nạp vào bo…");
        const firmware = await firmwareCompilerClient.build(request, signal, ({ text, level }) => log(text, level), (event) => {
          timing(event.stage, event.ms, event.cache === "hit" ? "dùng lại firmware" : event.cache === "miss" ? "chưa có firmware" : "");
          if (event.stage === "Cache Lookup" && event.cache !== "hit") logInfo(`Đang biên dịch bằng ${compilerLabels[compiler]}…`);
        });
        signal.throwIfAborted();
        assertCurrentProgram();
        if (uploadBluetooth) {
          const result = await uploadBluetooth(firmware, {
            signal, timing, log: logInfo, provisionAfterBoot: !!provision,
            progress: (percent) => setProgress({ percent, time: new Date() }),
            async openPairingLog(pairingSignal) {
              await closePairingLog?.();
              closePairingLog = await session.watchPairingCode((code) => {
                logInfo(`Mã ghép đôi Bluetooth: ${code}`);
              }, pairingSignal);
              return !!closePairingLog;
            },
            async readUsbOtaKey(pairingSignal) {
              const authorization = await session.readOtaKey(pairingSignal);
              closePairingLog = authorization?.close;
              return authorization?.key;
            },
          });
          log(result === "unchanged" ? "100% · Firmware trên bo đã khớp." :
            "100% · ESP32 đã khởi động lại và xác nhận đang chạy firmware mới qua Bluetooth.", "Success");
          await afterFlash(provision);
          return;
        }
        if (!selected) throw new Error("Chưa chọn cổng USB.");
        attemptedFlash = true;
        const written = await session.flash(selected, board, firmware, undefined, (percent) => {
          setProgress({ percent, time: new Date() });
        }, {
          signal,
          waiting(seconds) {
            const instructions = "Giữ BOOT, bấm rồi thả EN/RST, sau đó thả BOOT.";
            const notice = `Đang chờ bootloader (tối đa ${seconds} giây). ${instructions}`;
            setBootNotice(notice);
            log(notice, "Warning");
          },
          ready() {
            setBootNotice("");
            logInfo("Đã nhận phản hồi bootloader từ ESP32.");
          },
          beforeWrite: assertCurrentProgram,
          speed(baud, bytes) {
            logInfo(`Đang nạp firmware qua USB ở ${baud} baud · ${secondsFormat.format(bytes / 1024)} KiB trước khi nén.`);
          },
          fallback(baud, next) {
            log(`Đường truyền ở ${baud} baud mất phản hồi. Đang thử lại ở ${next} baud.`, "Warning");
          },
          timing,
        });
        log(written ? "100% · Đã nạp và xác minh firmware." : "Firmware trên bo đã khớp với chương trình hiện tại.", "Success");
        const app = firmware.find((image) => image.otaApplication);
        if (app) await rememberOtaImage(Uint8Array.from(atob(app.data), (byte) => byte.charCodeAt(0))).catch(() => {});
        await afterFlash(provision, selected);
      });
    } catch (error) {
      if (!operation.signal.aborted) {
        setRetry(attemptedFlash && !!port.current && error instanceof EspIdfBootloaderError);
        log(uploadBluetooth ? error instanceof Error ? error.message : "Không thể nạp firmware qua Bluetooth." : serialError(error), "Error");
      }
    } finally {
      await closePairingLog?.();
      timing("Total Time", performance.now() - started);
      active.current = null;
      bluetoothFlash.current = false;
      setBusy(undefined);
      setBootNotice("");
      setProgress(undefined);
    }
  }

  return { compiler, select, connected: !!connected, connect, disconnect, busy, bootNotice, progress, flash, pendingConfig, retryConfig, retry, monitoring, toggleMonitor };
}
