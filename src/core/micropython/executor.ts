import { WebSerialConnection, type SerialEvents } from "@/core/connection/web-serial";
import { getExtension } from "@/core/extensions/manager";
import { requireDeviceOutput, roverCapabilityLabels, type RoverCapability } from "@/core/extensions/rover/adapter";

import type { JsonObject } from "@/types/studio";
import { MicroPythonRepl } from "./repl";

const rover = getExtension("rover");
const hardware = rover.runtime.hardware;

export type HardwarePhase = "idle" | "checking" | "ready" | "running" | "stopping" | "blocked" | "stop-unconfirmed";
interface HardwareEvents extends SerialEvents {
  capabilities(verified: readonly RoverCapability[]): void;
  phase(phase: HardwarePhase, message?: string, error?: boolean): void;
}

function message(error: unknown) {
  return error instanceof DOMException && error.name === "TimeoutError"
    ? "Thiết bị phản hồi quá thời gian chờ."
    : error instanceof Error ? error.message : String(error);
}

export class MicroPythonExecutor {
  private readonly usb: WebSerialConnection;
  private repl?: MicroPythonRepl;
  private ready = false;
  private verified = false;
  private tested = false;
  private capabilities: RoverCapability[] = [];
  private closing = false;
  private active?: { cancel: AbortController; result: Promise<void> };
  private stopping?: Promise<boolean>;
  private stopCode = hardware.stopCode;

  constructor(private readonly events: HardwareEvents) {
    this.usb = new WebSerialConnection({
      traffic: events.traffic,
      status: (status, error) => {
        if (status === "disconnected") {
          this.ready = this.verified = this.tested = false;
          this.capabilities = [];
          this.stopCode = hardware.stopCode;
          events.capabilities(this.capabilities);
          this.repl?.dispose();
          this.repl = undefined;
          events.phase("idle", error, !!error);
        }
        events.status(status, error);
      },
    }, " Chưa xác nhận Rover đã dừng.");
  }

  async connect(baudRate: number) {
    let probe: MicroPythonRepl | undefined;
    try {
      await this.usb.connect(baudRate);
      if (!this.usb.connected || this.closing) return;
      const repl = new MicroPythonRepl(this.usb);
      this.repl = probe = repl;
      this.events.phase("checking", "Đang kiểm tra MicroPython và thư viện rover…");
      const capabilities = await hardware.verify(repl);
      if (this.repl !== repl || !this.usb.connected || this.closing) return;
      this.ready = this.verified = true;
      this.capabilities = capabilities;
      this.events.capabilities(capabilities);
      const extensions = capabilities.map((method) => roverCapabilityLabels[method]).join(", ");
      this.events.phase("ready", "Đã xác minh Raw REPL và các lệnh Rover cơ bản." +
        (extensions ? "\nAPI mở rộng đã xác minh: " + extensions + "." : ""));
    } catch (error) {
      if (!this.closing && (!probe || (this.usb.connected && this.repl === probe))) this.events.phase("blocked", message(error), true);
    }
  }

  async run(workspace: JsonObject | undefined, confirmTest: () => boolean, confirmSave: () => boolean) {
    const repl = this.repl;
    if (!repl || !this.canRun()) return;
    let plan: ReturnType<typeof rover.generator>;
    try {
      if (!workspace) throw new Error("Blockly chưa mở được workspace Rover.");
      plan = rover.generator(workspace);
      if (plan.empty) throw new Error("Hãy thêm ít nhất một lệnh vào chương trình.");
      const missing = hardware.missingApis(plan.required, this.capabilities);
      if (missing.length) throw new Error("Chưa xác minh API Rover cần dùng: " + missing.join(", ") + ".");
    } catch (error) {
      this.events.phase("ready", message(error), true);
      return;
    }
    const first = plan.moves && !this.tested;
    if (first && !confirmTest()) return;
    if (!first && plan.savesRatio && !confirmSave()) return;
    if (!this.canRun()) return;
    const cancel = new AbortController();
    this.stopCode = first ? hardware.stopCode : plan.cleanup;
    const active = { cancel, result: this.runConfirmed(repl, first ? hardware.firstMotorTest : plan.source, first ? 5_000 : 75_000, cancel.signal) };
    this.active = active;
    this.events.phase("running", first ? "Đang chạy thử động cơ ở 30% trong 1 giây…" : "Đang chạy chương trình trên Rover…");
    try {
      await active.result;
      if (cancel.signal.aborted || this.repl !== repl || !this.usb.connected) return;
      this.stopCode = hardware.stopCode;
      if (first) this.tested = true;
      this.events.phase("ready", first
        ? "Đã hoàn tất chạy thử. Rover xác nhận lệnh dừng. Bấm Chạy trên thiết bị để chạy các khối."
        : "Thiết bị đã chạy xong và xác nhận lệnh dừng.");
    } catch (error) {
      if (cancel.signal.aborted || this.repl !== repl || !this.usb.connected) return;
      this.active = undefined;
      await this.stop("Lỗi chạy chương trình. " + message(error));
    } finally {
      if (this.active === active) this.active = undefined;
    }
  }

  stop(failure?: string): Promise<boolean> {
    if (this.stopping) return this.stopping;
    const repl = this.repl;
    if (!repl || !this.verified || !this.usb.connected) return Promise.resolve(false);
    const active = this.active;
    const needsInterrupt = !!active || !!failure || !this.ready;
    active?.cancel.abort(new Error("Đã yêu cầu ngắt chương trình."));
    this.ready = false;
    this.events.phase("stopping", "Đang chờ thiết bị xác nhận lệnh dừng…");
    this.stopping = (async () => {
      try {
        await active?.result.catch(() => {});
        if (needsInterrupt) {
          await repl.interrupt();

          await repl.enter(4000, false);
        }
        await this.runConfirmed(repl, hardware.importCode + "\n" + this.stopCode + "\n", 4000);
        this.stopCode = hardware.stopCode;
        this.ready = true;
        this.events.phase("ready", (failure ? failure + "\n" : "") + "Rover xác nhận đã thực thi lệnh dừng.", !!failure);
        return true;
      } catch (error) {
        this.events.phase("stop-unconfirmed", "Chưa xác nhận Rover đã dừng. " + message(error), true);
        return false;
      } finally {
        this.stopping = undefined;
      }
    })();
    return this.stopping;
  }

  async disconnect() {
    if (this.closing) return;
    this.closing = true;
    try {
      const canStop = this.verified && this.usb.connected;
      const stopped = canStop && await this.stop();
      if (stopped || !canStop) await this.repl?.leave().catch(() => {});
      await this.usb.disconnect(canStop && !stopped ? "Đã ngắt USB. Chưa xác nhận Rover đã dừng." : undefined);
      if (stopped) this.events.phase("idle", "Đã ngắt USB. Rover đã xác nhận lệnh dừng trước khi ngắt.");
    } finally {
      this.closing = false;
    }
  }

  private canRun() {
    return this.ready && this.verified && this.usb.connected && !this.active && !this.stopping && !this.closing;
  }

  private async runConfirmed(repl: MicroPythonRepl, source: string, timeout: number, cancel?: AbortSignal) {
    const token = "KIDO_STOP_" + crypto.randomUUID();
    const result = await repl.execute(source + "print(" + JSON.stringify(token) + ")\n", timeout, cancel);
    requireDeviceOutput(result, token);
  }
}
