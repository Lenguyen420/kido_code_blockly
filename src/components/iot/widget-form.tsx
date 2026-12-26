"use client";

import { useState, type FormEvent } from "react";
import { useRealIoT } from "./guest-iot";
import { VirtualPinSelect } from "./virtual-pin-select";
import { DeviceSelect } from "@/components/devices/device-select";
import { Button } from "@/components/ui/button";
import { fieldClass, labelClass } from "@/components/ui/studio-ui";
import { canBindWidget, widgetChannelDefault, widgetLabels } from "@/core/iot/dashboard";
import type { Device, Widget } from "@/types/studio";

const types = Object.keys(widgetLabels) as Widget["type"][];

export function WidgetForm({ devices, primaryId, widget, onSubmit, onCancel, busy }: {
  devices: Device[]; primaryId: string; widget?: Widget;
  onSubmit: (fields: Pick<Widget, "type" | "deviceId" | "channelId" | "config">) => void;
  onCancel: () => void; busy: boolean;
}) {
  const real = useRealIoT();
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
    <label className={labelClass}>Thiết bị<DeviceSelect devices={devices} className={fieldClass}
      value={deviceId} onChange={(event) => setDeviceId(event.target.value)}/></label>
    <label className={labelClass}>Kênh<VirtualPinSelect key={`${deviceId}:${type}`} channels={channels} real={real}
      className={fieldClass} name="channel" aria-label="Kênh" required
      defaultValue={widgetChannelDefault(deviceId, channels, widget)}/></label>
    <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={busy || !channels.length}>Lưu tiện ích</Button><Button type="button" variant="outline" onClick={onCancel}>Hủy</Button></div>
  </form>;
}
