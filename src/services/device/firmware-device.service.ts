import { EspIdfBootloaderError, flashEspIdf } from "@/core/connection/esp-idf-flash";
import { requestBrowserSerialPort, WebSerialConnection } from "@/core/connection/web-serial";
import type { ConnectionEvents } from "@/core/boards/connection";

const baud = 115200;

export class FirmwareDevice {
  private readonly monitor: WebSerialConnection;

  constructor(events: ConnectionEvents) {
    this.monitor = new WebSerialConnection(events);
  }

  choosePort() {
    return requestBrowserSerialPort();
  }

  openMonitor(port: SerialPort) {
    return this.monitor.connect(baud, port);
  }

  closeMonitor() {
    return this.monitor.disconnect();
  }

  readonly flash = flashEspIdf;
}

export { EspIdfBootloaderError };
