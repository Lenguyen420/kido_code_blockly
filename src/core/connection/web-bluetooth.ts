import { isYolobit } from "@/core/boards/yolobit";
import type { ConnectionEvents } from "@/core/boards/connection";
import { runRoverBluetoothProbe, runRoverBluetoothProgram, uploadRoverBluetoothProgram, type RoverBleProbe, type RoverBleTransport } from "@/core/micropython/rover-bluetooth-executor";
import { roverImport, roverStop } from "@/core/extensions/rover/adapter";
import { wait } from "@/core/runtime/interpreter";
import type { BoardId } from "@/types/studio";
import { BleResponse, encodeBleMessage, kidoBle, kidoBleProgram, kidoBoardCodes, supportsBleBoard, verifyBlePong } from "./ble-protocol";
import { kidoBleOta, readBleFirmwareIdentity, readBleOtaStatus, requestBlePermission, writeBleFirmware, type BleOtaLink, type BleOtaOptions } from "./ble-ota";
import { signOtaBoot } from "./ble-ota-authorization";
import type { FirmwareImage } from "@/types/compiler.types";
import { checkYolobitDrivers } from "@/core/extensions/yolobit-kits";
import { live, type LiveLink } from "./esp32-live";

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
type BluetoothFilter = { services: string[] };

interface Bluetooth {
  requestDevice(options: ({ filters: BluetoothFilter[] } | { acceptAllDevices: true }) & {
    optionalServices?: string[];
  }): Promise<BluetoothDevice>;
}

const roverUart = {
  service: "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
  receive: "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
  notify: "6e400003-b5a3-f393-e0a9-e50e24dcca9e",
  chunkSize: 20,
};

// OhStem Yolo:Bit firmware brackets REPL transfers with these session bytes.
const ohstemRepl = { begin: "\x12", end: "\x13", refreshAfter: 6_000 };
const updateKidoFirmware = "Bo đang dùng firmware BLE chưa hỗ trợ GATT trực tiếp. Hãy bấm Nạp chương trình qua USB, rồi chọn lại Bluetooth.";

