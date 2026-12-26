import type { ConnectionEvents } from "@/core/boards/connection";
import { kidoBoardCodes, supportsBleBoard } from "./ble-protocol";
import { WebSerialConnection } from "./web-serial";
import type { BoardId } from "@/types/studio";
import { live, type LiveLink } from "./esp32-live";

export class KidoUsbConnection {
  private readonly serial: WebSerialConnection;
  private nextLiveId = 0;

  constructor(private readonly board: BoardId, private readonly events: ConnectionEvents) {
    this.serial = new WebSerialConnection({
      status: (status, error) => {
        if (status !== "connected") events.status(status, error);
      },
      traffic: events.traffic,
    });
  }

  async connect(port?: SerialPort) {
    try {
      await this.serial.connect(115200, port);
      if (!this.serial.connected) return false;
      await this.ping();
      this.serial.signal.throwIfAborted();
      this.events.status("connected");
      return true;
    } catch (error) {
      await this.disconnect();
      throw error;
    }
  }

  disconnect() {
    return this.serial.disconnect();
  }

  get port() { return this.serial.selectedPort; }

  liveConnection(): LiveLink {
    const signal = this.serial.signal;
    return { signal, exchange: (payload, sensitive) => this.exchangeLive(payload, signal, sensitive) };
  }

  private exchangeLive(payload: Uint8Array, lifetime: AbortSignal, sensitive = false) {
    lifetime.throwIfAborted();
    this.nextLiveId = this.nextLiveId % 65535 + 1;
    const id = this.nextLiveId.toString(16).padStart(4, "0");
    const hex = Array.from(payload, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(sensitive ? 8_000 : 1400)]);
    return new Promise<Uint8Array>((resolve, reject) => {
      let input = "";
      const cleanup = () => {
        signal.removeEventListener("abort", abort);
        this.serial.removeEventListener("data", receive);
      };
      const abort = () => {
        cleanup();
        reject(lifetime.aborted ? lifetime.reason : new Error("ESP32 không trả ACK Live Runtime qua USB. Kiểm tra firmware trên bo."));
      };
      const receive = (event: Event) => {
        const lines = (input + (event as MessageEvent<string>).data).split("\n");
        input = (lines.pop() ?? "").slice(-256);
        for (const line of lines) {
          const match = /^KIDO\/1 ACK ([0-9a-f]{4}) ([0-9a-f]+)\r?$/.exec(line);
          if (match?.[1] !== id || match[2].length !== live.responseSize * 2) continue;
          cleanup();
          resolve(Uint8Array.from(match[2].match(/../g)!, (byte) => parseInt(byte, 16)));
          return;
        }
      };
      signal.addEventListener("abort", abort, { once: true });
      this.serial.addEventListener("data", receive);
      void this.serial.write(`\nKIDO/1 LIVE ${id} ${hex}\n`, !sensitive).catch((error) => { cleanup(); reject(error); });
    });
  }

  async ping() {
    if (!supportsBleBoard(this.board)) throw new Error("Dự án này chưa hỗ trợ firmware KIDO-ESP32.");
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const expected = kidoBoardCodes[this.board];
    const signal = this.serial.signal;
    for (let attempt = 0; attempt < 5; attempt++) {
      signal.throwIfAborted();
      if (await this.probe(nonce, expected, signal)) return;
    }
    throw new Error("Bo chưa trả lời PING qua USB. Kiểm tra cổng COM và firmware KIDO-ESP32.");
  }

  private probe(nonce: string, expected: number, signal: AbortSignal) {
    return new Promise<boolean>((resolve, reject) => {
      let input = "";
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        this.serial.removeEventListener("data", receive);
      };
      const fail = (error: unknown) => { cleanup(); reject(error); };
      const abort = () => fail(signal.reason);
      const receive = (event: Event) => {
        input += (event as MessageEvent<string>).data;
        const lines = input.split("\n");
        input = (lines.pop() ?? "").slice(-256);
        for (const line of lines) {
          const response = /^KIDO\/1 PONG ([0-9a-f]{32}) ([1-3])\r?$/.exec(line);
          if (response?.[1] !== nonce) continue;
          if (Number(response[2]) !== expected) {
            fail(new Error("Bo USB không khớp với bo mạch đã chọn trong dự án."));
            return;
          }
          cleanup();
          resolve(true);
          return;
        }
      };
      const timer = setTimeout(() => { cleanup(); resolve(false); }, 850);
      signal.addEventListener("abort", abort, { once: true });
      this.serial.addEventListener("data", receive);
      void this.serial.write(`\nKIDO/1 PING ${nonce}\n`).catch(fail);
    });
  }
}
