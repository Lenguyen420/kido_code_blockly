"use client";

import { useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { ToggleControl } from "@/components/iot/device-control";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass } from "@/components/ui/studio-ui";
import { useRealIoT } from "@/components/iot/guest-iot";
import { sendIchiCommand } from "@/services/ichi-repository";
import { sendDemoCommand } from "@/services/local-iot-transport";
import type { Channel, Device } from "@/types/studio";

export function ChannelCommand({ device, channel }: { device: Device; channel: Channel }) {
  const real = useRealIoT();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [state, setState] = useState({ message: "", error: false });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get("value") ?? "");
    const value = channel.type === "number" ? Number(raw) : channel.type === "boolean" ? raw === "true" : raw;
    await send(value);
  }
  async function send(value: string | number | boolean) {
    if (sending.current || device.status !== "online") return;
    sending.current = true;
    setBusy(true); setState({ message: real ? "Đang chờ ACK từ thiết bị…" : "Đang chờ xác nhận mô phỏng…", error: false });
    try {
      const ack = await (real ? sendIchiCommand : sendDemoCommand)(device.id, channel.id, value);
      setState(ack.status === "ack" ? { message: real ? "Đã nhận ACK từ thiết bị." : "Đã nhận ACK. Phản hồi mô phỏng.", error: false } : { message: ack.error, error: true });
    } catch (error) { setState({ message: error instanceof Error ? error.message : "Không thể gửi lệnh.", error: true }); }
    finally { sending.current = false; setBusy(false); }
  }
  if (real && channel.type === "boolean") return <div className="mt-3 space-y-2">
    <ToggleControl channel={channel} title={channel.name} busy={busy} online={device.status === "online"} onChange={(value) => void send(value)} />
    {!busy && <Feedback {...state} />}
  </div>;
  return <form onSubmit={submit} className="mt-3 space-y-2">
    <div className="flex flex-wrap gap-2">
      {channel.type === "boolean" ?
        <select className={fieldClass} name="value" aria-label={"Giá trị gửi cho " + channel.name}><option value="true">Bật</option><option value="false">Tắt</option></select> :
        <input className={fieldClass} name="value" aria-label={"Giá trị gửi cho " + channel.name} type={channel.type === "number" ? "number" : "text"}
          step={channel.type === "number" && channel.integer ? 1 : "any"} min={channel.type === "number" ? channel.min : undefined} max={channel.type === "number" ? channel.max : undefined}
          maxLength={300} required={channel.type === "number"} defaultValue={String(channel.value)}/>}
      <Button className="rounded-xl" disabled={busy || device.status !== "online"} type="submit"><Send aria-hidden />Gửi lệnh</Button>
    </div>
    <Feedback {...state}/>
  </form>;
}
