import type { FirmwareImage } from "@/types/compiler.types";
import { wait } from "@/core/runtime/interpreter";
import { createOtaCipher, encryptOtaSector, loadOtaKey, signOtaImage } from "./ble-ota-authorization";
import { compressOtaSector, hasOtaCrc, otaCommand, otaSectorFrames, otaSectorSize, otaVersion } from "./ble-ota-protocol";
import { copyFrame, loadOtaBase, planDelta, rememberOtaImage } from "./ble-ota-delta";

export const kidoBleOta = {
  service: "7da10021-4db8-4662-b149-2f6bec462f7e",
  control: "7da10022-4db8-4662-b149-2f6bec462f7e",
  data: "7da10023-4db8-4662-b149-2f6bec462f7e",
  status: "7da10024-4db8-4662-b149-2f6bec462f7e",
  identity: "7da10025-4db8-4662-b149-2f6bec462f7e",
  challenge: "7da10026-4db8-4662-b149-2f6bec462f7e",
  bootProof: "7da10027-4db8-4662-b149-2f6bec462f7e",
  permission: "7da10028-4db8-4662-b149-2f6bec462f7e",
};

type Writable = { writeValueWithResponse(value: BufferSource): Promise<void> };
export type BleOtaLink = {
  control: Writable;
  data: Writable & {
    properties?: { writeWithoutResponse: boolean };
    writeValueWithoutResponse(value: BufferSource): Promise<void>;
  };
  status: Writable & { readValue(): Promise<DataView> };
  identity: { readValue(): Promise<DataView> };
  challenge?: { readValue(): Promise<DataView> };
  bootProof?: Writable & { readValue(): Promise<DataView> };
  permission?: Writable & { readValue(): Promise<DataView> };
};
export type BleOtaOptions = {
  provisionAfterBoot?: boolean;
  signal: AbortSignal;
  progress(percent: number): void;
  timing(stage: string, ms: number, note?: string): void;
  log(text: string): void;
  openPairingLog?(signal: AbortSignal): Promise<boolean>;
  readUsbOtaKey?(signal: AbortSignal): Promise<CryptoKey | undefined>;
};

export function readBleOtaStatus(frame: DataView) {
  if ((frame.byteLength !== 17 && frame.byteLength !== 49) || frame.getUint8(0) !== otaVersion) {
    throw new Error("Phiên bản Bluetooth OTA của bo không tương thích. Hãy nạp firmware nền mới qua USB.");
  }
  if (!hasOtaCrc(frame)) throw new Error("CRC16 của ACK Bluetooth OTA không hợp lệ.");
  const packet = frame.getUint16(2, true);
  if (packet < 20 || packet > 244) throw new Error("Kích thước gói Bluetooth OTA không hợp lệ.");
  return {
    state: frame.getUint8(1) & 0x3f,
    provisioning: (frame.getUint8(1) & 0x40) !== 0,
    compression: (frame.getUint8(1) & 0x80) !== 0,
    packet,
    written: frame.getUint32(4, true),
    capacity: frame.getUint32(8, true),
    secured: (frame.getUint8(12) & 1) !== 0,
    resumeProvision: (frame.getUint8(12) & 0x40) !== 0,
    provisionChunk: frame.getUint8(12) & 0x80 ? packet - 3 : 6,
    bootloaderMajor: frame.getUint8(13),
    slot: frame.getUint8(14),
    base: frame.byteLength === 49 ? new Uint8Array(frame.buffer, frame.byteOffset + 15, 32).slice() : undefined,
  };
}

const permissionState = { waiting: 1, securing: 2, granted: 3, expired: 4, unavailable: 5 } as const;

export function readBleFirmwareIdentity(frame: DataView) {
  if (frame.byteLength !== 19 || frame.getUint8(0) !== otaVersion) throw new Error("Bo không trả về định danh firmware OTA.");
  return {
    state: frame.getUint8(1),
    slot: frame.getUint8(2),
    hash: new Uint8Array(frame.buffer, frame.byteOffset + 3, 16),
  };
}

