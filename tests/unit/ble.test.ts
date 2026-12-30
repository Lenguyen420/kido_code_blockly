import { expect, it, vi } from "vitest";
import { createCipheriv, createHmac } from "node:crypto";
import { BleResponse, encodeBleMessage, kidoBle, readBlePairingCodes, verifyBlePong } from "@/core/connection/ble-protocol";
import { compressOtaSector, hasOtaCrc, otaCommand, otaSectorFrames, otaSectorSize } from "@/core/connection/ble-ota-protocol";
import { inflateRawSync } from "node:zlib";
import { createOtaCipher, encryptOtaSector, signOtaBoot, signOtaImage } from "@/core/connection/ble-ota-authorization";
import { writeBleFirmware } from "@/core/connection/ble-ota";
import { copyFrame, planDelta } from "@/core/connection/ble-ota-delta";

it("copies relocated sectors, splits bounded runs and sends the final partial sector", async () => {
  const base = new Uint8Array(36 * otaSectorSize);
  for (let i = 0; i < 36; i++) base.fill(i, i * otaSectorSize, (i + 1) * otaSectorSize);
  const image = base.slice(otaSectorSize, -1);
  const { copies } = await planDelta(base, image, 244, false, new AbortController().signal);
  expect([...copies!]).toEqual([[0, { source: 1, count: 32 }], [32, { source: 33, count: 2 }]]);
  const frame = copyFrame(32, 33, 2);
  expect([...frame.slice(0, 7)]).toEqual([32, 0, 254, 33, 0, 2, 0]);
  expect(hasOtaCrc(new DataView(frame.buffer))).toBe(true);
  image.fill(99);
  expect((await planDelta(base, image, 244, false, new AbortController().signal)).copies).toBeUndefined();
});
import { WebBluetoothTransport } from "@/core/connection/web-bluetooth";

it.each([false, true])("requires encrypted BOOT approval before provisioning (secured=%s)", async secured => {
  const status = new Uint8Array(15);
  status.set([2, 0xc0, 244]);
  const readStatus = vi.fn(async () => {
    status[12] = Number(secured && readStatus.mock.calls.length > 1);
    return new DataView(otaCommand(status).buffer);
  });
  const writes: number[] = [];
  const permission = {
    writeValueWithResponse: async (frame: Uint8Array) => { writes.push(frame[0]); },
    readValue: async () => new DataView(Uint8Array.from(writes.at(-1) === 3 ? [3] : [0, 0, 0]).buffer),
  };
  const transport = Object.create(WebBluetoothTransport.prototype) as WebBluetoothTransport;
  Object.assign(transport, { session: {
    ready: true, abort: new AbortController(), ota: { permission, status: { readValue: readStatus } },
  } });
  const link = transport.provisioningConnection(vi.fn());
  const send = (op: number) => link.exchange(Uint8Array.of(op, 0, 0, 0, 0, 0, 0, 0, 0), true);
  if (!secured) {
    await expect(send(0x70)).rejects.toThrow("mã hóa");
    expect(writes).toEqual([3]);
    return;
  }
  await send(0x70);
  await send(0x71);
  await send(0x72);
  await send(0x74);
  expect(writes).toEqual([3, 0x70, 0x71, 0x72, 3, 0x74]);
});

it("compresses each sector independently and preserves the plaintext CRC", async () => {
  const sector = new Uint8Array(4096).fill(42);
  const compressed = await compressOtaSector(sector);
  expect(compressed).toBeDefined();
  const { frames, end } = otaSectorFrames(7, sector, 244, compressed);
  const wire = Buffer.concat(frames.map(frame => frame.subarray(3)));
  expect(inflateRawSync(wire)).toEqual(Buffer.from(sector));
  expect(end.subarray(3, 5)).toEqual(otaCommand(sector).subarray(sector.length));
  expect(new DataView(end.buffer).getUint16(5, true)).toBe(wire.length);
  expect(await compressOtaSector(crypto.getRandomValues(new Uint8Array(4096)))).toBeUndefined();
});

