import type { ConnectionEvents } from "@/core/boards/connection";
import { kidoBoardCodes, supportsBleBoard } from "./ble-protocol";
import { WebSerialConnection } from "./web-serial";
import type { BoardId } from "@/types/studio";

export class KidoUsbConnection {
  private readonly serial: WebSerialConnection;

  constructor(private readonly board: BoardId, private readonly events: ConnectionEvents) {
    this.serial = new WebSerialConnection({
      status: (status, error) => {
        if (status !== "connected") events.status(status, error);
      },
      traffic: events.traffic,
    });
  }

  async connect() {
    try {
      await this.serial.connect(115200);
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
