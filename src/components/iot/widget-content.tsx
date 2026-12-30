"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass } from "@/components/ui/studio-ui";
import { canBindWidget, textInputLimit, textInputStatus } from "@/core/iot/dashboard";
import { IchiCommandTimeout, sendIchiCommand } from "@/services/ichi-repository";
import { useRealIoT } from "./guest-iot";
import { TelemetryChart } from "./telemetry-chart";
import { ToggleControl } from "./device-control";
import { sensorUnit } from "@/core/iot/virtual-pins";
import { telemetryChartPoints } from "@/core/iot/telemetry-history";
import { sendDemoCommand } from "@/services/local-iot-transport";
import type { Channel, ChannelValue, Device, Telemetry, Widget } from "@/types/studio";

const display = (value: ChannelValue) => typeof value === "boolean" ? value ? "Bật" : "Tắt" : String(value);

export function WidgetContent({ widget, device, samples, stale }: { widget: Widget; device?: Device; samples: Telemetry[]; stale: boolean; }) {
  const real = useRealIoT();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ message: "", error: false });
  const channel = device?.channels.find((item) => item.id === widget.channelId);
  if (!device || !channel) return <p className="p-3 text-sm text-muted-foreground">Kênh không khả dụng.</p>;
  if (!canBindWidget(widget.type, channel)) return <p className="p-3 text-sm text-muted-foreground">
    {real ? "Kiểu hoặc chiều dữ liệu của kênh không tương thích với tiện ích." : "Kênh không khả dụng."}
  </p>;
  const online = device.status === "online";
  async function send(boundChannel: Channel, value: ChannelValue) {
    if (sending.current || !online) return;
    sending.current = true;
    setBusy(true); setMessage({ message: real ? "Đang chờ ACK từ thiết bị…" : "Đang chờ xác nhận mô phỏng…", error: false });
    try {
      const ack = await (real ? sendIchiCommand : sendDemoCommand)(widget.deviceId, boundChannel.id, value);
      if (ack.status === "ack") {
        const source = real ? "Thiết bị xác nhận" : "Mô phỏng xác nhận";
        setMessage({ message: `${source} giá trị ${display(ack.reportedValue)}.`, error: false });
      } else {
        const outcome = ack.status === "expired" ? "Hết thời gian chờ" : "Lệnh thất bại";
        setMessage({ message: `${outcome}. ${ack.error}`, error: true });
      }
    } catch (error) {
      const outcome = error instanceof IchiCommandTimeout ? "Hết thời gian chờ" : "Không thể hoàn tất lệnh";
      setMessage({ message: error instanceof Error ? `${outcome}. ${error.message}` : `${outcome}.`, error: true });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const name = String(widget.config.title);
  const disabled = busy || !online;
  const hasValue = !real || channel.reported;
  const reading = widget.type === "line-chart" && channel.type === "number"
    ? (hasValue ? channel.value : telemetryChartPoints(samples).at(-1)?.value) : undefined;
  const unit = channel.type === "number" ? channel.unit?.trim() || sensorUnit(channel.name) : undefined;
  const renderedValue = !hasValue ? "Chưa có dữ liệu" : display(channel.value) + (unit ? " " + unit : "");
  return <div className="space-y-2 p-3 pt-2">
    {(!online || stale) && <p className="text-xs text-amber-800 dark:text-amber-300">{online ? "Dữ liệu cũ" : "Ngoại tuyến · Giá trị cuối"}</p>}
    {widget.type === "switch" && channel.type === "boolean" && <ToggleControl channel={channel} title={name}
      busy={busy} online={online} onChange={(value) => void send(channel, value)} />}
    {widget.type === "button" && channel.type === "boolean" && <Button aria-label={name} disabled={disabled} onClick={() => void send(channel, true)}>Gửi tín hiệu bật</Button>}
    {widget.type === "slider" && channel.type === "number" && <Slider key={channel.value} channel={channel} name={name} disabled={disabled} send={(value) => send(channel, value)}/>}
    {widget.type === "text-input" && channel.type === "string" && <TextInput name={name} disabled={disabled}
      current={hasValue ? channel.value : undefined} send={value => send(channel, value)} />}
    {widget.type === "gauge" && channel.type === "number" && <div className="space-y-2">
      <p className="text-3xl font-bold tracking-tight tabular-nums">{renderedValue}</p>{hasValue && <meter className="iot-meter block h-2 w-full" aria-label={name}
        min={channel.min ?? Math.min(0, channel.value)} max={channel.max ?? Math.max(100, channel.value)} value={channel.value}/>}
    </div>}
    {widget.type === "value" && <p className="text-3xl font-bold tracking-tight break-words tabular-nums">{renderedValue}</p>}
    {widget.type === "led" && <p className="flex items-center gap-2"><span aria-hidden className={"block size-4 rounded-full " + (hasValue && channel.value ? "bg-emerald-500" : "bg-slate-400")}/>{renderedValue}</p>}
    {widget.type === "terminal" && <div className="max-h-24 overflow-auto rounded bg-muted p-2 font-mono text-xs">
      {samples.length ? samples.slice(-12).reverse().map((sample) => <p className="break-words" key={sample.id}>{new Date(sample.timestamp).toLocaleTimeString("vi-VN")} · {display(sample.value)}</p>) : "Chưa có dữ liệu."}
    </div>}
    {widget.type === "line-chart" && channel.type === "number" && <>
      <TelemetryChart samples={samples} title={name} name={channel.name} unit={unit} height="h-20" />
      <output className="iot-reading" aria-label={name}>
        {reading !== undefined ? <>
          {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(reading)}
          <span>{unit}</span>
        </> : "—"}
      </output>
    </>}
    {!(busy && widget.type === "switch") && <div className="break-words"><Feedback {...message}/></div>}
  </div>;
}

function TextInput({ name, disabled, current, send }: {
  name: string; disabled: boolean; current?: string; send: (value: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const { bytes, error, valid } = textInputStatus(draft);
  return <form className="space-y-2" onSubmit={event => {
    event.preventDefault();
    if (valid && !disabled) void send(draft);
  }}>
    <p className="truncate text-xs text-muted-foreground" title={current}>
      {current === undefined ? "Chưa có dữ liệu" : `Giá trị hiện tại · ${current}`}
    </p>
    <div className="flex items-center gap-2">
      <input type="text" className={fieldClass + " min-w-0 flex-1"} aria-label={name} aria-invalid={!!error}
        placeholder="Nhập văn bản" value={draft} onChange={event => setDraft(event.target.value)} disabled={disabled} />
      <Button type="submit" disabled={disabled || !valid}>Gửi</Button>
    </div>
    <p className="text-xs text-muted-foreground">{bytes}/{textInputLimit} byte UTF-8</p>
    <Feedback error message={error} />
  </form>;
}

function Slider({ channel, name, disabled, send }: { channel: Extract<Channel, { type: "number" }>; name: string; disabled: boolean; send: (value: number) => Promise<void>; }) {
  const [draft, setDraft] = useState<number | null>(null);
  const value = draft ?? channel.value;
  return <form className="space-y-1" onSubmit={async (event) => {
    event.preventDefault();
    if (disabled) return;
    await send(value);
    setDraft(null);
  }}>
    <div className="flex items-center gap-2">
      <input className="min-w-0 flex-1 accent-primary" aria-label={name} type="range" min={channel.min ?? Math.min(0, channel.value)} max={channel.max ?? Math.max(100, channel.value)} step={channel.integer ? 1 : 0.5}
        value={value} onChange={(event) => setDraft(event.target.valueAsNumber)} disabled={disabled}/>
      <output className={fieldClass + " min-h-0 shrink-0 px-2 py-1"}>{value}{channel.unit}</output>
    </div>
    <Button variant="outline" disabled={disabled} type="submit">Gửi giá trị</Button>
  </form>;
}