it.each([false, true])("resumes a lost batch and negotiates provisioning on activation (supported=%s)", async supported => {
  let activation: Uint8Array | undefined;
  const image = Buffer.alloc(5 * otaSectorSize, 12);
  image[0] = 0xe9;
  image.writeUInt16LE(0, 12);
  image.writeUInt32LE(0xabcd5432, 32);
  image.write("v5.5.4", 144);
  const committed: number[] = [];
  let state = 0;
  let lost = false;
  const status = vi.fn(async () => {
    const bytes = new Uint8Array(15);
    bytes.set([2, state, 244]);
    new DataView(bytes.buffer).setUint32(4, committed.length * otaSectorSize, true);
    new DataView(bytes.buffer).setUint32(8, 0x1c0000, true);
    bytes.set([supported ? 0x41 : 1, 5, 1], 12);
    return new DataView(otaCommand(bytes).buffer);
  });
  const write = async (frame: BufferSource) => {
    const data = frame as Uint8Array;
    if (data[2] !== 255) return;
    const sector = new DataView(data.buffer).getUint16(0, true);
    if (sector === 1 && !lost) { lost = true; return; }
    if (sector !== committed.length) throw new Error("out of sequence");
    committed.push(sector);
  };
  const noop = async () => {};
  const result = await writeBleFirmware({
    control: { writeValueWithResponse: async (frame) => {
      const opcode = (frame as Uint8Array)[0];
      if (opcode === 1) state = 1;
      if (opcode === 4) state = 2;
      if (opcode === 5) activation = (frame as Uint8Array).slice();
    } },
    data: { properties: { writeWithoutResponse: true }, writeValueWithResponse: write, writeValueWithoutResponse: write },
    status: { readValue: status, writeValueWithResponse: noop },
    permission: { readValue: async () => new DataView(Uint8Array.of(3).buffer), writeValueWithResponse: noop },
    identity: { readValue: status },
  }, [{ address: 0x10000, data: image.toString("base64"), md5: "0".repeat(32), otaApplication: true }], 1, {
    provisionAfterBoot: true, signal: new AbortController().signal, progress: vi.fn(), timing: vi.fn(), log: vi.fn(),
  }, operation => operation, vi.fn(), "esp32");
  expect(result?.ticket?.length).toBe(supported ? 16 : undefined);
  expect(activation).toEqual(otaCommand(Uint8Array.of(5, ...(result?.ticket ?? []))));
  expect(committed).toEqual([0, 1, 2, 3, 4]);
});

it("requires USB migration before sending even a small application to a legacy OTA slot", async () => {
  const app = Buffer.alloc(288);
  app[0] = 0xe9;
  app.writeUInt32LE(0xabcd5432, 32);
  app.write("v5.5.4", 144);
  app[176] = 1;
  const status = new Uint8Array(15);
  status.set([2, 0, 244]);
  new DataView(status.buffer).setUint32(8, 0xf0000, true);
  status.set([1, 5, 1], 12);
  const write = vi.fn(async () => {});
  const readValue = vi.fn(async () => new DataView(otaCommand(status).buffer));
  await expect(writeBleFirmware({
    control: { writeValueWithResponse: write },
    data: { writeValueWithResponse: write, writeValueWithoutResponse: write },
    status: { readValue, writeValueWithResponse: write },
    identity: { readValue },
  }, [{ address: 0x10000, data: app.toString("base64"), md5: "0".repeat(32),
    otaApplication: true, otaSlotSize: 0x1c0000 }], 1, {
    signal: new AbortController().signal, progress: vi.fn(), timing: vi.fn(), log: vi.fn(),
  }, (operation) => operation, vi.fn(), "esp32")).rejects.toThrow("qua USB");
  expect(write).not.toHaveBeenCalled();
});

