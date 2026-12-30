import type { IchiWifi } from "@/core/blockly/ichi-wifi-field";
import type { LiveLink } from "@/core/connection/esp32-live";
import { encodeIchiConfiguration, provisionIchiFlash, type IchiStorageMode } from "@/core/connection/ichi-provisioning";
import { getIchiGuest, IchiError, resumeIchiGuest } from "@/services/ichi-api";
import { ichiDevices, ichiDeviceToken, ichiProjectLinks } from "@/services/ichi-repository";
import { publishIoTChange } from "@/stores/iot-state";

export type IchiFlashToken = { guestId: string; deviceId: string; token: string };

export async function prepareIchiFlashProvisioning(projectId: string, wifi: IchiWifi, endpoint: string | undefined,
  signal: AbortSignal, cache: { current: IchiFlashToken | undefined }, confirmRotation: () => boolean) {
  if (!endpoint) throw new Error("Chưa cấu hình địa chỉ MQTT cho ESP32 (ICHI_IOT_DEVICE_MQTT_ENDPOINT).");
  const { guestId } = await resumeIchiGuest();
  const binding = await ichiProjectLinks.get(projectId);
  if (!binding) throw new Error("Hãy liên kết dự án với một thiết bị Ichi IoT trước khi nạp.");
  const { deviceId } = binding;
  const config = { ...wifi, deviceId, endpoint };
  encodeIchiConfiguration({ ...config, token: "" }, true).fill(0);
  if (cache.current?.deviceId !== deviceId || cache.current.guestId !== guestId) cache.current = undefined;

  return async (transport: LiveLink, reportMode?: (mode: IchiStorageMode) => void) => {
    const combined = AbortSignal.any([signal, transport.signal]);
    combined.throwIfAborted();
    const live = { ...transport, signal: combined, get provisionChunk() { return transport.provisionChunk; } };
    const assertBinding = async () => {
      combined.throwIfAborted();
      if (getIchiGuest()?.guestId !== guestId || (await ichiProjectLinks.get(projectId))?.deviceId !== deviceId) {
        throw new Error("Liên kết thiết bị hoặc phiên khách đã thay đổi. Hãy nạp lại từ dự án.");
      }
      combined.throwIfAborted();
    };
    await assertBinding();
    const knownToken = await ichiDeviceToken.status(deviceId);
    if (knownToken.state === "pending") throw new Error("Chưa thể cấu hình token. Kiểm tra trạng thái MQTT của thiết bị.");
    await provisionIchiFlash(live, config, async () => {
      await assertBinding();
      const { state, brokerReady } = await ichiDeviceToken.status(deviceId);
      if (!brokerReady || state === "pending") throw new Error("Chưa thể cấp Device Token. Kiểm tra trạng thái MQTT của thiết bị.");
      if (state === "issued" && cache.current?.deviceId === deviceId && cache.current.guestId === guestId) return cache.current.token;
      if (state === "issued" && !confirmRotation()) throw new Error("Firmware đã nạp. Đã hủy đổi Device Token, nên Wi-Fi chưa được lưu.");
      await assertBinding();
      const credential = await (state === "issued" ? ichiDeviceToken.rotate(deviceId) : ichiDeviceToken.issue(deviceId));
      if (credential.deviceId !== deviceId || getIchiGuest()?.guestId !== guestId) throw new Error("Phiên hoặc thiết bị đã thay đổi.");
      cache.current = { guestId, deviceId, token: credential.token };
      await assertBinding();
      return credential.token;
    }, knownToken.state === "issued", reportMode);
    cache.current = undefined;
    return deviceId;
  };
}

export async function waitForIchiOnline(deviceId: string, signal: AbortSignal, onSlow?: () => void, since = Date.now()) {
  const started = Date.now();
  const guestId = getIchiGuest()?.guestId;
  let slow = false;
  while (!signal.aborted && guestId && getIchiGuest()?.guestId === guestId && Date.now() - started < 120_000) {
    try {
      const status = await ichiDevices.status(deviceId);
      if (signal.aborted || getIchiGuest()?.guestId !== guestId) return false;
      if (status.deviceId === deviceId && status.mqttPaused) return "paused";
      if (status.deviceId === deviceId && status.status === "online" && status.lastSeen && Date.parse(status.lastSeen) >= since) {
        publishIoTChange();
        return true;
      }
    } catch (error) {
      if (!(error instanceof IchiError) || ![0, 408, 503].includes(error.status)) return false;
    }
    if (signal.aborted || getIchiGuest()?.guestId !== guestId) return false;
    if (!slow && Date.now() - started >= 30_000) {
      slow = true;
      onSlow?.();
    }
    await new Promise(resolve => setTimeout(resolve, slow ? 3000 : 1000));
  }
  return false;
}
