"use client";

import { useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass } from "@/components/ui/studio-ui";
import { canBindWidget } from "@/core/iot/dashboard";
import { sendDemoCommand } from "@/services/local-iot-transport";
import type { Channel, ChannelValue, Device, Telemetry, Widget } from "@/types/studio";

const display = (value: ChannelValue) => typeof value === "boolean" ? value ? "Bật" : "Tắt" : String(value);

export function WidgetContent({ widget, device, samples, stale }: { widget: Widget; device?: Device; samples: Telemetry[]; stale: boolean; }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ message: "", error: false });
  const channel = device?.channels.find((item) => item.id === widget.channelId);
  if (!device || !channel || !canBindWidget(widget.type, channel)) return <p className="p-3 text-sm text-muted-foreground">Kênh không khả dụng.</p>;
  const online = device.status === "online";
  async function send(boundChannel: Channel, value: ChannelValue) {
    setBusy(true); setMessage({ message: "Đang chờ xác nhận…", error: false });
    try {
      const ack = await sendDemoCommand(widget.deviceId, boundChannel.id, value);
      setMessage(ack.status === "ack" ? { message: "Đã nhận ACK.", error: false } : { message: ack.error, error: true });
    } catch (error) { setMessage({ message: error instanceof Error ? error.message : "Không thể gửi lệnh.", error: true }); }
    finally { setBusy(false); }
  }
  const name = String(widget.config.title);
  const disabled = busy || !online;
  const renderedValue = display(channel.value) + (channel.type === "number" && channel.unit ? " " + channel.unit : "");
  return <div className="space-y-2 p-3 pt-2">
    {(!online || stale) && <p className="text-xs text-amber-800 dark:text-amber-300">{online ? "Dữ liệu cũ" : "Ngoại tuyến · Giá trị cuối"}</p>}
    {widget.type === "switch" && channel.type === "boolean" && <Button role="switch" aria-label={name} aria-checked={channel.value}
      disabled={disabled} variant={channel.value ? "default" : "outline"} onClick={() => void send(channel, !channel.value)}>{renderedValue}</Button>}
    {widget.type === "button" && channel.type === "boolean" && <Button aria-label={name} disabled={disabled} onClick={() => void send(channel, true)}>Gửi tín hiệu bật</Button>}
    {widget.type === "slider" && channel.type === "number" && <Slider key={channel.value} channel={channel} name={name} disabled={disabled} send={(value) => void send(channel, value)}/>}
    {widget.type === "gauge" && channel.type === "number" && <div className="space-y-2">
      <p className="text-xl font-bold">{renderedValue}</p><meter className="h-3 w-full" aria-label={name}
        min={channel.min ?? Math.min(0, channel.value)} max={channel.max ?? Math.max(100, channel.value)} value={channel.value}/>
    </div>}
    {widget.type === "value" && <p className="break-words text-xl font-bold">{renderedValue}</p>}
    {widget.type === "led" && <p className="flex items-center gap-2"><span aria-hidden className={"block size-4 rounded-full " + (channel.value ? "bg-emerald-500" : "bg-slate-400")}/>{renderedValue}</p>}
    {widget.type === "terminal" && <div className="max-h-24 overflow-auto rounded bg-muted p-2 font-mono text-xs">
      {samples.length ? samples.slice(-12).reverse().map((sample) => <p className="break-words" key={sample.id}>{new Date(sample.timestamp).toLocaleTimeString("vi-VN")} · {display(sample.value)}</p>) : "Chưa có dữ liệu."}
    </div>}
    {widget.type === "line-chart" && (samples.length ? <div className="h-24 min-w-0" aria-label={"Biểu đồ " + name}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1}>
        <LineChart data={samples.filter((sample) => typeof sample.value === "number").map((sample) => ({ time: new Date(sample.timestamp).toLocaleTimeString("vi-VN"), value: sample.value }))}>
          <XAxis dataKey="time" hide/><YAxis hide domain={["auto", "auto"]}/><Tooltip/><Line dataKey="value" name={channel.name} stroke="var(--primary)" strokeWidth={2} dot isAnimationActive={false}/>
        </LineChart>
      </ResponsiveContainer>
    </div> : <p className="text-sm text-muted-foreground">Chưa có dữ liệu.</p>)}
    <Feedback {...message}/>
  </div>;
}

function Slider({ channel, name, disabled, send }: { channel: Extract<Channel, { type: "number" }>; name: string; disabled: boolean; send: (value: number) => void; }) {
  const [value, setValue] = useState(channel.value);
  return <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); send(value); }}>
    <div className="flex items-center gap-2">
      <input className="min-w-0 flex-1 accent-primary" aria-label={name} type="range" min={channel.min ?? Math.min(0, channel.value)} max={channel.max ?? Math.max(100, channel.value)} step={0.5}
        value={value} onChange={(event) => setValue(event.target.valueAsNumber)} disabled={disabled}/>
      <output className={fieldClass + " min-h-0 shrink-0 px-2 py-1"}>{value}{channel.unit}</output>
    </div>
    <Button variant="outline" disabled={disabled} type="submit">Gửi giá trị</Button>
  </form>;
}
