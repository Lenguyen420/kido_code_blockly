"use client";

import { ArrowRight, ArrowUpRight, Copy, LayoutDashboard, Pencil, Plus, Radio, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, labelClass, panelClass } from "@/components/ui/studio-ui";
import { DeviceSelect } from "@/components/devices/device-select";
import { LoadingState } from "@/components/layout/loading-state";
import { useIchiDevices } from "@/hooks/use-ichi-realtime";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { iotDashboardHref, iotDeviceHref, iotDevicesPath } from "@/core/iot/routes";
import { changeDashboard, cloneDashboard, dashboardRepository } from "@/services/dashboard-repository";
import { useRealIoT } from "./guest-iot";
import { changeIchiDashboard, ichiDashboards, ichiDevices, mergeIchiDevice } from "@/services/ichi-repository";
import { deviceRepository } from "@/services/device-repository";
import type { Dashboard } from "@/types/studio";
import { widgetIcons } from "./widget-icons";

const loadDemo = async () => {
  const [boards, devices] = await Promise.all([dashboardRepository.list(), deviceRepository.list()]);
  return { boards, devices };
};
async function loadReal() {
  const [boards, devices] = await Promise.all([ichiDashboards.list(), ichiDevices.list()]);
  return { boards, devices };
}

export function DashboardList({ overview = false }: { overview?: boolean }) {
  const real = useRealIoT();
  const repository = real ? ichiDashboards : dashboardRepository;
  const updateDashboard = real ? changeIchiDashboard : changeDashboard;
  const query = useIoTQuery(real ? loadReal : loadDemo, real);
  const [edit, setEdit] = useState<Dashboard | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const boards = query.value?.boards ?? [];
  const storedDevices = query.value?.devices ?? [];
  const snapshots = useIchiDevices(real, storedDevices.map(({ id }) => id));
  const devices = storedDevices.map((device) => mergeIchiDevice(device, snapshots.get(device.id))).filter((device) => device !== undefined);
  const online = devices.filter((device) => device.status === "online").length;
  async function act(fn: () => Promise<unknown>) {
    setError(""); setBusy(true);
    try { await fn(); } catch (failure) {
      setError(real && failure instanceof Error ? failure.message : "Không thể cập nhật bảng điều khiển. Hãy kiểm tra thông tin.");
    }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name"));
    const deviceId = String(fields.get("device"));
    if (!edit || !deviceId) return;
    if (edit !== "new" && deviceId !== edit.deviceId && !window.confirm("Đổi thiết bị chính? Các tiện ích hiện có vẫn giữ kênh đã gán.")) return;
    void act(async () => {
      if (edit === "new") {
        const id = crypto.randomUUID();
        await repository.save({ id, name, deviceId, layouts: {}, widgets: [] });
        router.push(iotDashboardHref(id, "edit"));
      } else {
        await updateDashboard(edit.id, (item) => ({ ...item, name, deviceId }));
        setEdit(null);
      }
    });
  }
  const createButton = <Button className={overview ? "bg-[#ffba87] text-[#152c3f] hover:bg-[#ffd0ad]" : undefined}
    onClick={() => setEdit("new")} disabled={!devices.length}><Plus aria-hidden />Tạo bảng điều khiển</Button>;

  return <div className="space-y-5 sm:space-y-6">
    {overview ? <header className="iot-hero grid gap-7 rounded-[1.75rem] px-5 py-7 text-white sm:p-8 lg:grid-cols-[1fr_21rem] lg:items-center lg:px-10 lg:py-9">
      <div className="min-w-0">
        <LayoutDashboard aria-hidden className="mb-4 size-10 rounded-xl bg-white/12 p-2 text-[#a8eedf] ring-1 ring-white/20" />
        <h1 className="text-4xl leading-[1.08] font-black tracking-tight text-balance sm:text-5xl">Ichi IoT Dashboard</h1>
        <p className="mt-3 max-w-md text-pretty text-[#d5e9ee]">{real ? "Theo dõi cảm biến và điều khiển từ xa các thiết bị Ichi IoT." : "Theo dõi cảm biến và thử điều khiển thiết bị trong môi trường mô phỏng."}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {createButton}
          <Button asChild variant="outline" className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white">
            <Link href={iotDevicesPath}>Quản lý thiết bị <ArrowRight aria-hidden /></Link>
          </Button>
        </div>
      </div>
      {query.value && <section aria-label="Trạng thái thiết bị" className="rounded-2xl border border-white/20 bg-[#071f37]/65 p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#c7e5eb]">
          <Radio aria-hidden className="size-4 text-[#8ce5ce]" /> Trạng thái thiết bị
        </div>
        <dl className="grid grid-cols-3 gap-2">
          {[
            { label: "Tổng số", value: devices.length, color: "text-white" },
            { label: "Trực tuyến", value: online, color: "text-[#a8eedf]" },
            { label: "Ngoại tuyến", value: devices.length - online, color: "text-[#ffd0ad]" },
          ].map(({ label, value, color }) => <div key={label} className="min-w-0">
            <dt className="text-xs text-[#c7e5eb]">{label}</dt>
            <dd className={`mt-1 text-3xl leading-none font-bold tabular-nums ${color}`}>{value}</dd>
          </div>)}
        </dl>
        <div aria-hidden className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-[#8ce5ce]" style={{ width: devices.length ? `${online / devices.length * 100}%` : "0%" }} />
        </div>
      </section>}
    </header> : <PageTitle title="Bảng điều khiển" description={real ? "Theo dõi dữ liệu và điều khiển thiết bị thật." : "Theo dõi dữ liệu mô phỏng và gửi lệnh đến thiết bị mẫu."}>{createButton}</PageTitle>}
    <Feedback message={query.error ?? error} error />
    {!query.value && !query.error && <LoadingState />}
    {edit && <form onSubmit={submit} className={panelClass + " grid max-w-lg gap-3"} key={edit === "new" ? edit : edit.id}>
      <label className={labelClass}>Tên bảng điều khiển<input className={fieldClass} name="name" required maxLength={100} defaultValue={edit === "new" ? "" : edit.name}/></label>
      <label className={labelClass}>Thiết bị chính<DeviceSelect devices={devices} className={fieldClass}
        name="device" required defaultValue={edit === "new" ? "" : edit.deviceId}/></label>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>Lưu bảng</Button><Button type="button" variant="outline" onClick={() => setEdit(null)}>Hủy</Button></div>
    </form>}
    {query.value?.devices.length === 0 && <p className={panelClass}>Hãy <Link href={iotDevicesPath} className="font-semibold text-primary">thêm thiết bị</Link> để bắt đầu.</p>}
    {query.value && <div className={overview ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]" : undefined}>
      <section className="min-w-0 space-y-3" aria-label="Danh sách bảng điều khiển">
        {overview && <h2 className="text-xl font-bold tracking-tight">Bảng điều khiển</h2>}
        {boards.length === 0 ? <p className={panelClass}>Chưa có bảng điều khiển.</p> :
          <ul className={`grid gap-3 ${overview ? (boards.length > 1 ? "sm:grid-cols-2" : "") : "md:grid-cols-2 xl:grid-cols-3"}`}>
            {boards.map((board) => <li className="iot-overview-card min-w-0 overflow-hidden rounded-2xl border border-border bg-card" key={board.id}>
              <Link href={iotDashboardHref(board.id)} className="group block rounded-t-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                <div aria-hidden className="iot-card-preview flex min-h-24 items-center justify-between gap-2 px-4 py-3">
                  <LayoutDashboard className="size-10 shrink-0 rounded-xl bg-card p-2 text-[var(--iot-accent)] shadow-sm" />
                  <div className="grid grid-cols-3 gap-1.5">
                    {board.widgets.slice(0, 6).map((widget) => {
                      const Icon = widgetIcons[widget.type];
                      return <Icon className="size-7 rounded-md border border-border bg-card p-1 text-[var(--iot-accent)]" key={widget.id} />;
                    })}
                  </div>
                </div>
                <div className="flex min-w-0 items-center justify-between gap-3 px-4 pt-4">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold break-words group-hover:text-[var(--iot-accent)]">{board.name}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{devices.find((item) => item.id === board.deviceId)?.name ?? "Thiết bị đã bị xóa"} · {board.widgets.length} tiện ích</p>
                  </div>
                  <ArrowUpRight aria-hidden className="size-5 shrink-0 text-[var(--iot-accent)]" />
                </div>
              </Link>
              <div className="mt-4 flex flex-wrap gap-1 border-t border-border px-2 py-2">
                <Button variant="ghost" className="px-2.5" onClick={() => setEdit(board)}><Pencil aria-hidden />Sửa bảng</Button>
                <Button variant="ghost" className="px-2.5" disabled={busy} onClick={() => void act(() => repository.save(cloneDashboard(board)))}><Copy aria-hidden />Nhân bản</Button>
                <Button variant="ghost" className="px-2.5" disabled={busy} onClick={() => {
                  if (window.confirm("Xóa bảng “" + board.name + "”?")) void act(() => repository.remove(board.id));
                }}><Trash2 aria-hidden />Xóa bảng</Button>
              </div>
            </li>)}
          </ul>}
      </section>
      {overview && devices.length > 0 && <section className="min-w-0 space-y-3" aria-labelledby="iot-overview-devices">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight" id="iot-overview-devices">Thiết bị</h2>
          <Link className="text-sm font-semibold text-[var(--iot-accent)] hover:underline" href={iotDevicesPath}>Xem tất cả</Link>
        </div>
        <ul className="iot-overview-card divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {devices.slice(0, 4).map((device) => <li key={device.id}>
            <Link href={iotDeviceHref(device.id)} className="flex min-w-0 items-center gap-2.5 px-3 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
              <Radio aria-hidden className="size-8 shrink-0 rounded-lg bg-[var(--iot-tint)] p-1.5 text-[var(--iot-accent)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold break-words">{device.name}</span>
                <span className={`block text-xs ${device.status === "online" ? "text-[var(--iot-accent)]" : "text-muted-foreground"}`}>
                  {device.status === "online" ? "Trực tuyến" : "Ngoại tuyến"}
                </span>
              </span>
              <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>)}
        </ul>
      </section>}
    </div>}
  </div>;
}
