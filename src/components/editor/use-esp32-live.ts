import { useEffect, useRef, useState } from "react";
import { live, liveCommand, type LiveLink } from "@/core/connection/esp32-live";
import { ProgramError, type Program } from "@/core/ir/program";
import { runProgram, wait } from "@/core/runtime/interpreter";
import type { LogActivity } from "@/types/activity";
import type { BoardId } from "@/types/studio";

type Session = { cancel: AbortController; action?: typeof live.stop | typeof live.reset; finishing?: boolean };

export function useEsp32Live(board: BoardId, log: LogActivity) {
  const session = useRef<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [blockError, setBlockError] = useState<string>();
  useEffect(() => () => { session.current?.cancel.abort(); }, []);

  async function run(link: () => LiveLink, program: () => Program) {
    if (session.current) return;
    setBlockError(undefined);
    let connection: LiveLink;
    let input: Program;
    try {
      input = program();
      if (!input.startup.length && !input.forever.length) throw new Error("Hãy thêm ít nhất một lệnh vào chương trình.");
      connection = link();
    } catch (error) {
      if (error instanceof ProgramError) setBlockError(error.blockId);
      log(error instanceof Error ? error.message : "Không thể bắt đầu Live Runtime.", "Error");
      return;
    }

    const active: Session = { cancel: new AbortController() };
    session.current = active;
    setBusy(true);
    let token = 0;
    while (!token) token = crypto.getRandomValues(new Uint32Array(1))[0];
    const signal = AbortSignal.any([active.cancel.signal, connection.signal]);
    let pending: Promise<unknown> = Promise.resolve();
    let failure: unknown;
    let started = false;
    const request = (op: number, pin?: number, value?: number, reverse?: number) => {
      const next = pending.then(() => {
        signal.throwIfAborted();
        return liveCommand(connection, token, op, pin, value, reverse);
      });
      pending = next.catch(() => {});
      return next;
    };
    const send = async (...args: Parameters<typeof request>) => { await request(...args); };
    const scaled = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)) * 100);
    let heartbeat: Promise<void> | undefined;
    try {
      log("Đang chờ ESP32 xác nhận Chạy khối…");
      await request(live.begin);
      started = true;
      signal.throwIfAborted();
      log("ESP32 đã xác nhận chạy khối trên phần cứng.", "Success");
      heartbeat = (async () => {
        while (!signal.aborted) {
          await wait(500, signal);
          await send(live.heartbeat);
        }
      })().catch((error: unknown) => {
        if (!signal.aborted) { failure = error; active.cancel.abort(error); }
      });
      await runProgram(input, {
        signal,
        log: (value) => log(`ESP32 · ${value}`),
        light: async () => (await request(live.adc, board === "esp32-devkit-v1" ? 34 : 4)) * 100 / 4095,
        write: (pin, value) => send(live.write, pin, Number(value)),
        hardware: {
          mode: (pin, output) => send(output ? live.output : live.input, pin),
          read: async (pin) => (await request(live.read, pin)) !== 0,
          adc: (pin) => request(live.adc, pin),
          pwm: (pin, value) => send(live.pwm, pin, scaled(value, 0, 100)),
          servo: (pin, value) => send(live.servo, pin, scaled(value, 0, 180)),
          motor: (pin, reverse, value) => send(live.motor, pin, scaled(value, -100, 100), reverse),
        },
      });
    } catch (error) {
      if (!active.action) failure ??= error;
    } finally {
      active.finishing = true;
      setStopping(true);
      active.cancel.abort();
      await heartbeat;
      await pending;
      try {
        if (started || active.action) {
          await liveCommand(connection, token, active.action ?? live.stop);
          if (active.action === live.reset) log("ESP32 đã xác nhận đặt lại chương trình khối.", "Success");
          else if (active.action) log("ESP32 đã xác nhận dừng và tắt đầu ra.", "Success");
          else if (!failure) log("ESP32 đã chạy xong và tắt đầu ra.", "Success");
        }
      } catch {
        log("Chưa nhận được xác nhận dừng từ ESP32. Firmware sẽ tắt đầu ra khi hết thời hạn liên lạc.", "Warning");
      } finally {
        session.current = null;
        setBusy(false);
        setStopping(false);
      }
      if (failure) {
        if (failure instanceof ProgramError) setBlockError(failure.blockId);
        log(failure instanceof Error ? failure.message : "Lỗi khi chạy khối trên ESP32.", "Error");
      }
    }
  }

  async function finish(link: () => LiveLink, action: typeof live.stop | typeof live.reset) {
    if (session.current) {
      if (session.current.action || session.current.finishing) return;
      session.current.action = action;
      session.current.cancel.abort();
      setStopping(true);
      return;
    }
    session.current = { cancel: new AbortController(), action };
    setBusy(true);
    setStopping(true);
    try {
      await liveCommand(link(), 0, action);
      setBlockError(undefined);
      log(action === live.reset ? "ESP32 đã xác nhận đặt lại chương trình khối." : "ESP32 đã xác nhận dừng và tắt đầu ra.", "Success");
    } catch (error) {
      log(error instanceof Error ? error.message : "ESP32 chưa xác nhận thao tác.", "Error");
    } finally {
      session.current = null;
      setBusy(false);
      setStopping(false);
    }
  }

  return { run, finish, busy, stopping, blockError };
}
