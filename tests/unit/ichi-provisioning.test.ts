import { expect, it, vi } from "vitest";
import { encodeIchiConfiguration, eraseIchiConfiguration, provisionIchiDevice } from "@/core/connection/ichi-provisioning";

const config = { ssid: "Lớp IoT", password: "test-wifi", deviceId: "ichi-12345678-1234-1234-1234-123456789abc",
  token: "test-device-token", endpoint: "mqtts://broker.example:8884" };

it("sends provisioning only on the private transport and commits all byte ranges in order", async () => {
  const frames: Uint8Array[] = [];
  const exchange = vi.fn(async (frame: Uint8Array, sensitive?: boolean) => {
    expect(sensitive).toBe(true);
    frames.push(frame.slice());
    return Uint8Array.of(0, 0, 0);
  });
  await provisionIchiDevice({ signal: new AbortController().signal, exchange }, config);
  const encoded = encodeIchiConfiguration(config);
  expect(frames[0]).toEqual(Uint8Array.of(0x70, encoded.length, 0, 0, 0, 0, 0, 0, 0));
  expect(encoded.slice(0, 8)).toEqual(Uint8Array.of(1, 0, 180, 34, 9, 9, 14, 0));
  expect(frames.at(-1)?.[0]).toBe(0x72);
  const received = frames.slice(1, -1).flatMap((frame, index) => {
    expect(frame.slice(0, 3)).toEqual(Uint8Array.of(0x71, index * 6, 0));
    return [...frame.slice(3)];
  });
  expect(received.slice(0, encoded.length)).toEqual([...encoded]);
  expect(exchange.mock.calls.every(([frame]) => frame.every((byte) => byte === 0))).toBe(true);
});

it("stops before sending any credentials if encrypted storage is unavailable", async () => {
  const exchange = vi.fn(async () => Uint8Array.of(3, 0, 0));
  await expect(provisionIchiDevice({ signal: new AbortController().signal, exchange }, config)).rejects.toThrow("NVS mã hóa");
  expect(exchange).toHaveBeenCalledTimes(1);
});

it("validates credentials and sends a separate erase request without configuration", async () => {
  expect(() => encodeIchiConfiguration({ ...config, endpoint: "mqtts://user:pass@broker.example" })).toThrow("Địa chỉ MQTT");
  expect(() => encodeIchiConfiguration({ ...config, token: "bad\0token" })).toThrow("ký tự");
  expect(() => encodeIchiConfiguration({ ...config, password: "short" })).toThrow("8–63 byte");
  const exchange = vi.fn(async (frame: Uint8Array, sensitive?: boolean) => {
    expect(frame).toEqual(Uint8Array.of(0x73, 0, 0, 0, 0, 0, 0, 0, 0));
    expect(sensitive).toBe(true);
    return Uint8Array.of(0, 0, 0);
  });
  await eraseIchiConfiguration({ signal: new AbortController().signal, exchange });
  expect(exchange).toHaveBeenCalledTimes(1);
});