export async function requestBlePermission(permission: NonNullable<BleOtaLink["permission"]>, purpose: 1 | 3 | 4,
  signal: AbortSignal, log: (message: string) => void, execute: <T>(operation: () => Promise<T>, timeout?: number) => Promise<T>) {
  await execute(() => permission.writeValueWithResponse(Uint8Array.of(purpose)));
  const deadline = performance.now() + 46_000;
  let instructed = false;
  let consentHint = false;
  let granted = false;
  while (performance.now() < deadline) {
    const frame = await execute(() => permission.readValue(), 4_000);
    if (frame.byteLength !== 1) throw new Error("Bo trả về trạng thái cấp quyền OTA không hợp lệ.");
    const state = frame.getUint8(0);
    if (state === permissionState.granted) { granted = true; break; }
    if (state === permissionState.unavailable) throw new Error("Không cấp được quyền Bluetooth. Kiểm tra chân BOOT và kết nối Bluetooth.");
    if (state === permissionState.expired) break;
    if (state === permissionState.waiting && !instructed) {
      instructed = true;
      log("Trong 45 giây, giữ nút BOOT trên bo khoảng 2 giây rồi thả. Chỉ dùng nút BOOT khi bo đang chạy.");
    }
    if (state === permissionState.securing && !consentHint) {
      consentHint = true;
      log("Bo đã nhận BOOT. Nếu hệ điều hành hỏi xác nhận Bluetooth, hãy đồng ý.");
    }
    await wait(state === permissionState.securing ? 40 : 100, signal);
  }
  if (!granted) throw new Error("Hết thời gian xác nhận. Thử lại và giữ BOOT trên bo.");
}

