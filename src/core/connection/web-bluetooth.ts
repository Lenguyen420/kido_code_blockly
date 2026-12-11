import type { ConnectionEvents } from "@/core/boards/connection";
import { canRunRoverProbe, runRoverBluetoothProbe, runRoverBluetoothProgram, type RoverBleProbe } from "@/core/micropython/rover-bluetooth-executor";
import { roverImport, roverStop } from "@/core/extensions/rover/adapter";
import type { ReplTransport } from "@/core/micropython/repl";
import { wait } from "@/core/runtime/interpreter";
import type { BoardId } from "@/types/studio";
import { BleResponse, encodeBleMessage, kidoBle, kidoBleProgram, kidoBoardCodes, supportsBleBoard, verifyBlePong } from "./ble-protocol";
import { kidoBleOta, readBleFirmwareIdentity, readBleOtaStatus, writeBleFirmware, type BleOtaLink, type BleOtaOptions } from "./ble-ota";
import { signOtaBoot } from "./ble-ota-authorization";
import type { FirmwareImage } from "@/types/compiler.types";

// The DOM library does not yet declare the Web Bluetooth API.
interface Characteristic extends EventTarget {
  value?: DataView;
  readonly properties?: { write: boolean; writeWithoutResponse: boolean };
  readValue(): Promise<DataView>;
  startNotifications(): Promise<Characteristic>;
  stopNotifications(): Promise<Characteristic>;
  writeValueWithResponse(value: BufferSource): Promise<void>;
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
}
interface GattServer {
  readonly connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<{ getCharacteristic(uuid: string): Promise<Characteristic> }>;
}
interface BluetoothDevice extends EventTarget { id: string; name?: string; gatt?: GattServer }
type BluetoothFilter = { services: string[] } | { namePrefix: string };

interface Bluetooth {
  requestDevice(options: ({ filters: BluetoothFilter[] } | { acceptAllDevices: true }) & {
    optionalServices?: string[];
  }): Promise<BluetoothDevice>;
}

export interface RoverBluetoothOptions {
  interruptRover?: boolean;
  scanAll?: boolean;
}

const roverUart = {
  service: "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
  receive: "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
  notify: "6e400003-b5a3-f393-e0a9-e50e24dcca9e",
  namePrefix: "ohstem-",
  chunkSize: 20,
};

// OhStem Yolo:Bit firmware brackets REPL transfers with these session bytes.
const ohstemRepl = { begin: "\x12", end: "\x13", namePrefix: "ohstem-yolobit" };
const updateKidoFirmware = "Bo đang dùng firmware BLE chưa hỗ trợ GATT trực tiếp. Hãy bấm Nạp chương trình qua USB, rồi chọn lại Bluetooth.";

function bluetooth() {
  return typeof navigator === "undefined" ? undefined : (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
}

interface Session {
  abort: AbortController;
  device?: BluetoothDevice;
  receive?: Characteristic;
  unsubscribe?: () => void;
  onFrame?: (frame: DataView) => void;
  completedProbe?: RoverBleProbe;
  runningProbe?: RoverBleProbe;
  testing?: boolean;
  ohstemReplOpen?: boolean;
  pendingWrite?: Promise<void>;
  programReceive?: Characteristic;
  programWriting?: boolean;
  ota?: BleOtaLink;
  otaWriting?: boolean;
  otaRestart?: boolean;
  program?: { cancel: AbortController; result: Promise<string[]> };
  stopping?: boolean;
  stopUnconfirmed?: boolean;
  cleanup?: string;
  ready: boolean;
}

function untilAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    void operation.then(
      (value) => { signal.removeEventListener("abort", abort); resolve(value); },
      (error: unknown) => { signal.removeEventListener("abort", abort); reject(error); },
    );
    if (signal.aborted) abort();
  });
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
}

function temporaryGattError(error: unknown) {
  return error instanceof DOMException && ["NetworkError", "UnknownError", "InvalidStateError"].includes(error.name);
}

