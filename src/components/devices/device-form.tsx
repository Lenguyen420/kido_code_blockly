"use client";

import { useRef, useState, type FormEvent } from "react";
import { virtualBoardIds, boardProfiles } from "@/core/boards/profiles";
import { Button } from "@/components/ui/button";
import { ichiBoards } from "@/services/ichi-repository";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import type { BoardId, Device, IchiBoardType } from "@/types/studio";

export interface DeviceFields { name: string; boardId: BoardId; firmwareVersion: string; ichiBoardType?: IchiBoardType; }

export function DeviceForm({ device, save, cancel, real = false }: {
  device?: Device; real?: boolean; save: (fields: DeviceFields) => Promise<void>; cancel: () => void;
}) {
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const data = new FormData(event.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const board = String(data.get("board"));
      const ichiBoardType = real ? board as IchiBoardType : undefined;
      await save({
        name: String(data.get("name")), firmwareVersion: String(data.get("firmware")),
        boardId: ichiBoardType ? ichiBoards[ichiBoardType].boardId : board as BoardId,
        ...(ichiBoardType && { ichiBoardType }),
      });
    } catch (error) { setError(real && error instanceof Error ? error.message : "Không thể lưu thiết bị. Hãy kiểm tra các trường thông tin."); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <form onSubmit={submit} className="grid max-w-lg gap-3">
    <label className={labelClass}>Tên thiết bị<input className={fieldClass} name="name" defaultValue={device?.name} required maxLength={100}/></label>
    <label className={labelClass}>Bo mạch<select className={fieldClass} name="board" defaultValue={real ? device?.ichiBoardType : device?.boardId}>
      {real ? Object.entries(ichiBoards).map(([id, board]) => <option key={id} value={id}>{board.label}</option>) :
        virtualBoardIds.map((id) => <option key={id} value={id}>{boardProfiles[id].label}</option>)}
    </select></label>
    <label className={labelClass}>{real ? "Phiên bản firmware" : "Phiên bản phần mềm mẫu"}<input className={fieldClass} name="firmware" defaultValue={device?.firmwareVersion} maxLength={real ? 64 : 40}/></label>
    <Feedback error message={error} />
    <div className="flex gap-2"><Button type="submit" disabled={busy}>Lưu thiết bị</Button><Button type="button" variant="outline" onClick={cancel}>Hủy</Button></div>
  </form>;
}
