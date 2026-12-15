"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import { boardIds, boardProfiles, selectableBoardIds } from "@/core/boards/profiles";
import type { BoardId, Project } from "@/types/studio";

export function ProjectForm({ initial, board, onSave, onCancel }: {
  initial?: Pick<Project, "name" | "boardId" | "description">; board?: BoardId;
  onSave: (name: string, board: BoardId, description: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await onSave(String(fields.get("name")), String(fields.get("board")) as BoardId, String(fields.get("description")));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể lưu dự án.");
    } finally { setBusy(false); }
  }
  return <form className="grid gap-3" onSubmit={submit}>
    <label className={labelClass}>Tên dự án<input className={fieldClass} name="name" required maxLength={100} defaultValue={initial?.name}/></label>
    <label className={labelClass}>Bo mạch<select className={fieldClass} name="board" defaultValue={initial?.boardId ?? board ?? boardIds[0]}>
      {(initial?.boardId === "yolobit-rover" ? boardIds : selectableBoardIds).map((id) => <option key={id} value={id}>{boardProfiles[id].label}</option>)}
    </select></label>
    <label className={labelClass}>Mô tả<textarea className={fieldClass} name="description" maxLength={1000} rows={2} defaultValue={initial?.description}/></label>
    <Feedback message={error} error />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{initial ? "Lưu thay đổi" : "Tạo và mở trình lập trình"}</Button>
      {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>}
    </div>
  </form>;
}
