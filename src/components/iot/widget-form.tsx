"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { fieldClass, labelClass } from "@/components/ui/studio-ui";
import { canBindWidget, widgetLabels } from "@/core/iot/dashboard";
import type { Device, Widget } from "@/types/studio";

const types = Object.keys(widgetLabels) as Widget["type"][];

export function WidgetForm({ devices, primaryId, widget, onSubmit, onCancel, busy }: {
  devices: Device[]; primaryId: string; widget?: Widget;
  onSubmit: (fields: Pick<Widget, "type" | "deviceId" | "channelId" | "config">) => void;
  onCancel: () => void; busy: boolean;
}) {
  const [type, setType] = useState(widget?.type ?? "value");
  const [deviceId, setDeviceId] = useState(widget?.deviceId ?? primaryId);
  const channels = devices.find((device) => device.id === deviceId)?.channels.filter((channel) => canBindWidget(type, channel)) ?? [];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const channelId = String(data.get("channel"));
    if (!channels.some((channel) => channel.id === channelId)) return;
    onSubmit({ type, deviceId, channelId, config: { title: String(data.get("title")) } });
  }
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
    <label className={labelClass}>Tên tiện ích<input name="title" className={fieldClass} maxLength={90} required defaultValue={String(widget?.config.title ?? "")}/></label>
    <label className={labelClass}>Loại tiện ích<select className={fieldClass} value={type} onChange={(event) => setType(event.target.value as Widget["type"])}>
      {types.map((item) => <option value={item} key={item}>{widgetLabels[item]}</option>)}
    </select></label>
    <label className={labelClass}>Thiết bị<select className={fieldClass} value={deviceId} onChange={(event) => setDeviceId(event.target.value)}>
      {devices.every((item) => item.id !== deviceId) && <option value={deviceId} disabled>Chọn thiết bị</option>}
      {devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}
    </select></label>
    <label className={labelClass}>Kênh<select key={deviceId + type} className={fieldClass} name="channel" aria-label="Kênh" required defaultValue={widget && channels.some((channel) => channel.id === widget.channelId) ? widget.channelId : ""}>
      <option value="" disabled>{channels.length ? "Chọn kênh" : "Không có kênh tương thích"}</option>
      {channels.map((channel) => <option value={channel.id} key={channel.id}>{channel.name}</option>)}
    </select></label>
    <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={busy || !channels.length}>Lưu tiện ích</Button><Button type="button" variant="outline" onClick={onCancel}>Hủy</Button></div>
  </form>;
}
