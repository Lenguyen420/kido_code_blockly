import { WebSerialConnection } from "@/core/connection/web-serial";
import type { ConnectionEvents } from "@/core/boards/connection";
import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { getExtension } from "@/core/extensions/manager";
import { requireDeviceOutput, roverCapabilityLabels, type RoverCapability } from "@/core/extensions/rover/adapter";
import { generateCode } from "@/core/generators/generate";
import { isYolobit } from "@/core/boards/yolobit";
import { generateYolobitProgram } from "@/core/extensions/rover/generator";
import { checkYolobitDrivers, yolobitDriverApis } from "@/core/extensions/yolobit-kits";

import type { BoardId, JsonObject } from "@/types/studio";
import { MicroPythonRepl } from "./repl";
import { uploadMainProgram, uploadPythonFile } from "./upload-main";

const rover = getExtension("rover");
const hardware = rover.runtime.hardware;
const esp32Stop = "if '_kido_cleanup' in globals():\n    _kido_cleanup()";

export type HardwarePhase = "idle" | "checking" | "ready" | "uploading" | "running" | "stopping" | "blocked" | "stop-unconfirmed";
interface HardwareEvents extends ConnectionEvents {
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
  private capabilities: readonly RoverCapability[] = [];
  private closing = false;
  private active?: { cancel: AbortController; result: Promise<void> };
  private stopping?: Promise<boolean>;
  private stopCode: string;
  private readonly rover: boolean;
  private readonly yolobit: boolean;
  private roverVerified = false;

  constructor(private readonly board: BoardId, private readonly events: HardwareEvents) {
    this.rover = board === "yolobit-rover";
    this.yolobit = isYolobit(board);
    this.stopCode = this.defaultStop;
    this.usb = new WebSerialConnection({
      traffic: events.traffic,
      status: (status, error) => {
        if (status === "disconnected") {
          this.ready = this.verified = this.tested = false;
          this.roverVerified = false;
          this.capabilities = [];
          this.stopCode = this.defaultStop;
          this.repl?.dispose();
          this.repl = undefined;
          events.phase("idle", error, !!error);
        }
        events.status(status, error);
      },
    }, " Chưa xác nhận thiết bị đã dừng.");
  }

  async connect(baudRate: number) {
    let probe: MicroPythonRepl | undefined;
    try {
      await this.usb.connect(baudRate);
      if (!this.usb.connected || this.closing) return;
      const repl = new MicroPythonRepl(this.usb);
      this.repl = probe = repl;
      this.events.phase("checking", this.yolobit ? "Đang kiểm tra MicroPython trên Yolo:Bit…" : "Đang kiểm tra MicroPython trên ESP32…");
      const capabilities = this.rover ? await hardware.verify(repl) : this.yolobit ? await this.verifyYolobit(repl) : await this.verifyEsp32(repl);
      if (this.repl !== repl || !this.usb.connected || this.closing) return;
      this.ready = this.verified = true;
      this.roverVerified = this.rover;
      this.capabilities = capabilities;
      const extensions = capabilities.map((method) => roverCapabilityLabels[method]).join(", ");
      this.events.phase("ready", (this.rover ? "Đã xác minh Raw REPL và các lệnh Rover cơ bản." : `${this.yolobit ? "Yolo:Bit" : "ESP32"} đã sẵn sàng chạy chương trình khối qua MicroPython.`) +
        (extensions ? "\nAPI mở rộng đã xác minh: " + extensions + "." : ""));
    } catch (error) {
      if (!this.closing && (!probe || (this.usb.connected && this.repl === probe))) this.events.phase("blocked", message(error), true);
    }
  }