export async function writeBleFirmware(link: BleOtaLink, images: FirmwareImage[], board: number,
  options: BleOtaOptions, io: <T>(operation: Promise<T>, signal: AbortSignal) => Promise<T>, activating: () => void, deviceId: string) {
  const apps = images.filter((image) => image.otaApplication);
  if (apps.length !== 1) throw new Error("Bản build thiếu application tương thích Bluetooth OTA.");
  const firmware = Uint8Array.from(atob(apps[0].data), (byte) => byte.charCodeAt(0));
  const chipId = [undefined, 0, 9, 5][board];
  const header = new DataView(firmware.buffer);
  if (firmware.length < 288 || firmware[0] !== 0xe9 || header.getUint16(12, true) !== chipId ||
    header.getUint32(32, true) !== 0xabcd5432) throw new Error("Application ESP32 không hợp lệ hoặc sai dòng chip.");
  // The IDF application descriptor starts after the image and first segment headers.
  const idfVersion = new TextDecoder().decode(firmware.subarray(144, 176));
  const appMajor = Number(/^v?(\d+)\./.exec(idfVersion)?.[1]);
  const appHash = firmware.slice(176, 208);
  if (!appHash.some((byte) => byte)) throw new Error("Application ESP32 thiếu định danh firmware.");
  const signal = options.signal;
  const execute = <T,>(operation: () => Promise<T>, timeout = 8_000) => {
    signal.throwIfAborted();
    return io(operation(), AbortSignal.any([signal, AbortSignal.timeout(timeout)]));
  };
  const read = async () => readBleOtaStatus(await execute(() => link.status.readValue()));
  const control = (packet: Uint8Array<ArrayBuffer>) => execute(() => link.control.writeValueWithResponse(otaCommand(packet)));
  const started = performance.now();
  let status = await read();
  if (apps[0].otaSlotSize && status.capacity < apps[0].otaSlotSize) {
    throw new Error("Bảng phân vùng OTA trên bo quá nhỏ. Hãy nạp bộ firmware đầy đủ qua USB trước khi cập nhật qua Bluetooth.");
  }
  if (!status.capacity || status.slot > 15) throw new Error("Bo chưa có phân vùng OTA. Hãy nạp firmware mới qua USB một lần.");
  if (appMajor !== status.bootloaderMajor) {
    throw new Error("Phiên bản ESP-IDF của firmware khác bootloader trên bo. Chọn cùng trình biên dịch đã dùng để cài firmware nền, rồi nạp lại qua Bluetooth.");
  }
  if (firmware.length > status.capacity) throw new Error("Application vượt dung lượng phân vùng OTA trên bo.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", firmware));
  const resumeProvision = options.provisionAfterBoot && link.permission && status.resumeProvision;
  const baseHash = link.permission && status.state === 0 ? status.base : undefined;
  if (baseHash?.every((byte, i) => byte === digest[i])) {
    options.log("SHA-256 trùng khớp. Bỏ qua nạp Bluetooth.");
    options.progress(100);
    await rememberOtaImage(firmware, digest).catch(() => {});
    return;
  }
  const prepare = async () => {
    const base = baseHash && await loadOtaBase(baseHash, status.capacity).catch(() => undefined);
    return base && await planDelta(base, firmware, status.packet,
      status.compression && typeof CompressionStream !== "undefined", signal);
  };
  let plan: Awaited<ReturnType<typeof prepare>>;
  let copies: NonNullable<typeof plan>["copies"];
  const pairLegacy = async () => {
    const canReadCode = await options.openPairingLog?.(signal);
    options.log(canReadCode
      ? "Bo dùng xác thực đời trước. Nếu hệ điều hành hỏi PIN, xem mã trong Nhật ký hoạt động để nâng cấp qua OTA."
      : "Bo dùng xác thực đời trước. Có thể dùng phiên Bluetooth đã ghép đôi để nâng cấp qua OTA.");
    try {
      await execute(() => link.status.writeValueWithResponse(Uint8Array.of(1)));
      const deadline = performance.now() + 60_000;
      while (!status.secured && performance.now() < deadline) {
        await wait(350, signal);
        status = await read();
      }
      if (!status.secured) throw new Error("Pairing timeout");
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error("Ghép đôi Bluetooth chưa thành công. Kết nối lại bo và nhập mã mới nhất khi Windows hỏi PIN.", { cause: error });
    }
  };
  const begin = Uint8Array.of(1, 0, 0, 0, 0, board);
  new DataView(begin.buffer).setUint32(1, firmware.length, true);
  let phase = "khởi tạo";
  let signingKey: CryptoKey | undefined;
  let sectorKey: CryptoKey | undefined;
  try {
    const { permission, challenge } = link;
    if (permission) {
      options.timing("BLE OTA Identity", performance.now() - started);
      const consent = performance.now();
      const [prepared] = await Promise.all([
        prepare(),
        requestBlePermission(permission, 1, signal, options.log, execute)
          .then(() => options.timing("BOOT", performance.now() - consent)),
      ]);
      plan = prepared;
      copies = plan?.copies;
      const beginStarted = performance.now();
      if (copies && baseHash) {
        try {
          await control(Uint8Array.of(10, ...baseHash.subarray(0, 16)));
          await control(Uint8Array.of(11, ...baseHash.subarray(16)));
          await control(Uint8Array.of(12, ...begin.subarray(1)));
        } catch (error) {
          signal.throwIfAborted();
          if ((await read()).state !== 0 || (await execute(() => permission.readValue())).getUint8(0) !== permissionState.granted)
            throw error;
          copies = undefined;
          options.log("Bo từ chối Delta. Chuyển sang Full OTA.");
        }
      }
      if (!copies) await control(begin);
      options.timing("BLE OTA Begin", performance.now() - beginStarted);
      options.log("Bo đã cấp quyền cho phiên nạp Bluetooth.");
    } else if (challenge && !status.secured) {
      const authenticate = async (key: CryptoKey) => {
        const nonce = await execute(() => challenge.readValue());
        const bytes = new Uint8Array(nonce.buffer, nonce.byteOffset, nonce.byteLength);
        const [mac, cipher] = await Promise.all([signOtaImage(key, bytes, begin.subarray(1), digest), createOtaCipher(key, bytes)]);
        await control(Uint8Array.of(7, ...digest.subarray(0, 16)));
        await control(Uint8Array.of(8, ...digest.subarray(16)));
        await control(Uint8Array.of(9, ...mac));
        await control(begin);
        return cipher;
      };
      const saved = deviceId ? await loadOtaKey(deviceId).catch(() => undefined) : undefined;
      sectorKey = saved && await authenticate(saved).catch(() => undefined);
      signal.throwIfAborted();
      if (sectorKey) signingKey = saved;
      else {
        const key = await options.readUsbOtaKey?.(signal);
        sectorKey = key && await authenticate(key).catch(() => undefined);
        signal.throwIfAborted();
        if (sectorKey) signingKey = key;
        else {
          // Legacy v2 firmware still accepts an authenticated BLE link for migration.
          await control(Uint8Array.of(6)).catch(() => {});
          await pairLegacy();
          await control(begin);
        }
      }
    } else {
      if (!status.secured) await pairLegacy();
      await control(begin);
    }
    const compressed = status.compression && !sectorKey && typeof CompressionStream !== "undefined";
    status = await read();
    if (status.state !== 1 || status.written !== 0) throw new Error("OTA session was not started");
    options.timing("BLE OTA Connect", performance.now() - started, `${status.packet} byte/gói`);
    const flashStarted = performance.now();
    const mode = copies ? "Delta OTA" : "Full OTA";
    options.log(mode);
    phase = "truyền firmware";
    options.log(`Đang nạp ${Math.ceil(firmware.length / 1024)} KiB qua Bluetooth…`);
    let fast = link.data.properties?.writeWithoutResponse === true;
    let percent = 0;
    let wireBytes = 0;
    let window = fast && !sectorKey ? (compressed ? 8 : 4) : 1;
    let burst = compressed ? 32 : 16;
    let failures = 0;
    let offset = 0;
    let sent = 0;
    while (offset < firmware.length) {
      const sector = offset / otaSectorSize;
      const copy = copies?.get(sector);
      const end = Math.min(offset + (copy?.count ?? 1) * otaSectorSize, firmware.length);
      const plaintext = firmware.subarray(offset, end);
      const data = sectorKey ? await encryptOtaSector(sectorKey, sector, plaintext) : plaintext;
      const packed = compressed && !copy ? plan ? plan.packed.get(sector) :
        await compressOtaSector(plaintext).catch(() => undefined) : undefined;
      const packets = copy ? { frames: [], end: copyFrame(sector, copy.source, copy.count) } :
        otaSectorFrames(sector, data, status.packet, packed);
      const boundary = !!copy || end === firmware.length || (sector + 1) % window === 0;
      try {
        for (const frame of [...packets.frames, packets.end]) {
          const noResponse = !copy && fast && ++sent % burst !== 0 && (compressed || !boundary || frame !== packets.end);
          await execute(() => noResponse ? link.data.writeValueWithoutResponse(frame) : link.data.writeValueWithResponse(frame), 3_000);
          wireBytes += frame.length;
        }
        offset = end;
        if (!boundary) continue;
        const ack = await read();
        if (ack.state !== 1 || ack.written !== end) throw new Error("ACK Bluetooth OTA không khớp sector.");
        status = ack;
        // A retry uses acknowledged writes for one sector only. Keeping that
        // mode for the rest of a large image can exhaust the board deadline.
        if (failures && link.data.properties?.writeWithoutResponse) {
          fast = true;
          burst = 8;
        }
        failures = 0;
      } catch (error) {
        signal.throwIfAborted();
        const ack = await read().catch(() => undefined);
        signal.throwIfAborted();
        if (!ack || ack.state !== 1 || ack.written > end || ack.written < status.written ||
          (ack.written !== end && ack.written % otaSectorSize !== 0)) throw error;
        status = ack;
        offset = ack.written;
        if (offset !== end) {
          if (++failures > 2) throw error;
          window = 1;
          fast = false;
          options.log(`Đang gửi lại sector ${offset / otaSectorSize + 1} qua Bluetooth.`);
          continue;
        }
      }
      const next = Math.floor(end * 99 / firmware.length);
      if (next !== percent) options.progress(percent = next);
    }
    options.timing("Flash BLE", performance.now() - flashStarted, `${mode} · ${wireBytes} byte truyền`);
    const verifyStarted = performance.now();
    phase = "xác minh firmware";
    await control(Uint8Array.of(2, ...digest.subarray(0, 16)));
    await control(Uint8Array.of(3, ...digest.subarray(16)));
    await control(Uint8Array.of(4));
    status = await read();
    if (status.state !== 2 || status.written !== firmware.length) throw new Error("Firmware verification was not confirmed");
    options.timing("Verify", performance.now() - verifyStarted, "SHA-256 + ESP-IDF");
    phase = "chọn firmware để khởi động";
    const activationStarted = performance.now();
    activating();
    // The board may disconnect before the ATT response arrives. Verify the booted image over GATT.
    const ticket = resumeProvision ? crypto.getRandomValues(new Uint8Array(16)) : undefined;
    const activationError = await control(ticket ? Uint8Array.of(5, ...ticket) : Uint8Array.of(5)).catch((error: unknown) => error);
    void rememberOtaImage(firmware, digest).catch(() => {});
    signal.throwIfAborted();
    return { ticket, expectedImage: { hash: appHash.subarray(0, 16), slot: status.slot, signingKey }, activationError, activationStarted };
  } catch (error) {
    if (!signal.aborted) {
      await execute(() => link.control.writeValueWithResponse(otaCommand(Uint8Array.of(6))), 1_000).catch(() => {});
      const permission = link.permission;
      if (permission) await execute(() => permission.writeValueWithResponse(Uint8Array.of(0)), 1_000).catch(() => {});
    }
    if (phase === "khởi tạo" && error instanceof Error && !(error instanceof DOMException)) throw error;
    throw new Error(`Bluetooth OTA thất bại khi ${phase}. Kết nối lại bo và thử nạp lại.`, { cause: error });
  }
}
