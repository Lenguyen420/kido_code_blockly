import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { deviceRepository, readDeviceHistory, setDeviceStatus } from "@/services/device-repository";
import { localIoT, sendDemoCommand } from "@/services/local-iot-transport";
import { dashboardRepository } from "@/services/dashboard-repository";
import { smartHomeId } from "@/mocks/devices";

describe("local IoT", () => {
  it("seeds shared dashboard channels and commits reported state only after ACK", async () => {
    expect((await dashboardRepository.get("demo-smart-home"))?.deviceId).toBe(smartHomeId);
    const before = await deviceRepository.get(smartHomeId);
    expect(before?.channels.find((channel) => channel.id === "V3")?.value).toBe(false);
    const result = sendDemoCommand(smartHomeId, "V3", true);
    expect((await deviceRepository.get(smartHomeId))?.channels.find((channel) => channel.id === "V3")?.value).toBe(false);
    await expect(result).resolves.toMatchObject({ status: "ack", reportedValue: true });
    expect((await readDeviceHistory(smartHomeId)).telemetry.at(-1)).toBeDefined();
    expect((await deviceRepository.get(smartHomeId))?.channels.find((channel) => channel.id === "V3")?.value).toBe(true);
  });

  it("rejects invalid or offline commands and never applies expired values", async () => {
    await expect(sendDemoCommand(smartHomeId, "V1", 30)).rejects.toThrow(/chỉ đọc/);
    await expect(sendDemoCommand(smartHomeId, "V4", 101)).rejects.toThrow(/giới hạn/);
    await expect(sendDemoCommand(smartHomeId, "V4", "40")).rejects.toThrow(/kiểu/);
    await expect(sendDemoCommand("esp32-004", "V1", 50)).rejects.toThrow(/ngoại tuyến/);
    await expect(sendDemoCommand(smartHomeId, "V4", 20, 5)).resolves.toMatchObject({ status: "expired" });
    const pending = sendDemoCommand(smartHomeId, "V4", 25);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await setDeviceStatus(smartHomeId, "offline");
    localIoT.reportStatus(smartHomeId, "offline");
    await expect(pending).resolves.toMatchObject({ status: "failed" });
    expect((await deviceRepository.get(smartHomeId))?.channels.find((channel) => channel.id === "V4")?.value).toBe(60);
    await setDeviceStatus(smartHomeId, "online");
    const queued = sendDemoCommand(smartHomeId, "V4", 33);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await setDeviceStatus(smartHomeId, "offline");
    await setDeviceStatus(smartHomeId, "online");
    await expect(queued).resolves.toMatchObject({ status: "failed" });
  });
});
