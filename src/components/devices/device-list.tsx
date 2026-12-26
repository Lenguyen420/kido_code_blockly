"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Radio, Search, Pencil, Trash2 } from "lucide-react";
import { DeviceIllustration } from "@/components/iot/device-control";
import { LoadingState } from "@/components/layout/loading-state";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { boardProfiles } from "@/core/boards/profiles";
import { iotDeviceHref } from "@/core/iot/routes";
import { useIchiDevices } from "@/hooks/use-ichi-realtime";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { changeDevice, deviceRepository } from "@/services/device-repository";
import { useRealIoT } from "@/components/iot/guest-iot";
import { ichiBoards, ichiDevices, mergeIchiDevice } from "@/services/ichi-repository";
import { IchiError } from "@/services/ichi-api";
import { studioApiEnabled } from "@/services/studio-api";
import { createApiDemo } from "@/services/studio-demo";
import type { Device } from "@/types/studio";
import { DeviceForm } from "./device-form";

export const statusLabel = { online: "Trực tuyến", offline: "Ngoại tuyến" } as const;

export function DeviceList({ inIoT = false }: { inIoT?: boolean }) {
  const real = useRealIoT();
  const repository = real ? ichiDevices : deviceRepository;
  const [state, setState] = useState("");
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const deleting = useRef(new Set<string>());
  const [busyDeletes, setBusyDeletes] = useState<string[]>([]);
  const [retryDeletes, setRetryDeletes] = useState<Pick<Device, "id" | "name">[]>([]);
  useEffect(() => {
    if (!real) return;
    const timer = setTimeout(() => setSearch(term.trim()), 250);
    return () => clearTimeout(timer);
  }, [real, term]);
  const load = useCallback(async () => {
    if (!real) return { devices: await deviceRepository.list(), pending: [] };
    const [devices, pending] = await Promise.all([ichiDevices.list({ search: search || undefined }), ichiDevices.pendingRemovals()]);
    return { devices, pending };
  }, [real, search]);
  const query = useIoTQuery(load, real);
  const [edit, setEdit] = useState<Device | "new" | null>(null);
  const [error, setError] = useState("");
  const [creatingDemo, setCreatingDemo] = useState(false);
  const snapshots = useIchiDevices(real, query.value?.devices.map(({ id }) => id) ?? []);
  const devices = query.value?.devices.map((device) => mergeIchiDevice(device, snapshots.get(device.id)))
    .filter((device) => device !== undefined).filter((device) => (!state || device.status === state) &&
    (real || [device.name, device.id].some((item) => item.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase()))));
  const pending = new Map([...(query.value?.pending ?? []), ...retryDeletes].map((device) => [device.id, device]));

  async function remove(device: Pick<Device, "id" | "name">, retry = false) {
    if (deleting.current.has(device.id)) return;
    if (!retry && !window.confirm("Xóa thiết bị “" + device.name + "” và lịch sử của nó?")) return;
    deleting.current.add(device.id);
    setBusyDeletes((ids) => [...ids, device.id]);
    setError("");
    try {
      await repository.remove(device.id);
      setRetryDeletes((items) => items.filter(({ id }) => id !== device.id));
    } catch (failure) {
      const status = failure instanceof IchiError ? failure.status : undefined;
      if (real && status === 404) {
        setRetryDeletes((items) => items.filter(({ id }) => id !== device.id));
      } else if (real && status !== undefined && [0, 408, 502, 503, 504].includes(status)) {
        setRetryDeletes((items) => [...items.filter(({ id }) => id !== device.id), device]);
        setError("Chưa xác nhận xóa xong. Bạn có thể thử xóa lại để hoàn tất thu hồi MQTT và dọn dữ liệu.");
      } else {
        setError(real && failure instanceof Error ? failure.message : "Không thể xóa thiết bị.");
      }
    } finally {
      deleting.current.delete(device.id);
      setBusyDeletes((ids) => ids.filter((id) => id !== device.id));
      if (real) query.reload();
    }
  }

  return <div className="space-y-5">
    <PageTitle title="Thiết bị" description={real ? "Quản lý thiết bị và Datastream trên Ichi IoT." : "Quản lý thiết bị, kênh và dữ liệu IoT mô phỏng."}>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setEdit("new")}>{inIoT && <Plus aria-hidden />}Thêm thiết bị</Button>
        {!real && studioApiEnabled && <Button variant="outline" disabled={creatingDemo} onClick={async () => {
          setCreatingDemo(true); setError("");
          try { await createApiDemo(); }
          catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể tạo dữ liệu mẫu."); }
          finally { setCreatingDemo(false); query.reload(); }
        }}>Tạo dữ liệu mẫu</Button>}
      </div>
    </PageTitle>
    {edit && <section className={panelClass}><DeviceForm real={real} key={edit === "new" ? edit : edit.id} device={edit === "new" ? undefined : edit}
      cancel={() => setEdit(null)} save={async (fields) => {
        if (real) await ichiDevices.save(fields, edit === "new" ? undefined : edit.id);
        else if (edit === "new") await deviceRepository.save({ ...fields, id: crypto.randomUUID(), status: "offline", lastSeen: null, channels: [] });
        else await changeDevice(edit.id, (device) => ({ ...device, ...fields }));
        setEdit(null);
      }}/></section>}
    <div className={inIoT ? "flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3" : "flex flex-wrap gap-2"}>
      <div className={inIoT ? "relative min-w-0 flex-1 sm:max-w-sm" : undefined}>
        {inIoT && <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />}
        <input className={fieldClass + (inIoT ? " w-full pl-9" : "")} aria-label="Tìm thiết bị" placeholder="Tìm thiết bị…" maxLength={real ? 100 : undefined} value={term} onChange={(event) => setTerm(event.target.value)}/>
      </div>
      <select className={fieldClass} aria-label="Lọc trạng thái" value={state} onChange={(event) => setState(event.target.value)}>
        <option value="">Tất cả trạng thái</option><option value="online">Trực tuyến</option><option value="offline">Ngoại tuyến</option>
      </select></div>
    <Feedback message={query.error ?? error} error />
    {[...pending.values()].map((device) => <Button key={device.id} variant="outline" disabled={busyDeletes.includes(device.id)}
      onClick={() => void remove(device, true)}>Thử xóa lại {device.name}</Button>)}
    {!query.value && !query.error && <LoadingState />}
    {devices?.length === 0 && <p className={panelClass}>Không có thiết bị phù hợp.</p>}
    <ul className="grid gap-3 md:grid-cols-2">{devices?.map((device) => <li key={device.id} className={panelClass + (inIoT ? " iot-overview-card" : "")}>
      <div className="flex items-start gap-3"><div className="iot-device-icon">
        {inIoT && <DeviceIllustration name={device.name} value={device.channels.some((channel) => channel.type === "boolean" && channel.reported && channel.value)} />}
        <Radio aria-hidden className={inIoT ? "size-11 shrink-0 rounded-xl bg-[var(--iot-tint)] p-2.5 text-[var(--iot-accent)]" : device.status === "online" ? "text-teal-600 dark:text-teal-300" : "text-muted-foreground"}/>
      </div>
        <div className="min-w-0 flex-1"><Link className="break-words text-lg font-semibold text-primary hover:underline" href={inIoT ? iotDeviceHref(device.id) : "/devices/" + encodeURIComponent(device.id)}>{device.name}</Link>
          <p className="text-sm text-muted-foreground">{device.ichiBoardType ? ichiBoards[device.ichiBoardType].label : boardProfiles[device.boardId].label}{!inIoT && ` · ${statusLabel[device.status]}`}</p>
          <p className="mt-1 break-all text-xs text-muted-foreground">{device.id}</p></div>
        {inIoT && <span className={`rounded-full px-2 py-1 text-xs font-semibold ${device.status === "online" ? "bg-[var(--iot-tint)] text-[var(--iot-accent)]" : "bg-muted text-muted-foreground"}`}>{statusLabel[device.status]}</span>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" disabled={busyDeletes.includes(device.id)} onClick={() => setEdit(device)}><Pencil aria-hidden />Sửa thiết bị</Button>
        <Button variant="ghost" className="hover:text-red-500" disabled={busyDeletes.includes(device.id)} onClick={() => void remove(device)}><Trash2 aria-hidden />Xóa thiết bị</Button>
      </div>
    </li>)}</ul>
  </div>;
}
