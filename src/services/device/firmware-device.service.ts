import { EspIdfBootloaderError, flashEspIdf } from "@/core/connection/esp-idf-flash";
import { readBlePairingCodes } from "@/core/connection/ble-protocol";
import { claimSerialPort, grantedBrowserSerialPorts, requestBrowserSerialPort, WebSerialConnection } from "@/core/connection/web-serial";
import type { ConnectionEvents } from "@/core/boards/connection";

const baud = 115200;

export class FirmwareDevice {
  private readonly monitor: WebSerialConnection;
  private lastPort?: SerialPort;

  constructor(events: ConnectionEvents) {
    let pending = "";
    this.monitor = new WebSerialConnection({
      status(status, error) {
        if (status === "disconnected") pending = "";
        events.status(status, error);
      },
      traffic(direction, text) {
        if (direction === "TX") {
          if (!text.startsWith("KIDO/1 OTAKEY ")) events.traffic(direction, text);
          return;
        }
        const lines = (pending + text).split("\n");
        pending = (lines.pop() ?? "").slice(0, 4096);
        for (const line of lines) {
          if (line && !line.startsWith("KIDO/1 OTAKEY ")) events.traffic(direction, line);
        }
      },
    });
  }

  async choosePort() {
    const selected = await requestBrowserSerialPort();
    this.lastPort = selected;
    return selected;
  }

  openMonitor(port: SerialPort) {
    return this.monitor.connect(baud, port);
  }

  closeMonitor() {
    return this.monitor.disconnect();
  }

  async watchPairingCode(onCode: (code: string) => void, signal: AbortSignal) {
    const port = await this.openPairingPort(signal);
    if (!port) return;
    const read = readBlePairingCodes(onCode);
    const receive = (event: Event) => read((event as MessageEvent<string>).data);
    port.connection.addEventListener("data", receive);
    return async () => {
      port.connection.removeEventListener("data", receive);
      await port.close();
    };
  }

  async readOtaKey(signal: AbortSignal) {
    const port = await this.openPairingPort(signal);
    if (!port) return;
    const { connection, close } = port;
    const nonce = crypto.randomUUID().replaceAll("-", "");
    const deadline = AbortSignal.any([signal, connection.signal, AbortSignal.timeout(2500)]);
    const response = Promise.withResolvers<Uint8Array<ArrayBuffer>>();
    const abort = () => response.reject(deadline.reason);
    const prefix = `KIDO/1 OTAKEY ${nonce} `;
    let pending = "";
    const receive = (event: Event) => {
      const lines = (pending + (event as MessageEvent<string>).data).split("\n");
      pending = (lines.pop() ?? "").slice(-160);
      for (const line of lines) {
        if (!line.startsWith(prefix)) continue;
        const key = line.slice(prefix.length).trimEnd();
        if (/^[0-9a-f]{64}$/.test(key)) {
          response.resolve(Uint8Array.from({ length: 32 }, (_, i) => parseInt(key.slice(i * 2, i * 2 + 2), 16)));
        }
      }
    };
    connection.addEventListener("data", receive);
    deadline.addEventListener("abort", abort, { once: true });
    if (deadline.aborted) abort();
    try {
      const [raw] = await Promise.all([response.promise, connection.write(`KIDO/1 OTAKEY ${nonce}\n`)]);
      try {
        const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        return { key, close };
      } finally {
        raw.fill(0);
      }
    } catch {
      await close();
      signal.throwIfAborted();
    } finally {
      connection.removeEventListener("data", receive);
      deadline.removeEventListener("abort", abort);
    }
  }

  private async openPairingPort(signal: AbortSignal) {
    signal.throwIfAborted();
    if (this.monitor.connected) return { connection: this.monitor, close: async () => {} };
    const granted = await grantedBrowserSerialPorts();
    signal.throwIfAborted();
    const usb = granted.filter((port) => port.getInfo().usbVendorId !== undefined);
    const selected = this.lastPort && granted.includes(this.lastPort) ? this.lastPort
      : usb.length === 1 ? usb[0] : undefined;
    if (!selected) return;

    const connection = new WebSerialConnection({ status() {}, traffic() {} });
    const close = () => connection.disconnect();
    try {
      await connection.connect(baud, selected);
      if (connection.connected && !signal.aborted) return { connection, close };
    } catch {
      // Bluetooth authorization can still use a bond when the USB port is unavailable.
    }
    await close();
    signal.throwIfAborted();
  }

  async flash(...[port, board, firmware, log, progress, options]: Parameters<typeof flashEspIdf>) {
    await this.closeMonitor();
    options?.signal.throwIfAborted();
    const release = claimSerialPort(port);
    try { return await flashEspIdf(port, board, firmware, log, progress, options); }
    finally { release(); }
  }
}

export { EspIdfBootloaderError };
