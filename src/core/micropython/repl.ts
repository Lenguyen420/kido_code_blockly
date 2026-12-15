import { wait } from "@/core/runtime/interpreter";

export interface ReplResult {
  stdout: string;
  stderr: string;
}

export interface ReplTransport extends EventTarget {
  readonly signal: AbortSignal;
  write(text: string): Promise<void>;
}

const eof = "\x04";
const rawBanner = /raw REPL; CTRL-B to exit(?:\r\n|\n|\r)[ \t]*>/i;
const friendlyPrompt = /(?:^|[\r\n])>>> ?/;
const maxOutput = 64 * 1024;

// The standard MicroPython raw REPL framing used by tools/pyboard.py.
export class MicroPythonRepl {
  private input = "";
  private pending?: () => void;
  private synchronized = false;
  private entered = false;
  private receivedTooMuch = false;

  constructor(private readonly transport: ReplTransport) {
    transport.addEventListener("data", this.receive);
  }

  async enter(timeout = 4000, interrupt = true, resetFriendly = true) {
    this.synchronized = false;
    const signal = this.deadline(timeout);
    if (interrupt) {
      await this.transport.write("\r\x03");
      await wait(120, signal);
    }
    if (resetFriendly) {
      await this.transport.write("\x02");
      await wait(60, signal);
    }
    this.resetInput();
    await this.transport.write("\x01");
    await this.readUntil(rawBanner, signal);
    this.entered = this.synchronized = true;
  }

  async execute(source: string, timeout: number, cancel?: AbortSignal): Promise<ReplResult> {
    if (!this.synchronized) throw new Error("Raw REPL chưa được xác minh hoặc đã mất đồng bộ.");
    if (!source || ["\x01", "\x02", "\x03", "\x04"].some((key) => source.includes(key))) throw new Error("Chương trình chứa ký tự điều khiển REPL.");
    this.synchronized = false;
    this.resetInput();
    const signal = this.deadline(timeout, cancel);
    // Small, paced writes protect the UART receive buffer on legacy MicroPython builds.
    const characters = Array.from(source);
    for (let offset = 0; offset < characters.length; offset += 64) {
      signal.throwIfAborted();
      await this.transport.write(characters.slice(offset, offset + 64).join(""));
      await wait(10, signal);
    }
    await this.transport.write(eof);
    await this.readUntil(/^[\r\n \t]*OK/, signal);
    const stdout = await this.readUntil(eof, signal);
    const stderr = await this.readUntil(eof, signal);
    await this.readUntil(/^[\r\n \t]*>/, signal);
    this.synchronized = true;
    return { stdout, stderr };
  }

  async openFriendly(timeout: number) {
    const signal = this.deadline(timeout);
    this.resetInput();
    await this.transport.write("\x02");
    await this.readUntil(friendlyPrompt, signal);
  }

  async executeFriendly(command: string, expected: readonly (string | RegExp)[], timeout: number, collectOutput = false) {
    const signal = this.deadline(timeout);
    this.resetInput();
    const characters = Array.from(command);
    for (let offset = 0; offset < characters.length; offset += 64) {
      signal.throwIfAborted();
      await this.transport.write(characters.slice(offset, offset + 64).join(""));
      await wait(35, signal);
    }
    await this.transport.write("\r");
    const output: string[] = [];
    const lines: string[] = [];
    while (output.length < expected.length) {
      const line = (await this.readUntil(/[\r\n]/, signal)).trim();
      if (/^(?:Traceback |[\w.]+(?:Error|Exception):|KeyboardInterrupt)/.test(line)) throw new Error(line);
      if (collectOutput && line) lines.push(line);
      const next = expected[output.length];
      if (typeof next === "string" ? line === next : next.test(line)) output.push(line);
    }
    await this.readUntil(friendlyPrompt, signal);
    return collectOutput ? lines : output;
  }

  async interrupt() {
    this.synchronized = false;
    const signal = this.transport.signal;
    await this.transport.write("\x03");
    await wait(160, signal);
  }

  async leave() {
    if (this.entered && this.synchronized) await this.transport.write("\x02");
    this.entered = this.synchronized = false;
  }

  dispose() { this.transport.removeEventListener("data", this.receive); }

  private deadline(ms: number, cancel?: AbortSignal) {
    const signals = [this.transport.signal, AbortSignal.timeout(ms)];
    if (cancel) signals.push(cancel);
    return AbortSignal.any(signals);
  }

  private resetInput() {
    this.input = "";
    this.receivedTooMuch = false;
  }

  private receive = (event: Event) => {
    this.input += (event as MessageEvent<string>).data;
    if (this.input.length > maxOutput) {
      this.receivedTooMuch = true;
      this.input = this.input.slice(-maxOutput);
    }
    this.pending?.();
  };

  private async readUntil(marker: string | RegExp, signal: AbortSignal) {
    while (true) {
      signal.throwIfAborted();
      if (this.receivedTooMuch) throw new Error("Phản hồi của thiết bị vượt giới hạn bộ đệm REPL.");
      const match = typeof marker === "string" ? undefined : marker.exec(this.input);
      const index = typeof marker === "string" ? this.input.indexOf(marker) : match?.index ?? -1;
      if (index >= 0) {
        const value = this.input.slice(0, index);
        this.input = this.input.slice(index + (typeof marker === "string" ? marker.length : match![0].length));
        return value;
      }
      await new Promise<void>((resolve, reject) => {
        const finish = () => {
          this.pending = undefined;
          signal.removeEventListener("abort", abort);
        };
        const abort = () => { finish(); reject(signal.reason); };
        this.pending = () => { finish(); resolve(); };
        signal.addEventListener("abort", abort, { once: true });
      });
    }
  }
}