  async run(workspace: JsonObject | undefined, confirmTest: () => boolean, confirmSave: () => boolean) {
    const repl = this.repl;
    if (!repl || !this.canRun()) return;
    let plan: { source: string; moves: boolean; savesRatio: boolean; cleanup: string; dependencies?: string[]; usesRover?: boolean; required?: RoverCapability[] };
    try {
      if (!workspace || !isSupportedWorkspace(workspace)) throw new Error("Không đọc được chương trình Blockly.");
      if (this.yolobit) {
        plan = this.roverPlan(workspace);
      } else {
        const program = workspaceToProgram(workspace);
        if (!program.startup.length && !program.forever.length) throw new Error("Hãy thêm ít nhất một lệnh vào chương trình.");
        plan = { source: generateCode(program, "python", this.board, "usb"), moves: false, savesRatio: false, cleanup: esp32Stop };
      }
    } catch (error) {
      this.events.phase("ready", message(error), true);
      return;
    }
    const first = plan.moves && !this.tested;
    if (first && !confirmTest()) return;
    if (!first && plan.savesRatio && !confirmSave()) return;
    if (!this.canRun()) return;
    const cancel = new AbortController();
    const active = { cancel, result: (async () => {
      await this.verifyDependencies(repl, plan, cancel.signal);
      this.stopCode = `${plan.usesRover ? hardware.importCode + "\n" : ""}${(first ? hardware.stopCode : plan.cleanup) || "pass"}`;
      await this.runConfirmed(repl, first ? hardware.firstMotorTest : plan.source, first ? 5_000 : 75_000, cancel.signal);
    })() };
    this.active = active;
    this.events.phase("running", first ? "Đang chạy thử động cơ ở 30% trong 1 giây…" : "Đang chạy chương trình trên thiết bị USB…");
    try {
      await active.result;
      if (cancel.signal.aborted || this.repl !== repl || !this.usb.connected) return;
      this.stopCode = this.defaultStop;
      if (first) this.tested = true;
      this.events.phase("ready", first
        ? "Đã hoàn tất chạy thử. Bấm Chạy khối để chạy chương trình Rover."
        : "Thiết bị đã chạy xong và xác nhận lệnh dừng.");
    } catch (error) {
      if (cancel.signal.aborted || this.repl !== repl || !this.usb.connected) return;
      this.active = undefined;
      await this.stop("Lỗi chạy chương trình. " + message(error));
    } finally {
      if (this.active === active) this.active = undefined;
    }
  }

  async uploadRover(workspace: JsonObject) {
    if (!this.yolobit || !this.canRun()) return false;
    let plan: ReturnType<typeof generateYolobitProgram>;
    try {
      plan = this.roverPlan(workspace, true);
    } catch (error) {
      this.events.phase("ready", message(error), true);
      return false;
    }

    return this.upload(async (repl, signal) => {
      await this.verifyDependencies(repl, plan, signal);
      await uploadMainProgram(repl, new TextEncoder().encode(plan.source), { signal });
    }, "Đang nạp chương trình vào Yolo:Bit qua USB…");
  }

  async installDrivers(files: File[]) {
    if (!this.yolobit || !this.canRun()) return false;
    return this.upload(async (repl, signal) => {
      const seen = new Set<string>();
      const sources = await Promise.all(files.map(async (file) => {
        if (!Object.hasOwn(yolobitDriverApis, file.name) || seen.has(file.name) || !file.size || file.size > 64 * 1024) {
          throw new Error(`Tệp driver không hợp lệ hoặc bị trùng: ${file.name}.`);
        }
        seen.add(file.name);
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\x00")) throw new Error(`Driver ${file.name} phải là mã Python UTF-8.`);
        return { name: file.name, bytes };
      }));
      for (const { name, bytes } of sources) await uploadPythonFile(repl, name, bytes, { signal });
      await this.runConfirmed(repl, "import sys\n" + sources.map(({ name }) => `sys.modules.pop(${JSON.stringify(name.slice(0, -3))}, None)`).join("\n") + "\n" + checkYolobitDrivers([...seen]) + "\n", 5_000, signal);
    }, "Đang cài driver thư viện qua USB…");
  }

