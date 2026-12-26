"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Activity, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIchiDevices } from "@/hooks/use-ichi-realtime";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { saveWidgetPositions } from "@/core/iot/dashboard";
import { acceptsDatastreamValue } from "@/core/iot/virtual-pins";
import { iotDashboardHref, iotDashboardsPath } from "@/core/iot/routes";
import { changeDashboard, dashboardRepository } from "@/services/dashboard-repository";
import { deviceRepository, readDeviceHistory } from "@/services/device-repository";
import { changeIchiDashboard, ichiDashboards, ichiDevices, mergeIchiDevice, mergeIchiTelemetry, readIchiTelemetry } from "@/services/ichi-repository";
import { useRealIoT } from "./guest-iot";
import { takeDemoSnapshot } from "@/services/local-iot-transport";
import type { Widget, WidgetLayout } from "@/types/studio";
import type { GridBreakpoint } from "./dashboard-grid";
import { WidgetForm } from "./widget-form";
import { WidgetContent } from "./widget-content";

const DashboardGrid = dynamic(() => import("./dashboard-grid").then((module) => module.DashboardGrid), { ssr: false, loading: () => <LoadingState /> });

export function DashboardBuilder({ id, mode }: { id: string; mode?: "view" | "edit" }) {
  const real = useRealIoT();
  const [legacyEditing, setLegacyEditing] = useState(false);
  const editing = mode ? mode === "edit" : legacyEditing;
  const updateDashboard = real ? changeIchiDashboard : changeDashboard;
  const load = useCallback(async () => {
    const [dashboard, devices] = await Promise.all([
      (real ? ichiDashboards : dashboardRepository).get(id), (real ? ichiDevices : deviceRepository).list(),
    ]);
    if (!dashboard) return null;
    const ids = Array.from(new Set(dashboard.widgets.map((item) => item.deviceId)));
    if (real) {
      const [details, entries] = await Promise.all([
        Promise.all(devices.filter((device) => editing || ids.includes(device.id)).map((device) => ichiDevices.get(device.id))),
        Promise.all(ids.map((deviceId) => readIchiTelemetry(deviceId))),
      ]);
      const byId = new Map(details.flatMap((device) => device ? [[device.id, device] as const] : []));
      return { dashboard, devices: devices.map((device) => byId.get(device.id) ?? device), samples: entries.flat() };
    }
    const records = await Promise.all(ids.map((deviceId) => readDeviceHistory(deviceId)));
    return { dashboard, devices, samples: records.flatMap((item) => item.telemetry) };
  }, [id, real, editing]);
  const query = useIoTQuery(load, real);
  const current = query.value?.dashboard.id === id ? query.value : undefined;
  const bound = current?.dashboard;
  const live = useIchiDevices(real, bound ? [...bound.widgets.map((widget) => widget.deviceId), bound.deviceId]
    .filter((deviceId) => current.devices.some((device) => device.id === deviceId)) : []);
  const [widgetForm, setWidgetForm] = useState<Widget | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const refresh = () => setClock(Date.now());
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => clearInterval(timer);
  }, []);

  if (query.error) return <Feedback message={query.error} error />;
  if (query.value === undefined || (query.value && !current)) return <LoadingState />;
  if (!query.value) return <PageTitle title="Ichi IoT Dashboard" description="Không tìm thấy bảng điều khiển."><Button asChild><Link href={iotDashboardsPath}>Về danh sách</Link></Button></PageTitle>;
  const { dashboard } = query.value;
  const devices = query.value.devices.map((device) => mergeIchiDevice(device, live.get(device.id))).filter((device) => device !== undefined);
  const samples = real ? mergeIchiTelemetry(query.value.samples.filter((item) => !live.get(item.deviceId)?.removed),
    devices.map((device) => live.get(device.id))) : query.value.samples;
  const primary = devices.find((device) => device.id === dashboard.deviceId);
  async function act(operation: () => Promise<unknown>) {
    setError(""); setBusy(true);
    try { await operation(); } catch (error) { setError(error instanceof Error && !error.message.startsWith("[") ? error.message : "Không thể lưu thay đổi."); }
    finally { setBusy(false); }
  }
  function recordLayout(key: GridBreakpoint, layout: Record<string, WidgetLayout>) {
    void act(() => updateDashboard(id, (old) => saveWidgetPositions(old, key, layout)));
  }
  return <div className="space-y-5">
    <div className="iot-overview-card rounded-2xl border border-border bg-card p-4 sm:p-6">
      <PageTitle title={dashboard.name} description={primary?.name === dashboard.name ? undefined : primary?.name ?? "Thiết bị chính không khả dụng"}>
        <div className="flex flex-wrap gap-2">
          {mode ? <>
            <Button asChild variant={!editing ? "default" : "outline"}>
              <Link href={iotDashboardHref(id)} aria-current={!editing ? "page" : undefined}>Chế độ xem</Link>
            </Button>
            <Button asChild variant={editing ? "default" : "outline"}>
              <Link href={iotDashboardHref(id, "edit")} aria-current={editing ? "page" : undefined}>Chế độ chỉnh sửa</Link>
            </Button>
          </> : <>
            <Button variant={!editing ? "default" : "outline"} aria-pressed={!editing} onClick={() => { setLegacyEditing(false); setWidgetForm(null); }}>Chế độ xem</Button>
            <Button variant={editing ? "default" : "outline"} aria-pressed={editing} onClick={() => setLegacyEditing(true)}>Chế độ chỉnh sửa</Button>
          </>}
          {real && primary && <>
            <span role="status" className="self-center text-sm text-muted-foreground">
              {primary.mqttPaused ? "Đã chặn kết nối" : primary.status === "online" ? "Trực tuyến" : "Ngoại tuyến"}
            </span>
            <Button variant="outline" disabled={busy} title={primary.name}
              onClick={() => void act(() => ichiDevices.setPaused(primary.id, !primary.mqttPaused))}>
              {primary.mqttPaused ? "Cho phép kết nối lại" : "Ngắt kết nối"}
            </Button>
          </>}
          {!real && <Button variant="outline" disabled={!primary || primary.status !== "online" || busy} onClick={() => void act(() => takeDemoSnapshot(dashboard.deviceId))}><Activity aria-hidden />Lấy mẫu dữ liệu</Button>}
        </div>
      </PageTitle>
    </div>
    {editing && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
      <Button onClick={() => setWidgetForm("new")} disabled={!devices.length || dashboard.widgets.length >= 60}><Plus aria-hidden />Thêm tiện ích</Button>
      <p id="widget-layout-help" className="text-sm text-muted-foreground">Kéo tiêu đề để di chuyển và kéo góc dưới để đổi kích thước. Từ tiêu đề, dùng phím mũi tên để di chuyển hoặc giữ Shift để đổi kích thước.</p>
    </div>}
    <Feedback error message={error} />
    {editing && widgetForm && <div className={panelClass}><WidgetForm key={widgetForm === "new" ? widgetForm : widgetForm.id}
      busy={busy} devices={devices} primaryId={dashboard.deviceId} widget={widgetForm === "new" ? undefined : widgetForm}
      onCancel={() => setWidgetForm(null)} onSubmit={(fields) => void act(async () => {
        await updateDashboard(id, (old) => ({
          ...old,
          widgets: widgetForm === "new" ? [...old.widgets, {
            ...fields, id: crypto.randomUUID(), layout: { x: 0, y: old.widgets.length * 3, w: 4, h: 3 },
          }] : old.widgets.map((item) => item.id === widgetForm.id ? { ...item, ...fields } : item),
        }));
        setWidgetForm(null);
      })}/></div>}
    {!dashboard.widgets.length ? <p className={panelClass}>Bảng chưa có tiện ích. Chuyển sang chế độ chỉnh sửa để thêm.</p> :
      <DashboardGrid dashboard={dashboard} editing={editing} onLayout={recordLayout}>{(widget) => {
        const device = devices.find((item) => item.id === widget.deviceId);
        const channel = device?.channels.find((item) => item.id === widget.channelId);
        const data = samples.filter((item) => item.deviceId === widget.deviceId && item.channelId === widget.channelId &&
          (!real || (channel && (!channel.createdAt || (item.receivedAt ?? item.timestamp) >= channel.createdAt) &&
            acceptsDatastreamValue(channel, item.value))));
        const last = data.at(-1)?.timestamp ?? device?.lastSeen;
        const stale = !last || clock - Date.parse(last) > 180_000;
        return <><WidgetContent key={widget.deviceId + widget.channelId + widget.type} widget={widget} device={device} samples={data} stale={stale}/>
          {editing && <div className="flex flex-wrap gap-1 px-2 pb-2">
            <Button variant="ghost" onClick={() => setWidgetForm(widget)}>Sửa tiện ích</Button>
            <Button variant="ghost" onClick={() => {
              if (!window.confirm("Xóa tiện ích này?")) return;
              void act(() => updateDashboard(id, (old) => ({
                ...old, widgets: old.widgets.filter((item) => item.id !== widget.id),
                layouts: Object.fromEntries(Object.entries(old.layouts).map(([key, layout]) =>
                  [key, Object.fromEntries(Object.entries(layout ?? {}).filter(([widgetId]) => widgetId !== widget.id))])),
              })));
            }}>Xóa tiện ích</Button>
          </div>}
        </>;
      }}</DashboardGrid>}
  </div>;
}