it("matches the v1 wire format and reassembles only the matching ID", () => {
  const ping = Uint8Array.from({ length: 16 }, (_, index) => index);
  const [first, second] = encodeBleMessage(kidoBle.ping, 0x1234, ping);
  expect([...first]).toEqual([1, 1, 0x34, 0x12, 16, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect([...second]).toEqual([1, 1, 0x34, 0x12, 16, 0, 12, 0, 12, 13, 14, 15]);
  const pong = encodeBleMessage(kidoBle.pong, 0x1234, Uint8Array.from([...ping, 3]));
  const response = new BleResponse(0x1234);
  expect(response.accept(new DataView(encodeBleMessage(kidoBle.nack, 2, Uint8Array.of(3))[0].buffer))).toBeUndefined();
  expect(response.accept(new DataView(pong[0].buffer))).toBeUndefined();
  const complete = response.accept(new DataView(pong[1].buffer))!;
  expect(() => verifyBlePong(complete, ping, "esp32-c3")).not.toThrow();
  expect(() => verifyBlePong(complete, ping, "esp32-s3")).toThrow(/không khớp/);
  expect(() => verifyBlePong(complete, new Uint8Array(16), "esp32-c3")).toThrow(/PONG không khớp/);
});

it("rejects out-of-order chunks, an unsupported version and oversized messages", () => {
  const [first, second] = encodeBleMessage(kidoBle.pong, 1, new Uint8Array(17));
  expect(() => new BleResponse(1).accept(new DataView(second.buffer))).toThrow(/lệch thứ tự/);
  first[0] = 2;
  expect(() => new BleResponse(1).accept(new DataView(first.buffer))).toThrow(/Sai phiên bản/);
  expect(() => encodeBleMessage(kidoBle.ping, 1, new Uint8Array(257))).toThrow(/vượt giới hạn/);
});

it("uses the standard CRC-16/XMODEM check value and rejects a changed byte", () => {
  const frame = otaCommand(new TextEncoder().encode("123456789"));
  const view = new DataView(frame.buffer);
  expect(view.getUint16(9, true)).toBe(0x31c3);
  expect(hasOtaCrc(view)).toBe(true);
  frame[0] ^= 1;
  expect(hasOtaCrc(view)).toBe(false);
});

it("extracts six-digit pairing codes even when the serial line arrives in fragments", () => {
  const codes: string[] = [];
  const read = readBlePairingCodes((code) => codes.push(code));
  read("I (120) kido_ble: Mã ghép ");
  read("đôi Bluetooth: 001");
  expect(codes).toEqual([]);
  read("234\r\nI (125) app: Mã ghép đôi Bluetooth: 222222\r\n");
  expect(codes).toEqual(["001234"]);
});

it("authenticates the OTA image and boot confirmation in separate HMAC formats", async () => {
  const secret = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const nonce = new Uint8Array(16).fill(9);
  const digest = new Uint8Array(32).fill(7);
  const request = Uint8Array.of(0x34, 0x12, 0, 0, 1);
  const checksum = createHmac("sha256", secret).update(nonce).update(request).update(digest).digest().subarray(0, 16);
  expect(Buffer.from(await signOtaImage(key, nonce, request, digest))).toEqual(checksum);
  const hash = digest.slice(0, 16);
  const boot = createHmac("sha256", secret).update(nonce).update(Uint8Array.of(2, 1)).update(hash).digest().subarray(0, 16);
  expect(Buffer.from(await signOtaBoot(key, nonce, { state: 2, slot: 1, hash }))).toEqual(boot);
  expect(boot).not.toEqual(checksum);
  const derived = createHmac("sha256", secret).update(nonce).update("KIDO-OTA-AES-GCM").digest().subarray(0, 16);
  const iv = Buffer.alloc(12);
  iv.writeUInt32LE(3, 8);
  const cipher = createCipheriv("aes-128-gcm", derived, iv);
  const encrypted = Buffer.concat([cipher.update(digest), cipher.final(), cipher.getAuthTag()]);
  expect(Buffer.from(await encryptOtaSector(await createOtaCipher(key, nonce), 3, digest))).toEqual(encrypted);
});

it.each([20, 244])("keeps an encrypted OTA sector within packet and sequence limits at %i bytes", (packet) => {
  const sector = Uint8Array.from({ length: otaSectorSize + 16 }, (_, index) => index);
  const { frames, end } = otaSectorFrames(0x12, sector, packet);
  expect(frames.length).toBeLessThan(255);
  for (const [sequence, frame] of frames.entries()) {
    expect(frame.length).toBeLessThanOrEqual(packet);
    expect([...frame.subarray(0, 3)]).toEqual([0x12, 0, sequence]);
  }
  expect(Buffer.concat(frames.map((frame) => frame.subarray(3)))).toEqual(Buffer.from(sector));
  expect([...end.subarray(0, 3)]).toEqual([0x12, 0, 0xff]);
  expect(end.subarray(3)).toEqual(otaCommand(sector).subarray(sector.length));
});

it.each(["accepted", "expired", "legacy", "erase", "manual"])("uses one-time OTA permission only for immediate configuration (%s)", async mode => {
  const status = new Uint8Array(15);
  status.set([2, 0xc0, 244]);
  status[12] = mode === "legacy" ? 1 : 0x41;
  const writes: number[] = [];
  const ticket = new Uint8Array(16).fill(42);
  const permission = {
    writeValueWithResponse: async (frame: Uint8Array) => {
      writes.push(frame[0]);
      if (frame[0] === 5) {
        expect(frame).toEqual(Uint8Array.of(5, ...new Uint8Array(16).fill(42)));
        if (mode === "expired") throw new Error("Expired");
      }
    },
    readValue: async () => new DataView(Uint8Array.from(writes.at(-1)! < 9 ? [3] : [0, 1, 0]).buffer),
  };
  const transport = Object.create(WebBluetoothTransport.prototype) as WebBluetoothTransport;
  Object.assign(transport, { session: {
    ready: true, abort: new AbortController(), provisionTicket: ticket,
    ota: { permission, status: { readValue: async () => new DataView(otaCommand(status).buffer) } },
  } });
  const send = (op: number) => transport.provisioningConnection(vi.fn(), mode !== "manual")
    .exchange(Uint8Array.of(op, 0, 0, 0, 0, 0, 0, 0, 0), true);
  await send(mode === "erase" ? 0x73 : 0x74);
  await send(0x74);
  const expected = mode === "accepted" ? [5] : mode === "expired" ? [5, 3] : [3];
  expect(writes).toEqual(mode === "erase" ? [4, 0x73, 3, 0x74] : [...expected, 0x74, 3, 0x74]);
});