  private async upload(task: (repl: MicroPythonRepl, signal: AbortSignal) => Promise<void>, notice: string) {
    const repl = this.repl;
    if (!repl || !this.canRun()) return false;
    const cancel = new AbortController();
    const active = { cancel, result: task(repl, cancel.signal) };
    this.active = active;
    this.events.phase("uploading", notice);
    try {
      await active.result;
      if (cancel.signal.aborted || this.repl !== repl || !this.usb.connected) return false;
      this.events.phase("ready");
      return true;
    } catch (error) {
      if (!cancel.signal.aborted && this.repl === repl && this.usb.connected) {
        this.active = undefined;
        await this.stop("Lỗi nạp chương trình. " + message(error));
      }
      return false;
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
        await this.runConfirmed(repl, this.stopCode + "\n", 4000);
        this.stopCode = this.defaultStop;
        this.ready = true;
        this.events.phase("ready", (failure ? failure + "\n" : "") + "Thiết bị xác nhận đã thực thi lệnh dừng.", !!failure);
        return true;
      } catch (error) {
        this.events.phase("stop-unconfirmed", "Chưa xác nhận thiết bị đã dừng. " + message(error), true);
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
      await this.usb.disconnect(canStop && !stopped ? "Đã ngắt USB. Chưa xác nhận thiết bị đã dừng." : undefined);
    } finally {
      this.closing = false;
    }
  }

  private canRun() {
    return this.ready && this.verified && this.usb.connected && !this.active && !this.stopping && !this.closing;
  }

  private roverPlan(workspace: JsonObject, persistent = false) {
    const plan = generateYolobitProgram(workspace, { legacyRover: this.rover, persistent });
    if (plan.empty) throw new Error("Hãy thêm ít nhất một lệnh vào chương trình.");
    return plan;
  }

  private async verifyDependencies(repl: MicroPythonRepl, plan: { usesRover?: boolean; required?: RoverCapability[]; dependencies?: string[] }, signal: AbortSignal) {
    if (plan.usesRover) {
      if (!this.roverVerified) {
        const capabilities = await hardware.verify(repl);
        signal.throwIfAborted();
        this.capabilities = capabilities;
        this.roverVerified = true;
      }
      const missing = hardware.missingApis(plan.required ?? [], this.capabilities);
      if (missing.length) throw new Error("Chưa xác minh API Rover cần dùng: " + missing.join(", ") + ".");
    }
    if (plan.dependencies?.length) {
      const instruction = "Cài driver qua USB MicroPython: " + plan.dependencies.join(", ") + ".";
      await this.runConfirmed(repl, `try:\n${checkYolobitDrivers(plan.dependencies).split("\n").map((line) => "    " + line).join("\n")}\nexcept (ImportError, AttributeError, AssertionError):\n    raise ImportError(${JSON.stringify(instruction)})\n`, 5_000, signal);
    }
  }

  private get defaultStop() { return this.rover ? hardware.importCode + "\n" + hardware.stopCode : this.yolobit ? "pass" : esp32Stop; }

  private async verifyYolobit(repl: MicroPythonRepl): Promise<readonly RoverCapability[]> {
    await repl.enter();
    await this.runConfirmed(repl, "import yolobit\nassert hasattr(yolobit, 'pin0')\n", 4000);
    return [];
  }

  private async verifyEsp32(repl: MicroPythonRepl): Promise<readonly RoverCapability[]> {
    try {
      await repl.enter();
      await this.runConfirmed(repl, "from machine import Pin, PWM, ADC\nfrom time import ticks_ms, ticks_add, ticks_diff\n", 4000);
      return [];
    } catch (error) {
      throw new Error("Đã mở cổng USB nhưng chưa xác minh được MicroPython. Để chạy khối, chọn đúng cổng của bo đã cài MicroPython. " + message(error), { cause: error });
    }
  }

  private async runConfirmed(repl: MicroPythonRepl, source: string, timeout: number, cancel?: AbortSignal) {
    const token = "KIDO_STOP_" + crypto.randomUUID();
    const result = await repl.execute(source + "print(" + JSON.stringify(token) + ")\n", timeout, cancel);
    requireDeviceOutput(result, token);
  }
}
