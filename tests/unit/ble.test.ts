import { expect, it } from "vitest";
import { BleResponse, encodeBleMessage, kidoBle, verifyBlePong } from "@/core/connection/ble-protocol";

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