function errorMessage(error: unknown, rover: boolean, device?: BluetoothDevice) {
  if (error instanceof DOMException) {
    if (error.name === "NotFoundError") {
      if (!rover) return "Chưa chọn thiết bị BLE hoặc không tìm thấy bo KIDO-ESP32.";
      return device
        ? `${device.name || "Thiết bị đã chọn"} không cung cấp đầy đủ dịch vụ hoặc kênh Bluetooth UART.`
        : "Chưa chọn bo Yolo:Bit. Nếu bo không xuất hiện, hãy ngắt kết nối trong OhStem App rồi thử Tìm cả bo đã đổi tên.";
    }
    if (error.name === "SecurityError" || error.name === "NotAllowedError") return "Trình duyệt từ chối quyền Bluetooth.";
    if (error.name === "TimeoutError") return rover
      ? "BLE quá thời gian chờ. Kiểm tra Bluetooth và thử kết nối lại Yolo:Bit."
      : "BLE quá thời gian chờ. Kiểm tra Bluetooth và thử kết nối lại bo KIDO-ESP32.";
    if (error.name === "NetworkError") return rover
      ? "Lỗi GATT. Ngắt kết nối Yolo:Bit khỏi ứng dụng khác rồi thử lại."
      : "Lỗi GATT. Kiểm tra bo đã chạy firmware KIDO-ESP32 mới và thử kết nối lại.";
  }
  return error instanceof Error ? error.message : "Không thể kết nối BLE.";
}

export class WebBluetoothTransport {
  private session?: Session;
  private nextId = 0;

  constructor(private readonly board: BoardId, private readonly events: ConnectionEvents & {
    debug?: (text: string) => void;
    programText?: (text: string) => void;
  }) {}

  private get rover() { return this.board === "yolobit-rover"; }
  get programAvailable() { return Boolean(this.session?.ready && this.session.programReceive); }
  get deviceName() { return this.session?.device?.name || (this.rover ? "Yolo:Bit" : "KIDO-ESP32"); }

