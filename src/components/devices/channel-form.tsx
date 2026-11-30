"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import { channelSchema } from "@/core/iot/validation";
import type { Channel } from "@/types/studio";

export function ChannelForm({ channel, save, cancel }: { channel?: Channel; save: (channel: Channel) => Promise<void>; cancel: () => void; }) {
  const [type, setType] = useState<Channel["type"]>(channel?.type ?? "number");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "");
    const optionalNumber = (key: string) => get(key) === "" ? undefined : Number(get(key));
    const common = { id: channel?.id ?? crypto.randomUUID(), name: get("name"), access: get("access") };
    const candidate = type === "number" ? { ...common, type, value: Number(get("value")), min: optionalNumber("min"), max: optionalNumber("max"), unit: get("unit") } :
      { ...common, type, value: type === "boolean" ? get("value") === "true" : get("value") };
    const parsed = channelSchema.safeParse(candidate);
    if (!parsed.success) { setError("Kiểm tra kiểu và khoảng giá trị của kênh."); return; }
    setBusy(true);
    try { await save(parsed.data); } catch (error) { setError(error instanceof Error ? error.message : "Không thể lưu kênh."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    <label className={labelClass}>Tên kênh<input className={fieldClass} name="name" defaultValue={channel?.name} maxLength={100} required/></label>
    <label className={labelClass}>Kiểu dữ liệu<select className={fieldClass} value={type} onChange={(event) => setType(event.target.value as Channel["type"])}>
      <option value="number">Số</option><option value="boolean">Đúng / sai</option><option value="string">Văn bản</option>
    </select></label>
    <label className={labelClass}>Quyền truy cập<select className={fieldClass} name="access" defaultValue={channel?.access ?? "read-write"}>
      <option value="read">Chỉ đọc</option><option value="write">Chỉ ghi</option><option value="read-write">Đọc và ghi</option>
    </select></label>
    <label className={labelClass}>Giá trị báo cáo
      {type === "boolean" ? <select className={fieldClass} name="value" defaultValue={String(channel?.type === "boolean" && channel.value)}>
        <option value="false">Tắt / sai</option><option value="true">Bật / đúng</option></select> :
        <input key={type} className={fieldClass} name="value" type={type === "number" ? "number" : "text"} step="any" maxLength={300}
          required={type === "number"} defaultValue={channel?.type === type ? String(channel.value) : type === "number" ? "0" : ""}/>}
    </label>
    {type === "number" && <>
      <label className={labelClass}>Giá trị nhỏ nhất<input className={fieldClass} type="number" step="any" name="min" defaultValue={channel?.type === "number" ? channel.min : undefined}/></label>
      <label className={labelClass}>Giá trị lớn nhất<input className={fieldClass} type="number" step="any" name="max" defaultValue={channel?.type === "number" ? channel.max : undefined}/></label>
      <label className={labelClass}>Đơn vị<input className={fieldClass} name="unit" maxLength={24} defaultValue={channel?.type === "number" ? channel.unit : undefined}/></label>
    </>}
    <div className="space-y-2 sm:col-span-2"><Feedback message={error} error/>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>Lưu kênh</Button><Button type="button" variant="outline" onClick={cancel}>Hủy</Button></div>
    </div>
  </form>;
}
