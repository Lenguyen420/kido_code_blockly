import type { SerialStatus } from "@/core/boards/connection";

interface BrowserSerialPort extends EventTarget {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

interface BrowserSerial {
  requestPort(): Promise<BrowserSerialPort>;
}

function browserSerial() {
  return typeof navigator === "undefined" ? undefined : (navigator as Navigator & { serial?: BrowserSerial }).serial;
}

export function serialSupported() {
  return typeof window !== "undefined" && window.isSecureContext && !!browserSerial();
}

export function serialError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotFoundError") return "Chưa chọn cổng USB.";
    if (error.name === "SecurityError" || error.name === "NotAllowedError") return "Trình duyệt từ chối quyền USB.";
    if (error.name === "NetworkError") return "Không truy cập được cổng USB. Kiểm tra cáp và đóng OhStem App hoặc ứng dụng đang giữ cổng.";
  }
  return error instanceof Error ? error.message : "Lỗi cổng USB.";
}

export interface SerialEvents {
  status(status: SerialStatus, error?: string): void;
  traffic(direction: "TX" | "RX", text: string): void;
}

export class WebSerialConnection extends EventTarget {
  private port?: BrowserSerialPort;
  private reader?: ReadableStreamDefaultReader<Uint8Array>;
  private writer?: WritableStreamDefaultWriter<Uint8Array>;
  private reading?: Promise<void>;
  private closing?: Promise<void>;
  private lifetime = new AbortController();
  private status: SerialStatus = "disconnected";
  private cancelOpen = false;
  private encoder = new TextEncoder();

  constructor(private readonly events: SerialEvents, private readonly lostConnectionNote = "") { super(); }

  get signal() { return this.lifetime.signal; }
  get connected() { return this.status === "connected"; }
  private get connecting() { return this.status === "connecting"; }

  async connect(baudRate: number) {
    if (this.status !== "disconnected") throw new Error("Cổng USB đang được sử dụng trong trình lập trình.");
    const serial = browserSerial();
    if (!serialSupported() || !serial) throw new Error("Web Serial cần trình duyệt hỗ trợ và HTTPS hoặc localhost.");
    if (!Number.isSafeInteger(baudRate) || baudRate <= 0) throw new Error("Tốc độ baud phải là số nguyên dương.");
    this.cancelOpen = false;
    this.setStatus("connecting");
    try {
      const port = await serial.requestPort();
      if (this.cancelOpen) return;
      await port.open({ baudRate });
      this.port = port;
      if (this.cancelOpen) {
        await this.disconnect();
        return;
      }
      this.lifetime = new AbortController();
      if (!port.readable || !port.writable) throw new Error("Cổng USB thiếu luồng đọc hoặc ghi.");
      this.reader = port.readable.getReader();
      this.writer = port.writable.getWriter();
      port.addEventListener("disconnect", this.onDisconnect);
      this.setStatus("connected");
      this.reading = this.read(this.reader);
    } catch (error) {
      if (this.port) await this.disconnect().catch(() => {});
      throw new Error(serialError(error));
    } finally {
      if (this.connecting) this.setStatus("disconnected");
    }
  }

  async write(text: string) {
    if (!this.connected || !this.writer) throw new Error("Cổng USB đã ngắt kết nối.");
    const signal = this.signal;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.writer.write(this.encoder.encode(text)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Ghi USB quá thời gian chờ.")), 2500);
        }),
      ]);
      signal.throwIfAborted();
      this.events.traffic("TX", text);
    } catch (error) {
      void this.disconnect(serialError(error)).catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  disconnect(reason?: string): Promise<void> {
    this.cancelOpen = true;
    if (this.closing) return this.closing;
    if (!this.port) return Promise.resolve();
    const { port, reader, writer, reading } = this;
    this.lifetime.abort(new Error(reason ?? "Cổng USB đã ngắt kết nối."));
    this.setStatus("closing", reason);
    port.removeEventListener("disconnect", this.onDisconnect);
    this.closing = (async () => {
      let closeError: string | undefined;
      try {
        await Promise.allSettled([reader?.cancel(), writer?.abort()]);
        await reading;
        reader?.releaseLock();
        writer?.releaseLock();
        await port.close();
      } catch (error) {
        if (!reason) closeError = serialError(error);
      } finally {
        this.port = this.reader = this.writer = this.reading = this.closing = undefined;
        this.setStatus("disconnected", reason ?? closeError);
      }
    })();
    return this.closing;
  }

  private onDisconnect = () => { void this.disconnect("Đã mất kết nối USB." + this.lostConnectionNote); };

  private setStatus(status: SerialStatus, error?: string) {
    this.status = status;
    this.events.status(status, error);
  }

  private async read(reader: ReadableStreamDefaultReader<Uint8Array>) {
    const decoder = new TextDecoder();
    let error = "Luồng USB đã đóng.";
    try {
      while (this.connected) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (!text) continue;
        this.events.traffic("RX", text);
        this.dispatchEvent(new MessageEvent<string>("data", { data: text }));
      }
    } catch (failure) {
      error = serialError(failure);
    } finally {
      if (this.connected) void this.disconnect(error + this.lostConnectionNote);
    }
  }
}
