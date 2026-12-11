import type { BoardId } from "@/types/studio";

export const kidoBle = {
  service: "7da10001-4db8-4662-b149-2f6bec462f7e",
  receive: "7da10002-4db8-4662-b149-2f6bec462f7e",
  notify: "7da10003-4db8-4662-b149-2f6bec462f7e",
  pairing: "7da10004-4db8-4662-b149-2f6bec462f7e",
  directGatt: 2,
  version: 1, frameSize: 20, headerSize: 8, maxPayload: 256, nonceSize: 16,
  ping: 1, pong: 2, nack: 127,
} as const;

export const kidoBleProgram = {
  service: "7da10011-4db8-4662-b149-2f6bec462f7e",
  receive: "7da10012-4db8-4662-b149-2f6bec462f7e",
  notify: "7da10013-4db8-4662-b149-2f6bec462f7e",
  maxBytes: 20,
} as const;

export const kidoBoardCodes = { "esp32-devkit-v1": 1, "esp32-s3": 2, "esp32-c3": 3 } as const;
type BleBoard = keyof typeof kidoBoardCodes;

export function supportsBleBoard(board: BoardId): board is BleBoard {
  return Object.hasOwn(kidoBoardCodes, board);
}

export function readBlePairingCodes(onCode: (code: string) => void) {
  let pending = "";
  return (chunk: string) => {
    const lines = (pending + chunk).split("\n");
    pending = (lines.pop() ?? "").slice(-256);
    for (const line of lines) {
      const match = /\bkido_ble:\s*Mã ghép đôi Bluetooth:\s*(\d{6})(?!\d)/.exec(line);
      if (match) onCode(match[1]);
    }
  };
}

export function encodeBleMessage(opcode: number, id: number, payload: Uint8Array) {
  if (!Number.isInteger(id) || id < 1 || id > 65535 || payload.length < 1 || payload.length > kidoBle.maxPayload) {
    throw new Error("Tin nhắn BLE vượt giới hạn giao thức.");
  }
  const frames: Uint8Array<ArrayBuffer>[] = [];
  const capacity = kidoBle.frameSize - kidoBle.headerSize;
  for (let offset = 0; offset < payload.length; offset += capacity) {
    const part = payload.subarray(offset, offset + capacity);
    const frame = new Uint8Array(kidoBle.headerSize + part.length);
    const header = new DataView(frame.buffer);
    frame[0] = kidoBle.version;
    frame[1] = opcode;
    header.setUint16(2, id, true);
    header.setUint16(4, payload.length, true);
    header.setUint16(6, offset, true);
    frame.set(part, kidoBle.headerSize);
    frames.push(frame);
  }
  return frames;
}

export class BleResponse {
  private message?: { opcode: number; payload: Uint8Array; received: number };

  constructor(private readonly id: number) {}

  accept(frame: DataView) {
    if (frame.byteLength <= kidoBle.headerSize || frame.byteLength > kidoBle.frameSize) throw new Error("Gói BLE sai kích thước.");
    if (frame.getUint8(0) !== kidoBle.version) throw new Error("Sai phiên bản firmware BLE Kido.");
    if (frame.getUint16(2, true) !== this.id) return;
    const opcode = frame.getUint8(1);
    const total = frame.getUint16(4, true);
    const offset = frame.getUint16(6, true);
    const length = frame.byteLength - kidoBle.headerSize;
    if (total < 1 || total > kidoBle.maxPayload || offset + length > total) throw new Error("Dữ liệu BLE vượt giới hạn.");
    if (!this.message) this.message = { opcode, payload: new Uint8Array(total), received: 0 };
    const message = this.message;
    if (offset !== message.received || total !== message.payload.length || opcode !== message.opcode) throw new Error("Các phần dữ liệu BLE lệch thứ tự.");
    message.payload.set(new Uint8Array(frame.buffer, frame.byteOffset + kidoBle.headerSize, length), offset);
    message.received += length;
    if (message.received === total) return message;
  }
}

export function verifyBlePong(response: { opcode: number; payload: Uint8Array }, nonce: Uint8Array, board: BleBoard) {
  if (response.opcode === kidoBle.nack && response.payload.length === 1) {
    throw new Error(`Firmware BLE từ chối yêu cầu (mã ${response.payload[0]}).`);
  }
  if (response.opcode !== kidoBle.pong || response.payload.length !== nonce.length + 1 || nonce.some((value, index) => value !== response.payload[index])) {
    throw new Error("Phản hồi PONG không khớp với yêu cầu PING.");
  }
  if (response.payload[nonce.length] !== kidoBoardCodes[board]) throw new Error("Bo BLE không khớp với bo mạch đã chọn trong dự án.");
}
