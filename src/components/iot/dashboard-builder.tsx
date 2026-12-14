"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { changeDashboard, dashboardRepository } from "@/services/dashboard-repository";
import { deviceRepository, readDeviceHistory } from "@/services/device-repository";
import { takeDemoSnapshot } from "@/services/local-iot-transport";
import type { Widget, WidgetLayout } from "@/types/studio";
import type { GridBreakpoint } from "./dashboard-grid";
import { WidgetForm } from "./widget-form";
import { WidgetContent } from "./widget-content";

const DashboardGrid = dynamic(() => import("./dashboard-grid").then((module) => module.DashboardGrid), { ssr: false, loading: () => <LoadingState /> });

export function DashboardBuilder({ id }: { id: string }) {
  const load = useCallback(async () => {
    const [dashboard, devices] = await Promise.all([dashboardRepository.get(id), deviceRepository.list()]);
    if (!dashboard) return null;
    const ids = Array.from(new Set(dashboard.widgets.map((item) => item.deviceId)));
    const records = await Promise.all(ids.map((deviceId) => readDeviceHistory(deviceId)));
    return { dashboard, devices, samples: records.flatMap((item) => item.telemetry) };
  }, [id]);
  const query = useIoTQuery(load);
  const [editing, setEditing] = useState(false);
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
  if (query.value === undefined) return <LoadingState />;
  if (!query.value) return <PageTitle title="Bảng điều khiển IoT" description="Không tìm thấy bảng điều khiển."><Button asChild><Link href="/iot">Về danh sách</Link></Button></PageTitle>;
  const { dashboard, devices, samples } = query.value;
  const primary = devices.find((device) => device.id === dashboard.deviceId);
  async function act(operation: () => Promise<unknown>) {
    setError(""); setBusy(true);
    try { await operation(); } catch (error) { setError(error instanceof Error && !error.message.startsWith("[") ? error.message : "Không thể lưu thay đổi."); }
    finally { setBusy(false); }
  }
  function recordLayout(key: GridBreakpoint, layout: Record<string, WidgetLayout>) {
    void act(() => changeDashboard(id, (old) => ({ ...old, layouts: { ...old.layouts, [key]: layout } })));
  }
  return <div className="space-y-5">
    <PageTitle title={dashboard.name} description={(primary?.name ?? "Thiết bị chính không khả dụng") + " · Dữ liệu mô phỏng"}>
      <div className="flex flex-wrap gap-2">
        <Button variant={!editing ? "default" : "outline"} aria-pressed={!editing} onClick={() => { setEditing(false); setWidgetForm(null); }}>Chế độ xem</Button>
        <Button variant={editing ? "default" : "outline"} aria-pressed={editing} onClick={() => setEditing(true)}>Chế độ chỉnh sửa</Button>
        <Button variant="outline" disabled={!primary || primary.status !== "online" || busy} onClick={() => void act(() => takeDemoSnapshot(dashboard.deviceId))}>Lấy mẫu dữ liệu</Button>
      </div>
    </PageTitle>
    {editing && <div className="flex flex-wrap items-center gap-3">
      <Button onClick={() => setWidgetForm("new")} disabled={!devices.length || dashboard.widgets.length >= 60}>Thêm tiện ích</Button>
      <p id="widget-layout-help" className="text-sm text-muted-foreground">Kéo tiêu đề để di chuyển và kéo góc dưới để đổi kích thước. Từ tiêu đề, dùng phím mũi tên để di chuyển hoặc giữ Shift để đổi kích thước.</p>
    </div>}
    <Feedback error message={error} />
    {editing && widgetForm && <div className={panelClass}><WidgetForm key={widgetForm === "new" ? widgetForm : widgetForm.id}
      busy={busy} devices={devices} primaryId={dashboard.deviceId} widget={widgetForm === "new" ? undefined : widgetForm}
      onCancel={() => setWidgetForm(null)} onSubmit={(fields) => void act(async () => {
        await changeDashboard(id, (old) => ({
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
        const data = samples.filter((item) => item.deviceId === widget.deviceId && item.channelId === widget.channelId);
        const last = data.at(-1)?.timestamp ?? device?.lastSeen;
        const stale = !last || clock - Date.parse(last) > 180_000;
        return <><WidgetContent key={widget.deviceId + widget.channelId + widget.type} widget={widget} device={device} samples={data} stale={stale}/>
          {editing && <div className="flex flex-wrap gap-1 px-2 pb-2">
            <Button variant="ghost" onClick={() => setWidgetForm(widget)}>Sửa tiện ích</Button>
            <Button variant="ghost" onClick={() => {
              if (!window.confirm("Xóa tiện ích này?")) return;
              void act(() => changeDashboard(id, (old) => ({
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
