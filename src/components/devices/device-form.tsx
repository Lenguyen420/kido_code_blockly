"use client";

import { useState, type FormEvent } from "react";
import { virtualBoardIds, boardProfiles } from "@/core/boards/profiles";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import type { BoardId, Device } from "@/types/studio";

export interface DeviceFields { name: string; boardId: BoardId; firmwareVersion: string; }

export function DeviceForm({ device, save, cancel }: {
  device?: Device; save: (fields: DeviceFields) => Promise<void>; cancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await save({ name: String(data.get("name")), boardId: data.get("board") as BoardId, firmwareVersion: String(data.get("firmware")) });
    } catch { setError("Không thể lưu thiết bị. Hãy kiểm tra các trường thông tin."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid max-w-lg gap-3">
    <label className={labelClass}>Tên thiết bị<input className={fieldClass} name="name" defaultValue={device?.name} required maxLength={100}/></label>
    <label className={labelClass}>Bo mạch<select className={fieldClass} name="board" defaultValue={device?.boardId}>
      {virtualBoardIds.map((id) => <option key={id} value={id}>{boardProfiles[id].label}</option>)}
    </select></label>
    <label className={labelClass}>Phiên bản phần mềm mẫu<input className={fieldClass} name="firmware" defaultValue={device?.firmwareVersion} maxLength={40}/></label>
    <Feedback error message={error} />
    <div className="flex gap-2"><Button type="submit" disabled={busy}>Lưu thiết bị</Button><Button type="button" variant="outline" onClick={cancel}>Hủy</Button></div>
  </form>;
}