function bluetooth() {
  return typeof navigator === "undefined" ? undefined : (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
}

interface Session {
  abort: AbortController;
  device?: BluetoothDevice;
  receive?: Characteristic;
  protectedReceive?: Characteristic;
  liveVerified?: boolean;
  unsubscribe?: () => void;
  onFrame?: (frame: DataView) => void;
  completedProbe?: RoverBleProbe;
  runningProbe?: RoverBleProbe;
  repl: RoverBleTransport["repl"];
  testing?: boolean;
  uploading?: boolean;
  uploadPace?: "fast" | "conservative";
  ohstemReplOpen?: boolean;
  pendingWrite?: Promise<void>;
  programReceive?: Characteristic;
  programWriting?: boolean;
  ota?: BleOtaLink;
  otaWriting?: boolean;
  provisionTicket?: Uint8Array;
  otaRestart?: boolean;
  program?: { cancel: AbortController; result: Promise<string[]> };
  stopping?: boolean;
  stopUnconfirmed?: boolean;
  cleanup?: string;
  roverCleanup?: boolean;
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
        : "Chưa chọn bo Yolo:Bit. Nếu bo không xuất hiện, hãy ngắt kết nối trong OhStem App rồi thử lại.";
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

  private get rover() { return isYolobit(this.board); }
  get programAvailable() { return Boolean(this.session?.ready && this.session.programReceive); }
  get deviceName() { return this.session?.device?.name || (this.rover ? "Yolo:Bit" : "KIDO-ESP32"); }
  get roverStopUnconfirmed() { return this.session?.stopUnconfirmed === true; }

  async connect() {
    if (this.session) return;
    const api = bluetooth();
    if (typeof window === "undefined" || !window.isSecureContext || !api) {
      this.events.status("disconnected", "BLE cần trình duyệt hỗ trợ Web Bluetooth trên HTTPS hoặc localhost.");
      return;
    }
    const session: Session = { abort: new AbortController(), ready: false, repl: {} };
    this.session = session;
    this.events.status("connecting");
    try {
      // Invoke the native chooser directly from the click, before the first await.
      const device = await api.requestDevice(this.rover
        ? { acceptAllDevices: true, optionalServices: [roverUart.service] }
        : { filters: [{ services: [kidoBle.service] }], optionalServices: [kidoBleProgram.service, kidoBleOta.service] });
      session.abort.signal.throwIfAborted();
      session.device = device;
      const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(45_000)]);
      const started = performance.now();
      for (let attempt = 0; ; attempt++) {
        try {
          await this.openGatt(session, device, signal);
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

  private async openGatt(session: Session, device: BluetoothDevice, signal: AbortSignal, timing?: BleOtaOptions["timing"]) {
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
    const started = performance.now();
    const server = await untilAbort(connecting, signal);
    const connected = performance.now();
    timing?.("BLE reconnect", connected - started);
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
    } else {
      try {
        await this.exchangePing(session, AbortSignal.any([signal, AbortSignal.timeout(2500)]));
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof DOMException) || !["NetworkError", "UnknownError", "NotSupportedError", "TimeoutError"].includes(error.name)) throw error;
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
    timing?.("GATT", performance.now() - connected);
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
      session.provisionTicket = undefined;
      session.otaWriting = true;
      const signal = AbortSignal.any([options.signal, session.abort.signal]);
      try {
        const result = await writeBleFirmware(link, firmware, board, { ...options, signal }, untilAbort, () => {
          session.otaRestart = true;
          this.events.status("connecting");
          options.log("Đã xác minh ảnh OTA. Đang chờ ESP32 khởi động lại…");
        }, device.id);
        if (!result) return "unchanged" as const;
        await this.confirmOtaBoot(session, device, result.expectedImage, signal, options, result.activationStarted, result.activationError);
        session.provisionTicket = result.ticket;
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
    // An acknowledged activation has already selected the boot slot. On Windows
    // a remote disconnect can otherwise take the entire supervision timeout.
    if (!activationError && gatt.connected) gatt.disconnect();
    if (gatt.connected) {
      const disconnected = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
      const event = new Promise<void>(resolve => {
        device.addEventListener("gattserverdisconnected", () => resolve(), { once: true, signal: disconnected });
      });
      try {
        await untilAbort(event, disconnected);
      } catch (error) {
        signal.throwIfAborted();
        this.events.status("connected");
        throw new Error("Trình duyệt chưa nhận được tín hiệu ngắt Bluetooth sau lệnh khởi động lại.", { cause: activationError ?? error });
      }
    }
    options.timing("BLE disconnect", performance.now() - started);
    const reconnect = AbortSignal.any([signal, AbortSignal.timeout(35_000)]);
    try {
      if (!activationError && performance.now() - started < 900)
        await wait(900 - (performance.now() - started), reconnect);
      while (!reconnect.aborted) {
        this.clearGatt(session);
        try {
          await this.openGatt(session, device, AbortSignal.any([reconnect, AbortSignal.timeout(5_000)]), options.timing);
          break;
        } catch {
          this.clearGatt(session);
          gatt.disconnect();
          await wait(150, reconnect);
        }
      }
      reconnect.throwIfAborted();
      const link = session.ota;
      const identityStarted = performance.now();
      if (!link) throw new Error("Firmware sau khi khởi động thiếu dịch vụ OTA.");
      if (link.permission) {
        await untilAbort(link.permission.writeValueWithResponse(Uint8Array.of(2)), reconnect);
        while (!readBleOtaStatus(await untilAbort(link.status.readValue(), reconnect)).secured) await wait(40, reconnect);
      }
      let image = readBleFirmwareIdentity(await untilAbort(link.identity.readValue(), reconnect));
      while (image.state === 1) {
        await wait(60, reconnect);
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
      options.timing("BLE identity", performance.now() - identityStarted);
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
      session.protectedReceive = receive;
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
    session.protectedReceive = undefined;
    session.liveVerified = false;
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
    const fastUpload = session.uploading && session.uploadPace === "fast" && session.repl.mode === "raw";
    const packetDelay = fastUpload && value.length > 1 ? 20 : 45;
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
      if (session.uploading || offset + roverUart.chunkSize < bytes.length) await wait(packetDelay, signal);
    }
  }

  private async testRover(probe: RoverBleProbe) {
    const session = this.session;
    if (!this.rover || !session?.ready || session.runningProbe || session.program || session.stopping || !session.device?.gatt?.connected) return;
    session.runningProbe = probe;
    try {
      await this.roverTask(session, probe, 15_000, (transport, onPrompt) => runRoverBluetoothProbe(transport, probe, onPrompt));
      if (this.session !== session) return;
      if (!session.completedProbe || probe > session.completedProbe) session.completedProbe = probe;
      return true;
    } catch (error) {
      if ((probe === "B04" || probe === "B06") && this.session === session) {
        throw new Error(`Không xác minh được thư viện Rover trên bo. ${errorMessage(error, true, session.device)}`, { cause: error });
      }
      throw error;
    } finally {
      session.runningProbe = undefined;
    }
  }

  async prepareRover(onProbe: (probe: RoverBleProbe) => void, requiresRover = true) {
    const session = this.session;
    if (!this.rover || !session?.ready || session.testing || session.uploading) return false;
    const target = requiresRover ? "B06" : "B03";
    if (session.completedProbe && session.completedProbe >= target) return true;
    session.testing = true;
    try {
      for (const probe of ["B02", "B03", "B04", "B06"] as const) {
        if (this.session !== session) return false;
        if (session.completedProbe && probe <= session.completedProbe) continue;
        onProbe(probe);
        if (!await this.testRover(probe)) return false;
        if (probe === target) break;
      }
      return this.session === session;
    } finally {
      session.testing = false;
    }
  }

  async uploadRover(source: string, dependencies: string[] = []) {
    const session = this.session;
    if (!this.rover || !session?.completedProbe || session.completedProbe < "B03" || session.testing || session.uploading || session.program || session.stopping || session.stopUnconfirmed) {
      throw new Error("Yolo:Bit chưa sẵn sàng nạp chương trình qua Bluetooth.");
    }
    const bytes = new TextEncoder().encode(source);
    session.uploading = true;
    try {
      if (dependencies.length) await this.verifyRoverDrivers(session, dependencies);
      const fast = session.uploadPace !== "conservative" && session.receive?.properties?.write === true;
      if (fast) session.uploadPace = "fast";
      await this.roverTask(session, "Nạp chương trình", 30_000 + bytes.length * 25,
        (transport, onPrompt, refreshSession) => uploadRoverBluetoothProgram(transport, bytes, onPrompt, refreshSession, {
          fast,
          onBackoff: () => { session.uploadPace = "conservative"; },
        }));
      return this.session === session;
    } finally {
      session.uploading = false;
      if (session.uploadPace === "fast") session.uploadPace = undefined;
    }
  }

  async runRover(source: string, cleanup: string, usesRover = true, dependencies: string[] = []) {
    const session = this.session;
    if (!this.rover || !session?.completedProbe || session.completedProbe < "B03" || session.runningProbe || session.testing || session.uploading || session.program || session.stopping || session.stopUnconfirmed) return false;
    const cancel = new AbortController();
    const result = (async () => {
      if (dependencies.length) await this.verifyRoverDrivers(session, dependencies, cancel.signal);
      cancel.signal.throwIfAborted();
      return this.roverTask(session, "Chạy khối", 90_000,
        (transport, onPrompt) => runRoverBluetoothProgram(transport, source, 75_000, () => {
          session.cleanup = cleanup;
          session.roverCleanup = usesRover;
          onPrompt();
        }), cancel.signal);
    })();
    session.program = { cancel, result };
    try {
      await result;
      if (cancel.signal.aborted || this.session !== session) return false;
      session.cleanup = undefined;
      return true;
    } catch (error) {
      if (cancel.signal.aborted || this.session !== session) return false;
      session.stopUnconfirmed = session.cleanup !== undefined;
      throw error;
    } finally {
      if (session.program?.result === result) session.program = undefined;
    }
  }

  async stopRover() {
    const session = this.session;
    if (!this.rover || !session?.completedProbe || session.completedProbe < "B03" || session.runningProbe || session.testing || session.uploading || session.stopping) return false;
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
        const useRover = session.roverCleanup ?? session.completedProbe === "B06";
        return runRoverBluetoothProgram(transport, (useRover ? roverImport + "\n" : "") + (session.cleanup ?? (useRover ? roverStop : "pass")), 5_000, onPrompt);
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

  private async verifyRoverDrivers(session: Session, dependencies: string[], cancel?: AbortSignal) {
    try {
      await this.roverTask(session, "Kiểm tra driver", 15_000, (transport, onPrompt) =>
        runRoverBluetoothProgram(transport, checkYolobitDrivers(dependencies), 5_000, onPrompt), cancel);
    } catch (error) {
      if (this.session !== session || cancel?.aborted) throw error;
      throw new Error(`Kiểm tra driver thất bại. Cài qua USB MicroPython: ${dependencies.join(", ")}.`, { cause: error });
    }
  }

  private async roverTask(session: Session, label: string, timeout: number,
    task: (transport: RoverBleTransport, onPrompt: () => void, refreshSession: () => Promise<void>) => Promise<string[]>, cancel?: AbortSignal) {
    const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(timeout), ...(cancel ? [cancel] : [])]);
    const transport = Object.assign(new EventTarget(), { signal, repl: session.repl, write: async (value: string) => {
      if (!session.uploading && value.length > 1) await refreshSession();
      await this.writeRover(session, value, signal);
    } });
    const decoder = new TextDecoder();
    session.onFrame = (frame) => {
      const data = decoder.decode(frame, { stream: true });
      if (data) transport.dispatchEvent(new MessageEvent("data", { data }));
    };
    let receivedPrompt = false;
    let openedAt = performance.now();
    const refreshSession = async () => {
      if (performance.now() - openedAt < ohstemRepl.refreshAfter) return;
      await this.writeRover(session, ohstemRepl.end, signal);
      session.ohstemReplOpen = false;
      await wait(50, signal);
      await this.writeRover(session, ohstemRepl.begin, signal);
      session.ohstemReplOpen = true;
      openedAt = performance.now();
      await wait(100, signal);
    };
    try {
      this.events.debug?.(`${label} · Đang chạy. Giới hạn chunk ${roverUart.chunkSize} byte.`);
      if (session.pendingWrite) await untilAbort(session.pendingWrite.catch(() => {}), signal);
      if (!session.ohstemReplOpen) {
        await this.writeRover(session, ohstemRepl.begin, signal);
        session.ohstemReplOpen = true;
        openedAt = performance.now();
        await wait(100, signal);
      }
      const output = await task(transport, () => {
        receivedPrompt = true;
        this.events.debug?.(`REPL · Đã mở ${session.repl.mode === "raw" ? "Raw REPL" : "Friendly REPL"}.`);
      }, refreshSession);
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
        ? receivedPrompt ? "Hết thời gian chờ kết quả thực thi." : "Hết thời gian chờ phản hồi MicroPython REPL."
        : errorMessage(error, true, session.device);
      const message = (label === "Chạy khối" || label === "Dừng") && receivedPrompt
        ? `${detail} Trạng thái động cơ chưa xác định. Hãy kiểm tra Rover trực tiếp.` : detail;
      this.events.debug?.(`${label} · Lỗi · ${message}`);
      throw new Error(message, { cause: error });
    } finally {
      if (session.ohstemReplOpen && !cancel?.aborted && !session.abort.signal.aborted && session.device?.gatt?.connected) {
        const closing = AbortSignal.any([session.abort.signal, AbortSignal.timeout(2_000)]);
        try {
          if (session.pendingWrite) await untilAbort(session.pendingWrite.catch(() => {}), closing);
          await this.writeRover(session, ohstemRepl.end, closing);
          session.ohstemReplOpen = false;
        } catch (error) {
          if (this.session === session) this.events.debug?.(`REPL · Lỗi đóng phiên OhStem · ${errorMessage(error, true, session.device)}`);
        }
      }
      session.onFrame = undefined;
    }
  }

  provisioningConnection(log: (message: string) => void, afterFlash = false): LiveLink {
    const session = this.session;
    const permission = session?.ota?.permission;
    if (!session?.ready || !permission) {
      throw new Error("Firmware chưa hỗ trợ cấu hình Ichi bằng BOOT. Hãy cập nhật firmware qua Bluetooth OTA.");
    }
    const signal = session.abort.signal;
    let ticket = afterFlash ? session.provisionTicket : undefined;
    session.provisionTicket = undefined;
    let authorized = false;
    const execute = <T>(operation: () => Promise<T>, timeout = 8000) => {
      signal.throwIfAborted();
      return untilAbort(operation(), AbortSignal.any([signal, AbortSignal.timeout(timeout)]));
    };
    const connection: LiveLink = { signal, exchange: async (payload) => {
      if (session.otaWriting || session.programWriting || session.onFrame) throw new Error("BLE đang xử lý yêu cầu khác.");
      const op = payload[0];
      const maximum = op === 0x71 ? 3 + (connection.provisionChunk ?? 6) : live.requestSize;
      if (payload.length < live.requestSize || payload.length > maximum || op < 0x70 || op > 0x74)
        throw new Error("Lệnh cấu hình Ichi không hợp lệ.");
      if (!authorized || op === 0x73) {
        if (op !== 0x70 && op !== 0x74 && op !== 0x73) throw new Error("Cần xác nhận BOOT trước khi cấu hình.");
        const status = readBleOtaStatus(await execute(() => session.ota!.status.readValue()));
        if (!status.provisioning) throw new Error("Hãy cập nhật firmware qua Bluetooth OTA để cấu hình bằng BOOT.");
        let resumed = false;
        if (ticket && status.resumeProvision && status.secured && op !== 0x73) {
          const request = Uint8Array.of(5, ...ticket);
          try {
            await execute(() => permission.writeValueWithResponse(request));
            const reply = await execute(() => permission.readValue());
            resumed = reply.byteLength === 1 && reply.getUint8(0) === 3;
          } catch {
            signal.throwIfAborted();
          } finally {
            request.fill(0);
          }
        }
        ticket?.fill(0);
        ticket = undefined;
        if (!resumed) await requestBlePermission(permission, op === 0x73 ? 4 : 3, signal, log, execute);
        else log("Tiếp tục cấu hình Ichi IoT với quyền BOOT vừa xác nhận.");
        const secured = readBleOtaStatus(await execute(() => session.ota!.status.readValue()));
        if (!secured.secured) {
          throw new Error("Kết nối Bluetooth chưa được mã hóa.");
        }
        connection.provisionChunk = secured.provisionChunk;
        authorized = true;
      }
      const frame = new Uint8Array(payload);
      try {
        await execute(() => permission.writeValueWithResponse(frame));
        const reply = await execute(() => permission.readValue());
        if (reply.byteLength !== live.responseSize) throw new Error("Phản hồi cấu hình BLE không hợp lệ.");
        if (op === 0x72 || op === 0x73 || reply.getUint8(0)) authorized = false;
        return new Uint8Array(reply.buffer, reply.byteOffset, reply.byteLength);
      } catch (error) {
        authorized = false;
        await execute(() => permission.writeValueWithResponse(Uint8Array.of(0))).catch(() => {});
        throw error;
      } finally {
        frame.fill(0);
      }
    } };
    return connection;
  }

  liveConnection(): LiveLink {
    const session = this.session;
    if (this.rover || !session?.ready || !session.receive) throw new Error("BLE ESP32 chưa kết nối.");
    const { receive, protectedReceive } = session;
    const outdated = "Firmware chưa hỗ trợ Live Runtime. Hãy nạp firmware mới qua USB rồi kết nối lại.";
    return { signal: session.abort.signal, exchange: async (payload, sensitive = false) => {
      const mayPair = !session.liveVerified || payload[0] === live.begin || sensitive;
      const signal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(mayPair ? 30_000 : 1400)]);
      try {
        if (session.otaWriting || session.programWriting || session.onFrame) throw new Error("BLE đang xử lý yêu cầu khác.");
        if (!protectedReceive) throw new Error(outdated);
        if (!session.liveVerified) {
          const capability = await this.exchange(session, receive, live.probe, Uint8Array.of(kidoBle.version), signal);
          if (capability.opcode !== live.capabilities || capability.payload.length !== 1 || capability.payload[0] !== kidoBle.version) {
            throw new Error(outdated);
          }
          session.liveVerified = true;
        }
        const message = await this.exchange(session, protectedReceive, live.request, payload, signal, live.bleMarker, sensitive);
        if (message.opcode !== live.response) throw new Error("Phản hồi BLE Live Runtime không hợp lệ.");
        return message.payload;
      } catch (error) {
        if (!session.abort.signal.aborted && signal.aborted) {
          // A timed-out platform GATT write can still be pending. Close it before sending any other command.
          this.close(session, "ESP32 không trả ACK Live Runtime qua BLE.");
        }
        if (mayPair && session.liveVerified && !signal.aborted && error instanceof DOMException &&
          ["NetworkError", "UnknownError", "NotSupportedError", "SecurityError", "NotAllowedError"].includes(error.name)) {
          throw new Error("Kênh BLE điều khiển và cấu hình cần ghép đôi bằng mã. Nếu Windows đã ghép đôi không dùng mã, hãy xóa ghép đôi cũ của KIDO-ESP32, kết nối lại và nhập mã trên Serial Monitor.");
        }
        throw error;
      }
    } };
  }

  private async exchangePing(session: Session, signal: AbortSignal) {
    const characteristic = session.receive;
    if (!characteristic || !supportsBleBoard(this.board)) throw new Error("BLE chưa sẵn sàng gửi PING.");
    const nonce = crypto.getRandomValues(new Uint8Array(kidoBle.nonceSize));
    verifyBlePong(await this.exchange(session, characteristic, kidoBle.ping, nonce, signal), nonce, this.board);
  }

  private async exchange(session: Session, characteristic: Characteristic, opcode: number, payload: Uint8Array, signal: AbortSignal, marker?: number, sensitive = false) {
    if (session.onFrame) throw new Error("BLE đang xử lý yêu cầu khác.");
    const id = this.nextId = this.nextId % 65535 + 1;
    const incoming = new BleResponse(id);
    const response = new Promise<{ opcode: number; payload: Uint8Array }>((resolve, reject) => {
      session.onFrame = (frame) => {
        try { const message = incoming.accept(frame); if (message) resolve(message); }
        catch (error) { reject(error); }
      };
    });
    const send = async () => {
      for (const frame of encodeBleMessage(opcode, id, payload)) {
        signal.throwIfAborted();
        const packet = marker === undefined ? frame : Uint8Array.of(marker, ...frame);
        try {
          await untilAbort(characteristic.writeValueWithResponse(packet), signal);
          if (!sensitive) this.events.traffic("TX", hex(packet));
        } finally {
          if (sensitive) { frame.fill(0); packet.fill(0); }
        }
      }
    };
    try {
      const [, message] = await Promise.all([send(), untilAbort(response, signal)]);
      return message;
    } finally {
      session.onFrame = undefined;
    }
  }
}
