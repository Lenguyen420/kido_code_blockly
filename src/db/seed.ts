import { openStudioDatabase } from "./studio-db";
import { demoDevices } from "@/mocks/devices";
import { sampleChannel } from "@/core/iot/demo-readings";
import { demoDashboard } from "@/mocks/dashboards";

export async function seedDemoData() {
  const db = await openStudioDatabase();
  const tx = db.transaction(["devices", "dashboards", "settings", "telemetry"], "readwrite");
  const settings = tx.objectStore("settings");
  if (!(await settings.get("demo-seed-v1"))) {
    const now = new Date().toISOString();
    const devices = tx.objectStore("devices");
    const telemetry = tx.objectStore("telemetry");
    for (const device of demoDevices(now)) {
      if (await devices.getKey(device.id)) continue;
      await devices.add(device);
      if (device.status === "offline") continue;
      for (const channel of device.channels) {
        if (channel.access === "write") continue;
        if ((device.id === "esp32-002" || device.id === "esp32-003") && channel.access === "read" && channel.type === "number") {
          for (let offset = 6; offset > 0; offset--) {
            const time = Date.parse(now) - offset * 9000;
            await telemetry.add({
              id: crypto.randomUUID(), deviceId: device.id, channelId: channel.id,
              value: sampleChannel(device.id, channel, time).value, timestamp: new Date(time).toISOString(),
            });
          }
        }
        await telemetry.add({
          id: crypto.randomUUID(), deviceId: device.id, channelId: channel.id, value: channel.value, timestamp: now,
        });
      }
    }
    const dashboards = tx.objectStore("dashboards");
    const dashboard = demoDashboard();
    if (!(await dashboards.getKey(dashboard.id))) await dashboards.add(dashboard);
    await settings.add({ key: "demo-seed-v1", value: true });
  }
  await tx.done;
}
