import { openStudioDatabase } from "@/db/studio-db";
import { seedDemoData } from "@/db/seed";
import { dashboardSchema } from "@/core/iot/dashboard";
import { publishIoTChange } from "@/stores/iot-state";
import type { Dashboard } from "@/types/studio";
import type { DashboardRepository } from "./contracts";
import {
  changeStudioRecord, getStudioRecord, listStudioRecords, removeStudioRecord, saveStudioRecord,
  studioApiEnabled,
} from "./studio-api";

export const dashboardRepository: DashboardRepository = {
  async list() {
    if (studioApiEnabled) return listStudioRecords<Dashboard>("dashboards");
    await seedDemoData();
    return (await openStudioDatabase()).getAll("dashboards");
  },
  async get(id) {
    if (studioApiEnabled) return getStudioRecord<Dashboard>("dashboards", id);
    await seedDemoData();
    return (await openStudioDatabase()).get("dashboards", id);
  },
  async save(dashboard) {
    const data = dashboardSchema.parse(dashboard);
    if (studioApiEnabled) await saveStudioRecord("dashboards", data);
    else await (await openStudioDatabase()).put("dashboards", data);
    publishIoTChange();
  },
  async remove(id) {
    if (studioApiEnabled) await removeStudioRecord("dashboards", id);
    else await (await openStudioDatabase()).delete("dashboards", id);
    publishIoTChange();
  },
};

export async function changeDashboard(id: string, change: (dashboard: Dashboard) => Dashboard) {
  if (studioApiEnabled) {
    await changeStudioRecord("dashboards", id, change, (value) => dashboardSchema.parse(value));
    publishIoTChange();
    return;
  }
  const tx = (await openStudioDatabase()).transaction("dashboards", "readwrite");
  const current = await tx.store.get(id);
  if (!current) { await tx.done; throw new Error("Bảng điều khiển không còn tồn tại."); }
  const next = dashboardSchema.parse(change(current));
  await tx.store.put(next);
  await tx.done;
  publishIoTChange();
}

export function cloneDashboard(source: Dashboard): Dashboard {
  const widgetIds = new Map(source.widgets.map((widget) => [widget.id, crypto.randomUUID()]));
  return {
    ...source, id: crypto.randomUUID(), name: source.name.slice(0, 89) + " (bản sao)",
    widgets: source.widgets.map((widget) => ({ ...widget, id: widgetIds.get(widget.id)! })),
    layouts: Object.fromEntries(Object.entries(source.layouts).map(([breakpoint, layout]) => [
      breakpoint, Object.fromEntries(Object.entries(layout ?? {}).flatMap(([id, position]) => widgetIds.has(id) ? [[widgetIds.get(id)!, position]] : [])),
    ])),
  };
}
