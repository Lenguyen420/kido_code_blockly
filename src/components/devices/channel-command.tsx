"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass } from "@/components/ui/studio-ui";
import { sendDemoCommand } from "@/services/local-iot-transport";
import type { Channel, Device } from "@/types/studio";

export function ChannelCommand({ device, channel }: { device: Device; channel: Channel }) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState({ message: "", error: false });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get("value") ?? "");
    const value = channel.type === "number" ? Number(raw) : channel.type === "boolean" ? raw === "true" : raw;
    setBusy(true); setState({ message: "Đang chờ xác nhận…", error: false });
    try {
      const ack = await sendDemoCommand(device.id, channel.id, value);
      setState(ack.status === "ack" ? { message: "Đã nhận ACK.", error: false } : { message: ack.error, error: true });
    } catch (error) { setState({ message: error instanceof Error ? error.message : "Không thể gửi lệnh.", error: true }); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="mt-3 space-y-2">
    <div className="flex flex-wrap gap-2">
      {channel.type === "boolean" ?
        <select className={fieldClass} name="value" aria-label={"Giá trị gửi cho " + channel.name}><option value="true">Bật</option><option value="false">Tắt</option></select> :
        <input className={fieldClass} name="value" aria-label={"Giá trị gửi cho " + channel.name} type={channel.type === "number" ? "number" : "text"}
          step="any" min={channel.type === "number" ? channel.min : undefined} max={channel.type === "number" ? channel.max : undefined}
          maxLength={300} required={channel.type === "number"} defaultValue={String(channel.value)}/>}
      <Button disabled={busy || device.status !== "online"} type="submit">Gửi lệnh</Button>
    </div>
    <Feedback {...state}/>
  </form>;
}
