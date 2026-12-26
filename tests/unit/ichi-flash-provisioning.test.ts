import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareIchiFlashProvisioning, waitForIchiOnline } from "@/services/device/ichi-flash-provisioning";

const api = vi.hoisted(() => ({ get: vi.fn(), status: vi.fn(), issue: vi.fn(), rotate: vi.fn(), presence: vi.fn(), publish: vi.fn() }));
vi.mock("@/services/ichi-api", () => ({ getIchiGuest: () => ({ guestId: "guest" }), resumeIchiGuest: async () => ({ guestId: "guest" }) }));
vi.mock("@/services/ichi-repository", () => ({ ichiProjectLinks: { get: api.get }, ichiDeviceToken: api, ichiDevices: { status: api.presence } }));
vi.mock("@/stores/iot-state", () => ({ publishIoTChange: api.publish }));

const deviceId = "ichi-12345678-1234-1234-1234-123456789abc";
const wifi = { ssid: "test-network", password: "test-wifi-key" };
const endpoint = "mqtts://broker.example.com:8883";

beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue({ deviceId });
  api.issue.mockResolvedValue({ deviceId, token: "test-issued-token" });
});

afterEach(() => vi.useRealTimers());

it("refreshes dashboards only after a fresh online signal from the flashed board", async () => {
  vi.useFakeTimers();
  api.presence.mockResolvedValueOnce({ deviceId, status: "online", lastSeen: new Date(Date.now() - 1000).toISOString() })
    .mockResolvedValueOnce({ deviceId, status: "offline", lastSeen: null })
    .mockImplementation(async () => ({ deviceId, status: "online", lastSeen: new Date().toISOString() }));
  const result = waitForIchiOnline(deviceId, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(1000);
  expect(api.publish).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(await result).toBe(true);
  expect(api.publish).toHaveBeenCalledOnce();
});

it("keeps checking after 30 seconds and confirms a slow startup", async () => {
  vi.useFakeTimers();
  const slow = vi.fn();
  api.presence.mockResolvedValue({ deviceId, status: "offline", lastSeen: null });
  const result = waitForIchiOnline(deviceId, new AbortController().signal, slow);
  await vi.advanceTimersByTimeAsync(45_000);
  expect(slow).toHaveBeenCalledOnce();
  expect(api.publish).not.toHaveBeenCalled();
  api.presence.mockResolvedValue({ deviceId, status: "online", lastSeen: new Date().toISOString() });
  await vi.advanceTimersByTimeAsync(3000);
  expect(await result).toBe(true);
});

it("identifies an intentional MQTT block without waiting for a timeout", async () => {
  api.presence.mockResolvedValue({ deviceId, status: "offline", mqttPaused: true, lastSeen: null });
  expect(await waitForIchiOnline(deviceId, new AbortController().signal)).toBe("paused");
});

it("ignores late confirmation after another upload starts", async () => {
  const controller = new AbortController();
  api.presence.mockResolvedValue({ deviceId, status: "online", lastSeen: new Date().toISOString() });
  const result = waitForIchiOnline(deviceId, controller.signal);
  controller.abort();
  expect(await result).toBe(false);
  expect(api.publish).not.toHaveBeenCalled();
});

it("prepares the linked project, then issues only when the newly flashed board is ready", async () => {
  api.status.mockResolvedValue({ brokerReady: true, state: "unissued" });
  const signal = new AbortController().signal;
  const configure = await prepareIchiFlashProvisioning("project", wifi, endpoint, signal, { current: undefined }, () => false);
  expect(api.get).toHaveBeenCalledWith("project");
  expect(api.issue).not.toHaveBeenCalled();
  const exchange = vi.fn(async (frame: Uint8Array) => {
    if (frame[0] === 0x74) expect(api.issue).not.toHaveBeenCalled();
    return Uint8Array.of(0, 0, 0);
  });
  await configure({ signal, exchange });
  expect(api.issue).toHaveBeenCalledExactlyOnceWith(deviceId);
  expect(api.rotate).not.toHaveBeenCalled();
});

it("keeps a previously issued token when a user declines rotation", async () => {
  api.status.mockResolvedValue({ brokerReady: true, state: "issued" });
  const signal = new AbortController().signal;
  const confirm = vi.fn(() => false);
  const configure = await prepareIchiFlashProvisioning("project", wifi, endpoint, signal, { current: undefined }, confirm);
  const exchange = vi.fn(async (frame: Uint8Array) => Uint8Array.of(frame[0] === 0x72 ? 5 : 0, 0, 0));
  await expect(configure({ signal, exchange })).rejects.toThrow("hủy đổi Device Token");
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(api.rotate).not.toHaveBeenCalled();
  expect(api.issue).not.toHaveBeenCalled();
});
