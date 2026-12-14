"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { changeDevice, deviceRepository, readDeviceHistory, setDeviceStatus } from "@/services/device-repository";
import { reportDemoStatus, takeDemoSnapshot } from "@/services/local-iot-transport";
import { boardProfiles } from "@/core/boards/profiles";
import type { Channel, ChannelValue } from "@/types/studio";
import { ChannelForm } from "./channel-form";
import { ChannelCommand } from "./channel-command";
import { statusLabel } from "./device-list";

const accessLabels = { read: "Chỉ đọc", write: "Chỉ ghi", "read-write": "Đọc và ghi" };
const ackLabels = { ack: "Đã xác nhận", failed: "Thất bại", expired: "Hết hạn" };
export const displayValue = (value: ChannelValue) => typeof value === "boolean" ? value ? "Bật" : "Tắt" : String(value);

export function DeviceDetail({ id }: { id: string }) {
  const load = useCallback(async () => {
    const device = await deviceRepository.get(id);
    return device ? { device, ...(await readDeviceHistory(id)) } : null;
  }, [id]);
  const query = useIoTQuery(load);
  const [editing, setEditing] = useState<Channel | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (query.error) return <Feedback message={query.error} error/>;
  if (query.value === undefined) return <LoadingState />;
  if (!query.value) return <PageTitle title="Thiết bị" description="Thiết bị này không tồn tại."><Button asChild><Link href="/devices">Về danh sách</Link></Button></PageTitle>;
  const { device, commands, telemetry } = query.value;
  const online = device.status === "online";
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); } catch (error) { setError(error instanceof Error ? error.message : "Không thể cập nhật thiết bị."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <PageTitle title={device.name} description={boardProfiles[device.boardId].label + " · " + statusLabel[device.status] + " · Dữ liệu mô phỏng"}>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
          const status = online ? "offline" : "online";
          await setDeviceStatus(id, status);
          reportDemoStatus(id, status);
        })}>{online ? "Chuyển ngoại tuyến" : "Chuyển trực tuyến"}</Button>
        <Button disabled={busy || !online} onClick={() => void act(() => takeDemoSnapshot(id))}>Lấy mẫu dữ liệu</Button>
      </div>
    </PageTitle>
    <p className="text-sm text-muted-foreground">Phiên bản {device.firmwareVersion || "—"} · Lần cập nhật {device.lastSeen ? new Date(device.lastSeen).toLocaleString("vi-VN") : "chưa có"}</p>
    <Feedback message={error} error/>
    <section className="space-y-3" aria-labelledby="channels-title">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="channels-title" className="text-xl font-bold">Kênh dữ liệu</h2><Button variant="outline" onClick={() => setEditing("new")}>Thêm kênh</Button></div>
      {editing && <div className={panelClass}><ChannelForm key={editing === "new" ? editing : editing.id} channel={editing === "new" ? undefined : editing}
        cancel={() => setEditing(null)} save={async (channel) => {
          await changeDevice(id, (old) => ({
            ...old, channels: editing === "new" ? [...old.channels, channel] : old.channels.map((item) => item.id === channel.id ? channel : item),
          }));
          setEditing(null);
        }}/></div>}
      {!device.channels.length && <p className={panelClass}>Thiết bị chưa có kênh nào.</p>}
      <ul className="grid gap-3 md:grid-cols-2">{device.channels.map((channel) => <li className={panelClass} key={channel.id}>
        <h3 className="font-semibold">{channel.name}</h3>
        <p className="text-sm text-muted-foreground">{accessLabels[channel.access]} · {channel.access === "write" ? "Không hiển thị giá trị báo cáo" : displayValue(channel.value) + (channel.type === "number" && channel.unit ? " " + channel.unit : "")}</p>
        {channel.access !== "read" && <ChannelCommand device={device} channel={channel}/>}
        <div className="mt-3 flex gap-2"><Button variant="outline" onClick={() => setEditing(channel)}>Sửa kênh</Button>
          <Button variant="ghost" onClick={() => {
            if (window.confirm("Xóa kênh “" + channel.name + "”?")) void act(() => changeDevice(id, (old) => ({ ...old, channels: old.channels.filter((item) => item.id !== channel.id) })));
          }}>Xóa kênh</Button></div>
      </li>)}</ul>
    </section>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={panelClass + " min-w-0 space-y-3"}><h2 className="text-lg font-bold">Lịch sử lệnh</h2>
        {!commands.length && <p className="text-sm text-muted-foreground">Chưa gửi lệnh.</p>}
        <ul className="max-h-64 space-y-2 overflow-auto">{commands.map((command) => <li className="break-words rounded-lg bg-muted p-2 text-sm" key={command.commandId}>
          {device.channels.find((item) => item.id === command.channelId)?.name ?? command.channelId} · {displayValue(command.value)} · {command.ack ? ackLabels[command.ack.status] : "Đang chờ"}
          {command.ack && command.ack.status !== "ack" ? " · " + command.ack.error : ""}
        </li>)}</ul>
      </section>
      <section className={panelClass + " min-w-0 space-y-3"}><h2 className="text-lg font-bold">Dữ liệu nhận</h2>
        {!telemetry.length && <p className="text-sm text-muted-foreground">Chưa có mẫu dữ liệu.</p>}
        <ul className="max-h-64 space-y-2 overflow-auto">{telemetry.slice().sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 35).map((item) =>
          <li className="break-words rounded-lg bg-muted p-2 text-sm" key={item.id}>{device.channels.find((channel) => channel.id === item.channelId)?.name ?? item.channelId} · {displayValue(item.value)} · {new Date(item.timestamp).toLocaleTimeString("vi-VN")}</li>)}</ul>
      </section>
    </div>
  </div>;
}