  async connect({ interruptRover = false, scanAll = false }: RoverBluetoothOptions = {}) {
    if (this.session) return;
    const api = bluetooth();
    if (typeof window === "undefined" || !window.isSecureContext || !api) {
      this.events.status("disconnected", "BLE cần trình duyệt hỗ trợ Web Bluetooth trên HTTPS hoặc localhost.");
      return;
    }
    const session: Session = { abort: new AbortController(), ready: false };
    this.session = session;
    this.events.status("connecting");
    try {
      // Invoke the native chooser directly from the click, before the first await.
      const filters = [{ namePrefix: roverUart.namePrefix }, { services: [roverUart.service] }];
      const device = await api.requestDevice(this.rover
        ? { ...(scanAll ? { acceptAllDevices: true } : { filters }), optionalServices: [roverUart.service] }
        : { filters: [{ services: [kidoBle.service] }], optionalServices: [kidoBleProgram.service, kidoBleOta.service] });
      session.abort.signal.throwIfAborted();
      session.device = device;
      const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(45_000)]);
      const started = performance.now();
      for (let attempt = 0; ; attempt++) {
        try {
          await this.openGatt(session, device, signal, interruptRover);
          break;
        } catch (error) {
          signal.throwIfAborted();
          if (this.rover || attempt === 2 || !temporaryGattError(error)) throw error;
          this.clearGatt(session);
          device.gatt?.disconnect();
          await wait(750 * (attempt + 1), signal);
        }
      }
      session.ready = true;
      this.events.status("connected");
      if (!this.rover) this.events.debug?.(`Bluetooth Connect · ${Math.round(performance.now() - started)} ms`);
      return this.deviceName;
    } catch (error) {
      if (this.rover && this.session === session) this.events.debug?.(`GATT · ${error instanceof Error ? error.name + ": " + error.message : "Lỗi kết nối"}`);
      this.close(session, errorMessage(error, this.rover, session.device));
    }
  }

  private async openGatt(session: Session, device: BluetoothDevice, signal: AbortSignal, interruptRover = false) {
    const gatt = device.gatt;
    if (!gatt) throw new Error("Thiết bị không cung cấp GATT.");
    const lost = () => {
      if (session.otaRestart || (!this.rover && !session.ready)) this.clearGatt(session);
      else this.close(session, this.lostConnectionMessage());
    };
    device.addEventListener("gattserverdisconnected", lost);
    session.unsubscribe = () => device.removeEventListener("gattserverdisconnected", lost);
    const connecting = gatt.connect();
    void connecting.then(() => {
      if (session.abort.signal.aborted && this.session?.device !== device) gatt.disconnect();
    }).catch(() => {});
    const server = await untilAbort(connecting, signal);
    const profile = this.rover ? roverUart : kidoBle;
    const service = await untilAbort(server.getPrimaryService(profile.service), signal);
    if (!this.rover) {
      const pairing = await untilAbort(service.getCharacteristic(kidoBle.pairing), signal).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotFoundError") throw new Error(updateKidoFirmware);
        throw error;
      });
      const mode = await untilAbort(pairing.readValue(), signal);
      if (mode.byteLength !== 1 || mode.getUint8(0) !== kidoBle.directGatt) throw new Error(updateKidoFirmware);
    }
    session.receive = await untilAbort(service.getCharacteristic(profile.receive), signal);
    const notify = await untilAbort(service.getCharacteristic(profile.notify), signal);
    const onNotify = () => {
      const value = notify.value;
      if (!value || this.session !== session) return;
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      this.events.traffic("RX", this.rover ? this.frameLog(bytes, roverUart.notify, "Notification") : hex(bytes));
      session.onFrame?.(value);
    };
    notify.addEventListener("characteristicvaluechanged", onNotify);
    const unsubscribe = session.unsubscribe;
    session.unsubscribe = () => {
      notify.removeEventListener("characteristicvaluechanged", onNotify);
      unsubscribe?.();
    };
    await untilAbort(notify.startNotifications(), signal);
    if (this.rover) {
      this.events.debug?.(`B01 · GATT ${profile.service} · Notifications đã đăng ký.`);
      if (interruptRover) {
        await this.writeRover(session, "\x03", signal);
        await wait(200, signal);
      }
    } else {
      try {
        await this.exchangePing(session, AbortSignal.any([signal, AbortSignal.timeout(2500)]));
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof DOMException) || !["NotSupportedError", "TimeoutError"].includes(error.name)) throw error;
        // Some Windows GATT connections report a cached CCCD subscription after an ESP32 reboot.
        await untilAbort(notify.stopNotifications(), signal);
        await untilAbort(notify.startNotifications(), signal);
        await this.exchangePing(session, signal);
      }
      await this.openProgramService(session, server, signal);
      await this.openOtaService(session, server, signal);
    }
    signal.throwIfAborted();
    if (!server.connected) throw new Error(this.lostConnectionMessage());
  }

  async ping() {
    const session = this.session;
    if (this.rover || !session?.ready || session.onFrame || session.programWriting || session.otaWriting) return;
    try {
      await this.exchangePing(session, AbortSignal.any([session.abort.signal, AbortSignal.timeout(5_000)]));
      if (this.session !== session) return;
      if (!session.device?.gatt?.connected) {
        this.close(session, this.lostConnectionMessage());
        return;
      }
      return true;
    } catch (error) {
      this.close(session, errorMessage(error, false));
    }
  }

  async sendProgramText(text: string) {
    const session = this.session;
    if (!session?.ready || !session.programReceive || session.programWriting || session.onFrame || session.otaWriting) {
      throw new Error("Kênh văn bản BLE chưa sẵn sàng.");
    }
    const bytes = new TextEncoder().encode(text);
    if (!bytes.length || bytes.length > kidoBleProgram.maxBytes) {
      throw new Error(`Tin nhắn phải có từ 1 đến ${kidoBleProgram.maxBytes} byte UTF-8.`);
    }
    session.programWriting = true;
    const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(30_000)]);
    try {
      await untilAbort(session.programReceive.writeValueWithResponse(bytes), signal);
    } catch (error) {
      if (session.abort.signal.aborted) throw new Error("BLE đã ngắt kết nối.");
      if (signal.aborted) this.close(session, "Ghép đôi hoặc gửi văn bản BLE quá thời gian chờ.");
      throw new Error("Bo chưa nhận được tin nhắn BLE. Kiểm tra khối bật BLE và mã ghép đôi trong Serial Monitor.", { cause: error });
    } finally {
      session.programWriting = false;
    }
  }

  private async openOtaService(session: Session, server: GattServer, signal: AbortSignal) {
    const discovery = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
    try {
      const service = await untilAbort(server.getPrimaryService(kidoBleOta.service), discovery);
      const control = await untilAbort(service.getCharacteristic(kidoBleOta.control), discovery);
      const data = await untilAbort(service.getCharacteristic(kidoBleOta.data), discovery);
      const status = await untilAbort(service.getCharacteristic(kidoBleOta.status), discovery);
      const identity = await untilAbort(service.getCharacteristic(kidoBleOta.identity), discovery);
      const optional = (uuid: string) => untilAbort(service.getCharacteristic(uuid), discovery).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotFoundError") return undefined;
        throw error;
      });
      const permission = await optional(kidoBleOta.permission);
      const challenge = permission ? undefined : await optional(kidoBleOta.challenge);
      const bootProof = challenge && await untilAbort(service.getCharacteristic(kidoBleOta.bootProof), discovery);
      session.ota = { control, data, status, identity, challenge, bootProof, permission };
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof DOMException && error.name === "NotFoundError")) {
        this.events.debug?.("Chưa mở được dịch vụ Bluetooth OTA.");
      }
    }
  }

  firmwareUploader() {
    const session = this.session;
    if (!session?.ready || !session.ota || !supportsBleBoard(this.board)) return;
    const board = kidoBoardCodes[this.board];
    const link = session.ota;
    return async (firmware: FirmwareImage[], options: BleOtaOptions) => {
      const device = session.device;
      if (this.session !== session || !device?.gatt?.connected) throw new Error("Bluetooth đã ngắt kết nối. Hãy kết nối lại bo.");
      if (session.otaWriting || session.otaRestart || session.programWriting || session.onFrame) {
        throw new Error("Kênh Bluetooth đang bận. Hãy thử lại khi bo sẵn sàng.");
      }
      session.otaWriting = true;
      const signal = AbortSignal.any([options.signal, session.abort.signal]);
      try {
        const { expectedImage, activationError, activationStarted } = await writeBleFirmware(link, firmware, board, { ...options, signal }, untilAbort, () => {
          session.otaRestart = true;
          this.events.status("connecting");
          options.log("Đã xác minh ảnh OTA. Đang chờ ESP32 khởi động lại…");
        }, device.id);
        await this.confirmOtaBoot(session, device, expectedImage, signal, options, activationStarted, activationError);
        options.progress(100);
      } finally {
        session.otaRestart = false;
        session.otaWriting = false;
      }
    };
  }

  private async confirmOtaBoot(session: Session, device: BluetoothDevice, expected: { hash: Uint8Array; slot: number; signingKey?: CryptoKey },
    signal: AbortSignal, options: BleOtaOptions, started: number, activationError: unknown) {
    const gatt = device.gatt!;
    // Windows can report the GATT disconnect several seconds after the ESP32 has rebooted.
    while (gatt.connected && performance.now() - started < 12_000) await wait(100, signal);
    if (gatt.connected) {
      this.events.status("connected");
      throw new Error("Trình duyệt chưa nhận được tín hiệu ngắt Bluetooth sau lệnh khởi động lại.", { cause: activationError });
    }
    const reconnect = AbortSignal.any([signal, AbortSignal.timeout(35_000)]);
    try {
      while (!reconnect.aborted) {
        this.clearGatt(session);
        await wait(600, reconnect);
        try {
          await this.openGatt(session, device, AbortSignal.any([reconnect, AbortSignal.timeout(5_000)]));
          break;
        } catch {
          this.clearGatt(session);
          gatt.disconnect();
        }
      }
      reconnect.throwIfAborted();
      const link = session.ota;
      if (!link) throw new Error("Firmware sau khi khởi động thiếu dịch vụ OTA.");
      if (link.permission) {
        await untilAbort(link.permission.writeValueWithResponse(Uint8Array.of(2)), reconnect);
        while (!readBleOtaStatus(await untilAbort(link.status.readValue(), reconnect)).secured) await wait(250, reconnect);
      }
      let image = readBleFirmwareIdentity(await untilAbort(link.identity.readValue(), reconnect));
      while (image.state === 1) {
        await wait(300, reconnect);
        image = readBleFirmwareIdentity(await untilAbort(link.identity.readValue(), reconnect));
      }
      if (image.state !== 2 || image.slot !== expected.slot || !expected.hash.every((byte, i) => image.hash[i] === byte)) {
        throw new Error("Bo đã kết nối lại nhưng chưa chạy firmware mới. Có thể bo đã khôi phục firmware trước đó.");
      }
      if (expected.signingKey && !link.permission) {
        if (!link.bootProof) throw new Error("Bo không hỗ trợ xác thực ảnh sau khi khởi động.");
        const nonce = crypto.getRandomValues(new Uint8Array(16));
        const mac = await signOtaBoot(expected.signingKey, nonce, image);
        await untilAbort(link.bootProof.writeValueWithResponse(nonce), reconnect);
        const proof = await untilAbort(link.bootProof.readValue(), reconnect);
        if (proof.byteLength !== mac.length || !mac.every((byte, i) => proof.getUint8(i) === byte)) {
          throw new Error("Không xác thực được firmware trên bo sau khi khởi động lại.");
        }
      }
      options.timing("BLE OTA Restart", performance.now() - started, "bo đã xác nhận firmware đang chạy");
    } finally {
      if (this.session === session && gatt.connected && session.receive && !signal.aborted) {
        session.ready = true;
        this.events.status("connected");
      } else this.close(session, "Chưa xác nhận được ESP32 sau khi khởi động. Hãy kết nối Bluetooth lại để kiểm tra.");
    }
  }

  private async openProgramService(session: Session, server: GattServer, signal: AbortSignal) {
    const discovery = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
    try {
      const service = await untilAbort(server.getPrimaryService(kidoBleProgram.service), discovery);
      const receive = await untilAbort(service.getCharacteristic(kidoBleProgram.receive), discovery);
      const notify = await untilAbort(service.getCharacteristic(kidoBleProgram.notify), discovery);
      const enabled = await untilAbort(notify.readValue(), discovery);
      if (enabled.byteLength !== 1 || enabled.getUint8(0) !== 1) return;
      await untilAbort(notify.startNotifications(), discovery);
      const onText = () => {
        const frame = notify.value;
        if (this.session !== session || !frame?.byteLength || frame.byteLength > kidoBleProgram.maxBytes) return;
        try { this.events.programText?.(new TextDecoder("utf-8", { fatal: true }).decode(frame)); }
        catch { this.events.debug?.("Bỏ qua văn bản BLE không hợp lệ."); }
      };
      const unsubscribe = session.unsubscribe;
      notify.addEventListener("characteristicvaluechanged", onText);
      session.unsubscribe = () => {
        notify.removeEventListener("characteristicvaluechanged", onText);
        unsubscribe?.();
      };
      session.programReceive = receive;
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof DOMException && error.name === "NotFoundError")) {
        this.events.debug?.("Chưa mở được kênh văn bản BLE của chương trình.");
      }
    }
  }

  disconnect() {
    if (this.session) this.close(this.session);
  }

  private lostConnectionMessage() {
    return this.rover
      ? "Đã mất kết nối Bluetooth với Rover. Trạng thái động cơ chưa xác định."
      : "Đã mất kết nối Bluetooth.";
  }

  private clearGatt(session: Session) {
    session.unsubscribe?.();
    session.unsubscribe = undefined;
    session.ready = false;
    session.receive = undefined;
    session.programReceive = undefined;
    session.ota = undefined;
  }

  private close(session: Session, error?: string) {
    if (this.session !== session) return;
    this.session = undefined;
    if (this.rover) this.events.debug?.(error ?? "Đã ngắt kết nối Bluetooth.");
    session.abort.abort(error ? new Error(error) : undefined);
    this.clearGatt(session);
    try { session.device?.gatt?.disconnect(); }
    catch (failure) { error ??= errorMessage(failure, this.rover); }
    this.events.status("disconnected", error);
  }

  private frameLog(bytes: Uint8Array, uuid: string, mode: string) {
    return `${hex(bytes)} · ${bytes.byteLength} byte · ${uuid} · ${mode} · Text ${JSON.stringify(new TextDecoder().decode(bytes))}`;
  }

  private async writeRover(session: Session, value: string, signal: AbortSignal) {
    const characteristic = session.receive;
    if (!characteristic) throw new Error("Bluetooth UART chưa sẵn sàng.");
    const withoutResponse = characteristic.properties?.write === false && characteristic.properties.writeWithoutResponse;
    const bytes = new TextEncoder().encode(value);
    for (let offset = 0; offset < bytes.length; offset += roverUart.chunkSize) {
      signal.throwIfAborted();
      const packet = bytes.slice(offset, offset + roverUart.chunkSize);
      const write = (withoutResponse ? characteristic.writeValueWithoutResponse(packet) : characteristic.writeValueWithResponse(packet)).then(() => {
        if (this.session === session) this.events.traffic("TX", this.frameLog(packet, roverUart.receive, withoutResponse ? "Write Without Response" : "Write With Response"));
      });
      session.pendingWrite = write;
      try { await untilAbort(write, signal); }
      finally {
        const clear = () => { if (session.pendingWrite === write) session.pendingWrite = undefined; };
        void write.then(clear, clear);
      }
      if (offset + roverUart.chunkSize < bytes.length) await wait(45, signal);
    }
  }

  private async testRover(probe: RoverBleProbe) {
    const session = this.session;
    if (!this.rover || !session?.ready || session.runningProbe || session.program || session.stopping || !session.device?.gatt?.connected) return;
    if (!canRunRoverProbe(probe, session.completedProbe)) return;
    session.runningProbe = probe;
    try {
      const output = await this.roverTask(session, probe, 15_000, (transport, onPrompt) => runRoverBluetoothProbe(transport, probe, onPrompt));
      if (this.session !== session) return;
      if (!session.completedProbe || probe > session.completedProbe) session.completedProbe = probe;
      return { output, passed: session.completedProbe };
    } finally {
      session.runningProbe = undefined;
    }
  }

  async prepareRover(onProbe: (probe: RoverBleProbe) => void) {
    const session = this.session;
    if (!this.rover || !session?.ready || session.testing) return false;
    session.testing = true;
    try {
      for (const probe of ["B02", "B03", "B04", "B06"] as const) {
        if (this.session !== session) return false;
        onProbe(probe);
        if (!await this.testRover(probe)) return false;
      }
      return this.session === session;
    } finally {
      session.testing = false;
    }
  }

  async runRover(source: string, cleanup: string) {
    const session = this.session;
    if (!this.rover || session?.completedProbe !== "B06" || session.runningProbe || session.testing || session.program || session.stopping || session.stopUnconfirmed) return false;
    const cancel = new AbortController();
    session.cleanup = cleanup;
    const result = this.roverTask(session, "Chạy khối", 90_000,
      (transport, onPrompt) => runRoverBluetoothProgram(transport, source, 75_000, onPrompt), cancel.signal);
    session.program = { cancel, result };
    try {
      await result;
      if (cancel.signal.aborted || this.session !== session) return false;
      session.cleanup = undefined;
      return true;
    } catch (error) {
      if (cancel.signal.aborted || this.session !== session) return false;
      session.stopUnconfirmed = true;
      throw error;
    } finally {
      if (session.program?.result === result) session.program = undefined;
    }
  }

  async stopRover() {
    const session = this.session;
    if (!this.rover || session?.completedProbe !== "B06" || session.runningProbe || session.testing || session.stopping) return false;
    session.stopping = true;
    const program = session.program;
    program?.cancel.abort();
    try {
      await program?.result.catch(() => {});
      if (this.session !== session) return false;
      const interrupt = !!program || !!session.stopUnconfirmed;
      await this.roverTask(session, "Dừng", 15_000, async (transport, onPrompt) => {
        if (interrupt) {
          await transport.write("\x03");
          await wait(200, transport.signal);
        }
        return runRoverBluetoothProgram(transport, roverImport + "\n" + (session.cleanup ?? roverStop), 5_000, onPrompt);
      });
      session.cleanup = undefined;
      session.stopUnconfirmed = false;
      return this.session === session;
    } catch (error) {
      if (this.session !== session) return false;
      session.stopUnconfirmed = true;
      throw error;
    } finally {
      session.stopping = false;
    }
  }

  private async roverTask(session: Session, label: string, timeout: number,
    task: (transport: ReplTransport, onPrompt: () => void) => Promise<string[]>, cancel?: AbortSignal) {
    const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(timeout), ...(cancel ? [cancel] : [])]);
    const transport = Object.assign(new EventTarget(), { signal, write: (value: string) => this.writeRover(session, value, signal) });
    const decoder = new TextDecoder();
    session.onFrame = (frame) => {
      const data = decoder.decode(frame, { stream: true });
      if (data) transport.dispatchEvent(new MessageEvent("data", { data }));
    };
    let receivedPrompt = false;
    try {
      this.events.debug?.(`${label} · Đang chạy. Giới hạn chunk ${roverUart.chunkSize} byte.`);
      if (session.pendingWrite) await untilAbort(session.pendingWrite.catch(() => {}), signal);
      if (!session.ohstemReplOpen && session.device?.name?.toLowerCase().startsWith(ohstemRepl.namePrefix)) {
        await this.writeRover(session, ohstemRepl.begin, signal);
        session.ohstemReplOpen = true;
        await wait(100, signal);
      }
      const output = await task(transport, () => {
        receivedPrompt = true;
        this.events.debug?.("REPL · Đã nhận dấu nhắc >>>.");
      });
      signal.throwIfAborted();
      if (!session.device?.gatt?.connected) {
        this.close(session, this.lostConnectionMessage());
        throw new Error(this.lostConnectionMessage());
      }
      this.events.debug?.(`${label} · Hoàn thành · ${output.join(" → ")}`);
      return output;
    } catch (error) {
      if (this.session !== session || cancel?.aborted) throw error;
      if (!session.device?.gatt?.connected) {
        this.close(session, this.lostConnectionMessage());
        throw error;
      }
      const detail = error instanceof DOMException && error.name === "TimeoutError"
        ? receivedPrompt ? "Hết thời gian chờ kết quả thực thi." : "Hết thời gian chờ dấu nhắc >>>."
        : errorMessage(error, true, session.device);
      const message = (label === "Chạy khối" || label === "Dừng") && receivedPrompt
        ? `${detail} Trạng thái động cơ chưa xác định. Hãy kiểm tra Rover trực tiếp.` : detail;
      this.events.debug?.(`${label} · Lỗi · ${message}`);
      throw new Error(message, { cause: error });
    } finally {
      if (session.ohstemReplOpen && !cancel?.aborted && !signal.aborted && session.device?.gatt?.connected) {
        const closing = AbortSignal.any([session.abort.signal, AbortSignal.timeout(2_000)]);
        try {
          await this.writeRover(session, ohstemRepl.end, closing);
          session.ohstemReplOpen = false;
        } catch (error) {
          if (this.session === session) this.events.debug?.(`REPL · Lỗi đóng phiên OhStem · ${errorMessage(error, true, session.device)}`);
        }
      }
      session.onFrame = undefined;
    }
  }

  private async exchangePing(session: Session, signal: AbortSignal) {
    const characteristic = session.receive;
    if (session.onFrame || !characteristic || !supportsBleBoard(this.board)) throw new Error("BLE chưa sẵn sàng gửi PING.");
    this.nextId = this.nextId % 65535 + 1;
    const nonce = crypto.getRandomValues(new Uint8Array(kidoBle.nonceSize));
    const incoming = new BleResponse(this.nextId);
    const response = new Promise<{ opcode: number; payload: Uint8Array }>((resolve, reject) => {
      session.onFrame = (frame) => {
        try { const message = incoming.accept(frame); if (message) resolve(message); }
        catch (error) { reject(error); }
      };
    });
    const send = async () => {
      for (const frame of encodeBleMessage(kidoBle.ping, this.nextId, nonce)) {
        signal.throwIfAborted();
        await untilAbort(characteristic.writeValueWithResponse(frame), signal);
        this.events.traffic("TX", hex(frame));
      }
    };
    try {
      const [, message] = await Promise.all([send(), untilAbort(response, signal)]);
      verifyBlePong(message, nonce, this.board);
    } finally {
      session.onFrame = undefined;
    }
  }
}
