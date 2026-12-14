import { demoDashboard } from "@/mocks/dashboards";
import { demoDevices } from "@/mocks/devices";
import { publishIoTChange } from "@/stores/iot-state";
import { studioData, StudioApiError } from "./studio-api";

async function createMissing(path: string, record: object) {
  try {
    await studioData(path, "POST", record);
  } catch (error) {
    if (!(error instanceof StudioApiError) || error.status !== 409) throw error;
  }
}

export async function createApiDemo() {
  for (const device of demoDevices(new Date().toISOString())) await createMissing("/devices", device);
  await createMissing("/dashboards", demoDashboard());
  publishIoTChange();
}
