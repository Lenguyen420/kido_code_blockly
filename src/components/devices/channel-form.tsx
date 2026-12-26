"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import { isVirtualPin } from "@/core/iot/virtual-pins";
import { channelSchema } from "@/core/iot/validation";
import type { Channel } from "@/types/studio";

export function ChannelForm({ channel, channels = [], save, cancel, real = false }: {
  channel?: Channel; channels?: readonly Channel[]; real?: boolean;
  save: (channel: Channel) => Promise<void>; cancel: () => void;
}) {
  const [format, setFormat] = useState<Channel["type"] | "integer">(channel?.type === "number" && channel.integer ? "integer" : channel?.type ?? "number");
  const type = format === "integer" ? "number" : format;
  const [useDefault, setUseDefault] = useState(channel?.configuredValue !== undefined);
  const initialValue = real ? channel?.configuredValue : channel?.value;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const get = (key: string) => String(data.get(key) ?? "");
    const optionalNumber = (key: string) => get(key) === "" ? undefined : Number(get(key));
    const min = optionalNumber("min");
    const max = optionalNumber("max");
    const common = { id: channel?.id ?? (real ? get("pin").trim().toUpperCase() : crypto.randomUUID()), name: get("name"), access: get("access") };
    const candidate = type === "number" ? { ...common, type, value: real && !useDefault ? min ?? Math.min(0, max ?? 0) : Number(get("value")), min, max, unit: get("unit") } :
      { ...common, type, value: type === "boolean" ? get("value") === "true" : get("value") };
    const parsed = channelSchema.safeParse(candidate);
    if (real) {
      if (!isVirtualPin(common.id)) { setError("Chọn Virtual Pin từ V0 đến V255."); return; }
      if (!channel && channels.some(({ id }) => id === common.id)) { setError("Virtual Pin này đã được dùng trên thiết bị."); return; }
      if (!["read", "write", "read-write"].includes(common.access)) { setError("Chọn chiều dữ liệu hợp lệ."); return; }
      if (min !== undefined && max !== undefined && min > max) {
        setError("Giá trị nhỏ nhất phải nhỏ hơn hoặc bằng giá trị lớn nhất."); return;
      }
      if (format === "integer" && [min, max, useDefault ? candidate.value : undefined].some(
        (value) => value !== undefined && !Number.isSafeInteger(value),
      )) {
        setError("Giới hạn và giá trị mặc định phải là số nguyên hợp lệ."); return;
      }
    }
    if (!parsed.success) { setError("Kiểm tra kiểu và khoảng giá trị của kênh."); return; }
    submitting.current = true;
    setBusy(true);
    try {
      const value = parsed.data;
      await save(real ? {
        ...value, configuredValue: useDefault ? value.value : undefined,
        ...(value.type === "number" && { integer: format === "integer" }),
      } : value);
    } catch (error) { setError(error instanceof Error ? error.message : "Không thể lưu kênh."); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    {real && <label className={labelClass}>Virtual Pin<input className={fieldClass} name="pin" placeholder="V0" defaultValue={channel?.id} readOnly={Boolean(channel)} required maxLength={4}/></label>}
    <label className={labelClass}>Tên kênh<input className={fieldClass} name="name" defaultValue={channel?.name} maxLength={100} required/></label>
    <label className={labelClass}>Kiểu dữ liệu<select className={fieldClass} value={format} onChange={(event) => setFormat(event.target.value as typeof format)}>
      <option value="number">{real ? "Số thực" : "Số"}</option>{real && <option value="integer">Số nguyên</option>}<option value="boolean">Đúng / sai</option><option value="string">Văn bản</option>
    </select></label>
    <label className={labelClass}>Quyền truy cập<select className={fieldClass} name="access" defaultValue={channel?.access ?? "read-write"}>
      <option value="read">{real ? "Input · Thiết bị gửi dữ liệu" : "Chỉ đọc"}</option>
      <option value="write">{real ? "Output · Thiết bị nhận lệnh" : "Chỉ ghi"}</option>
      <option value="read-write">{real ? "Bidirectional · Gửi dữ liệu và nhận lệnh" : "Đọc và ghi"}</option>
    </select></label>
    {real && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useDefault}
      onChange={(event) => setUseDefault(event.target.checked)}/>Đặt giá trị mặc định</label>}
    {(!real || useDefault) && <label className={labelClass}>{real ? "Giá trị mặc định" : "Giá trị báo cáo"}
      {type === "boolean" ? <select className={fieldClass} name="value" defaultValue={String(initialValue === true)}>
        <option value="false">Tắt / sai</option><option value="true">Bật / đúng</option></select> :
        <input key={type} className={fieldClass} name="value" type={type === "number" ? "number" : "text"} step="any" maxLength={300}
          required={type === "number"} defaultValue={typeof initialValue === type ? String(initialValue) : type === "number" ? "0" : ""}/>}
    </label>}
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
