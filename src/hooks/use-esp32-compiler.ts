import { useEffect, useRef, useState } from "react";
import type { BoardId } from "@/types/studio";
import type { Program } from "@/core/ir/program";
import { compilerLabels, defaultCompiler } from "@/configs/compiler.config";
import { serialError } from "@/core/connection/web-serial";
import { createBuildSession, withCompilerLock } from "@/services/compiler/browser/compiler-client";
import { EspIdfBootloaderError, FirmwareDevice } from "@/services/device/firmware-device.service";
import type { BuildRequest, Esp32Compiler } from "@/types/compiler.types";
import type { FlashProgress, LogActivity } from "@/types/activity";

type Operation = "connect" | "flash";
const compilerPreference = "kido.esp32-compiler";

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
  const [monitoring, setMonitoring] = useState(false);
  const port = useRef<SerialPort | null>(null);
  const device = useRef<FirmwareDevice | null>(null);
  const active = useRef<AbortController | null>(null);
  const [builds] = useState(createBuildSession);

  useEffect(() => {
    if (board !== "yolobit-rover") logInfo(`Trình biên dịch: ${compilerLabels[compiler]}`);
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
      if (busy === "flash") active.current?.abort();
      port.current = null;
      setConnected(null);
      setRetry(false);
      log("Đã mất kết nối USB nạp firmware.", "Error");
    };
    connected.addEventListener("disconnect", lost);
    return () => connected.removeEventListener("disconnect", lost);
  }, [busy, connected, log]);

  useEffect(() => () => { active.current?.abort(); }, []);

  function select(next: Esp32Compiler) {
    if (active.current) return;
    setRetry(false);
    setCompiler(next);
    try { localStorage.setItem(compilerPreference, next); } catch {}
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
    const selected = port.current;
    const session = device.current;
    if (!selected || !session || active.current) return;
    active.current = new AbortController();
    setBusy("connect");
    try {
      if (monitoring) await session.closeMonitor();
      else await session.openMonitor(selected);
    } catch (error) {
      log(serialError(error), "Error");
    } finally {
      active.current = null;
      setBusy(undefined);
    }
  }

  async function flash(program: () => Program) {
    const session = device.current;
    if (active.current || board === "yolobit-rover" || !session) return;
    const operation = new AbortController();
    active.current = operation;
    setBusy("flash");
    setRetry(false);
    const snapshot = (): BuildRequest => ({ board, compiler, program: program() });
    let attemptedFlash = false;
    try {
      const request = snapshot();
      const key = JSON.stringify(request);
      const selected = port.current ?? await session.choosePort();
      await withCompilerLock(async () => {
        const firmware = await builds.compile(request, operation.signal, ({ text, level }) => log(text, level),
          () => logInfo(`Đang biên dịch bằng ${compilerLabels[compiler]}…`));
        await session.closeMonitor();
        const assertCurrentProgram = () => {
          if (JSON.stringify(snapshot()) !== key) {
            throw new Error("Blockly đã thay đổi. Bấm Nạp chương trình để tạo firmware mới.");
          }
        };
        assertCurrentProgram();
        if (connected && port.current !== selected) throw new Error("Cổng USB đã ngắt trước khi nạp.");
        operation.signal.throwIfAborted();
        port.current = selected;
        setConnected(selected);
        attemptedFlash = true;
        await session.flash(selected, board, firmware, undefined, (percent) => {
          if (percent === 0) logInfo("Đang nạp firmware qua USB…");
          setProgress({ percent, time: new Date() });
        }, {
          signal: operation.signal,
          waiting(seconds) {
            const notice = `Đang chờ bootloader (${seconds} giây). Giữ BOOT, bấm rồi thả EN/RST, sau đó thả BOOT. Kido sẽ tự tiếp tục.`;
            setBootNotice(notice);
            log(notice, "Warning");
          },
          beforeSync() {
            setBootNotice("");
            assertCurrentProgram();
          },
        });
        log("100% · Đã nạp và xác minh firmware.", "Success");
      });
    } catch (error) {
      if (!operation.signal.aborted) {
        setRetry(attemptedFlash && !!port.current && error instanceof EspIdfBootloaderError);
        log(serialError(error), "Error");
      }
    } finally {
      active.current = null;
      setBusy(undefined);
      setBootNotice("");
      setProgress(undefined);
    }
  }

  return { compiler, select, connected: !!connected, disconnect, busy, bootNotice, progress, flash, retry, monitoring, toggleMonitor };
}
