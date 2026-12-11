export const otaVersion = 2;
export const otaSectorSize = 4096;
export const otaEndOfSector = 0xff;
export const otaHeaderSize = 3;

// CRC-16/XMODEM, as used by the Espressif BLE OTA example.
function crc16(bytes: Uint8Array) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc;
}

export function otaCommand(payload: Uint8Array) {
  const frame = new Uint8Array(payload.length + 2);
  frame.set(payload);
  new DataView(frame.buffer).setUint16(payload.length, crc16(payload), true);
  return frame;
}

export function hasOtaCrc(frame: DataView) {
  const length = frame.byteLength - 2;
  return length >= 0 && crc16(new Uint8Array(frame.buffer, frame.byteOffset, length)) === frame.getUint16(length, true);
}

export function otaSectorFrames(sector: number, data: Uint8Array, maxPacket: number) {
  const capacity = maxPacket - otaHeaderSize;
  const frames: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0; offset < data.length; offset += capacity) {
    const chunk = data.subarray(offset, offset + capacity);
    const frame = new Uint8Array(otaHeaderSize + chunk.length);
    new DataView(frame.buffer).setUint16(0, sector, true);
    frame[2] = frames.length;
    frame.set(chunk, otaHeaderSize);
    frames.push(frame);
  }
  const end = new Uint8Array(otaHeaderSize + 2);
  const view = new DataView(end.buffer);
  view.setUint16(0, sector, true);
  end[2] = otaEndOfSector;
  view.setUint16(otaHeaderSize, crc16(data), true);
  return { frames, end };
}
