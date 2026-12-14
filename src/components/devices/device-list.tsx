"use client";

import { useState } from "react";
import Link from "next/link";
import { Radio } from "lucide-react";
import { LoadingState } from "@/components/layout/loading-state";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, panelClass } from "@/components/ui/studio-ui";
import { boardProfiles } from "@/core/boards/profiles";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { changeDevice, deviceRepository } from "@/services/device-repository";
import { studioApiEnabled } from "@/services/studio-api";
import { createApiDemo } from "@/services/studio-demo";
import type { Device } from "@/types/studio";
import { DeviceForm } from "./device-form";

export const statusLabel = { online: "Trực tuyến", offline: "Ngoại tuyến" } as const;

export function DeviceList() {
  const query = useIoTQuery(deviceRepository.list);
  const [state, setState] = useState("");
  const [term, setTerm] = useState("");
  const [edit, setEdit] = useState<Device | "new" | null>(null);
  const [error, setError] = useState("");
  const [creatingDemo, setCreatingDemo] = useState(false);
  const devices = query.value?.filter((device) => (!state || device.status === state) &&
    [device.name, device.id].some((item) => item.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())));
  return <div className="space-y-5">
    <PageTitle title="Thiết bị" description="Quản lý thiết bị, kênh và dữ liệu IoT mô phỏng.">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setEdit("new")}>Thêm thiết bị</Button>
        {studioApiEnabled && <Button variant="outline" disabled={creatingDemo} onClick={async () => {
          setCreatingDemo(true); setError("");
          try { await createApiDemo(); }
          catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể tạo dữ liệu mẫu."); }
          finally { setCreatingDemo(false); query.reload(); }
        }}>Tạo dữ liệu mẫu</Button>}
      </div>
    </PageTitle>
    {edit && <section className={panelClass}><DeviceForm key={edit === "new" ? edit : edit.id} device={edit === "new" ? undefined : edit}
      cancel={() => setEdit(null)} save={async (fields) => {
        if (edit === "new") await deviceRepository.save({ ...fields, id: crypto.randomUUID(), status: "offline", lastSeen: null, channels: [] });
        else await changeDevice(edit.id, (device) => ({ ...device, ...fields }));
        setEdit(null);
      }}/></section>}
    <div className="flex flex-wrap gap-2"><input className={fieldClass} aria-label="Tìm thiết bị" placeholder="Tìm thiết bị…" value={term} onChange={(event) => setTerm(event.target.value)}/>
      <select className={fieldClass} aria-label="Lọc trạng thái" value={state} onChange={(event) => setState(event.target.value)}>
        <option value="">Tất cả trạng thái</option><option value="online">Trực tuyến</option><option value="offline">Ngoại tuyến</option>
      </select></div>
    <Feedback message={query.error ?? error} error />
    {!query.value && !query.error && <LoadingState />}
    {devices?.length === 0 && <p className={panelClass}>Không có thiết bị phù hợp.</p>}
    <ul className="grid gap-3 md:grid-cols-2">{devices?.map((device) => <li key={device.id} className={panelClass}>
      <div className="flex items-start gap-3"><Radio className={device.status === "online" ? "text-teal-600 dark:text-teal-300" : "text-muted-foreground"}/>
        <div className="min-w-0"><Link className="break-words text-lg font-semibold text-primary hover:underline" href={"/devices/" + device.id}>{device.name}</Link>
          <p className="text-sm text-muted-foreground">{boardProfiles[device.boardId].label} · {statusLabel[device.status]}</p>
          <p className="mt-1 break-all text-xs text-muted-foreground">{device.id}</p></div>
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" onClick={() => setEdit(device)}>Sửa thiết bị</Button>
        <Button variant="ghost" onClick={async () => {
          if (!window.confirm("Xóa thiết bị “" + device.name + "” và lịch sử của nó?")) return;
          try { await deviceRepository.remove(device.id); setError(""); } catch { setError("Không thể xóa thiết bị."); }
        }}>Xóa thiết bị</Button>
      </div>
    </li>)}</ul>
  </div>;
}
