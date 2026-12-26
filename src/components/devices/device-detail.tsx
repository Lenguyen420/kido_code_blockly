"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIchiDevices } from "@/hooks/use-ichi-realtime";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { iotDeviceHref, iotDevicesPath, iotDeviceSections, type IoTDeviceSection } from "@/core/iot/routes";
import { changeDevice, deviceRepository, readDeviceHistory, setDeviceStatus } from "@/services/device-repository";
import { useRealIoT } from "@/components/iot/guest-iot";
import { DeviceToken } from "@/components/iot/device-token";
import { ichiBoards, ichiDevices, mergeIchiDevice, mergeIchiHistory, readIchiHistory } from "@/services/ichi-repository";
import { reportDemoStatus, takeDemoSnapshot } from "@/services/local-iot-transport";
import { boardProfiles } from "@/core/boards/profiles";
import type { Channel, ChannelValue } from "@/types/studio";
import { ChannelForm } from "./channel-form";
import { ChannelCommand } from "./channel-command";
import { DeviceTelemetryHistory } from "./device-telemetry-history";
import { statusLabel } from "./device-list";

const accessLabels = { read: "Chỉ đọc", write: "Chỉ ghi", "read-write": "Đọc và ghi" };
const ackLabels = { ack: "Đã xác nhận", failed: "Thất bại", expired: "Hết hạn" };
export const displayValue = (value: ChannelValue) => typeof value === "boolean" ? value ? "Bật" : "Tắt" : String(value);

export function DeviceDetail({ id, section }: { id: string; section?: IoTDeviceSection }) {
  const real = useRealIoT();
  const showOverview = !section || section === "overview";
  const showDatastreams = !section || section === "datastreams";
  const showHistory = !section || section === "history";
  const showCommands = !section || section === "commands";
  const showPagedTelemetry = real && section === "history";
  const loadTelemetry = showHistory && !showPagedTelemetry;
  const loadHistory = loadTelemetry || showCommands;
  const load = useCallback(async () => {
    const device = await (real ? ichiDevices : deviceRepository).get(id);
    if (!device) return null;
    const history = !loadHistory ? { telemetry: [], commands: [] } :
      real ? await readIchiHistory(id, { telemetry: loadTelemetry, commands: showCommands }) : await readDeviceHistory(id);
    return { device, ...history };
  }, [id, loadHistory, loadTelemetry, real, showCommands]);
  const query = useIoTQuery(load, real);
  const live = useIchiDevices(real, query.value?.device.id === id ? [id] : []).get(id);
  const [editing, setEditing] = useState<Channel | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (query.error) return <Feedback message={query.error} error/>;
  if (query.value === undefined || (query.value && query.value.device.id !== id)) return <LoadingState />;
  const device = query.value && mergeIchiDevice(query.value.device, live);
  if (!device) return <PageTitle title="Thiết bị" description="Thiết bị này không tồn tại."><Button asChild><Link href={section ? iotDevicesPath : "/devices"}>Về danh sách</Link></Button></PageTitle>;
  const { commands, telemetry } = mergeIchiHistory(query.value!, live);
  const online = device.status === "online";
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); } catch (error) { setError(error instanceof Error ? error.message : "Không thể cập nhật thiết bị."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <PageTitle title={device.name} description={(device.ichiBoardType ? ichiBoards[device.ichiBoardType].label : boardProfiles[device.boardId].label) + " · " + statusLabel[device.status]}>
      {showOverview && !real && <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void act(async () => {
          const status = online ? "offline" : "online";
          await setDeviceStatus(id, status);
          reportDemoStatus(id, status);
        })}>{online ? "Chuyển ngoại tuyến" : "Chuyển trực tuyến"}</Button>
        <Button disabled={busy || !online} onClick={() => void act(() => takeDemoSnapshot(id))}>Lấy mẫu dữ liệu</Button>
      </div>}
    </PageTitle>
    {section && <nav aria-label="Điều hướng chi tiết thiết bị" className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-2">
      {iotDeviceSections.map((item) => <Link key={item.id} href={iotDeviceHref(id, item.suffix)} className="stem-shortcut"
        aria-current={section === item.id ? "page" : undefined}>{item.label}</Link>)}
    </nav>}
    {showOverview && <p className="text-sm text-muted-foreground">Phiên bản {device.firmwareVersion || "—"} · Lần cập nhật {device.lastSeen ? new Date(device.lastSeen).toLocaleString("vi-VN") : "chưa có"}</p>}
    {showOverview && real && <DeviceToken key={id} id={id} />}
    <Feedback message={error} error/>
    {showDatastreams && <section className="space-y-3" aria-labelledby="channels-title">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="channels-title" className="text-xl font-bold">{real ? "Datastream" : section ? "Datastream demo" : "Kênh dữ liệu"}</h2><Button variant="outline" onClick={() => setEditing("new")}>Thêm kênh</Button></div>
      {section && !real && <p className="text-sm text-muted-foreground">Quản lý kênh mô phỏng. Virtual Pin được cấu hình trên Ichi IoT Backend khi có kết nối.</p>}
      {editing && <div className={panelClass}><ChannelForm real={real} channels={device.channels} key={editing === "new" ? editing : editing.id} channel={editing === "new" ? undefined : editing}
        cancel={() => setEditing(null)} save={async (channel) => {
          if (real) await ichiDevices.saveChannel(id, channel, editing !== "new");
          else await changeDevice(id, (old) => ({
            ...old, channels: editing === "new" ? [...old.channels, channel] : old.channels.map((item) => item.id === channel.id ? channel : item),
          }));
          setEditing(null);
        }}/></div>}
      {!device.channels.length && <p className={panelClass}>Thiết bị chưa có kênh nào.</p>}
      <ul className="grid gap-3 md:grid-cols-2">{device.channels.map((channel) => <li className={panelClass} key={channel.id}>
        <h3 className="break-words font-semibold">{channel.name}</h3>
        {section && /^V\d+$/.test(channel.id) && <p className="text-sm text-muted-foreground">{channel.id}{!real && " · Pin mẫu"}</p>}
        <p className="text-sm text-muted-foreground">{accessLabels[channel.access]}{!(real && channel.type === "boolean" && channel.access !== "read") && " · " + (!real && channel.access === "write" ? "Không hiển thị giá trị báo cáo" : real && !channel.reported ? "Chưa có dữ liệu" : displayValue(channel.value) + (channel.type === "number" && channel.unit ? " " + channel.unit : ""))}</p>
        {channel.access !== "read" && <ChannelCommand device={device} channel={channel}/>}
        <div className="mt-3 flex gap-2"><Button variant="outline" onClick={() => setEditing(channel)}>Sửa kênh</Button>
          <Button variant="ghost" onClick={() => {
            if (window.confirm("Xóa kênh “" + channel.name + "”?" + (real ? " Tiện ích đang gắn với kênh này sẽ ngừng hoạt động." : ""))) void act(() => real ? ichiDevices.removeChannel(id, channel.id) : changeDevice(id, (old) => ({ ...old, channels: old.channels.filter((item) => item.id !== channel.id) })));
          }}>Xóa kênh</Button></div>
      </li>)}</ul>
    </section>}
    {(showCommands || showHistory) && <div className={section ? undefined : "grid gap-4 lg:grid-cols-2"}>
      {showCommands && <section className={panelClass + " min-w-0 space-y-3"}><h2 className="text-lg font-bold">{section && !real ? "Nhật ký lệnh mô phỏng" : "Lịch sử lệnh"}</h2>
        {!commands.length && <p className="text-sm text-muted-foreground">Chưa gửi lệnh.</p>}
        <ul className="max-h-64 space-y-2 overflow-auto">{commands.map((command) => <li className="break-words rounded-lg bg-muted p-2 text-sm" key={command.commandId}>
          {device.channels.find((item) => item.id === command.channelId)?.name ?? command.channelId} · {displayValue(command.value)} · {command.ack ? ackLabels[command.ack.status] : command.deliveryStatus === "sent" ? "Đã gửi" : "Đang chờ"}
          {command.ack && command.ack.status !== "ack" ? " · " + command.ack.error : ""}
          {section && <> · <time dateTime={command.issuedAt}>{new Date(command.issuedAt).toLocaleString("vi-VN")}</time></>}
        </li>)}</ul>
      </section>}
      {showPagedTelemetry && <DeviceTelemetryHistory device={device} live={live} />}
      {loadTelemetry && <section className={panelClass + " min-w-0 space-y-3"}><h2 className="text-lg font-bold">{section && !real ? "Lịch sử dữ liệu mô phỏng" : "Dữ liệu nhận"}</h2>
        {!telemetry.length && <p className="text-sm text-muted-foreground">Chưa có mẫu dữ liệu.</p>}
        <ul className="max-h-64 space-y-2 overflow-auto">{telemetry.slice().sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 35).map((item) =>
          <li className="break-words rounded-lg bg-muted p-2 text-sm" key={item.id}>
            {device.channels.find((channel) => channel.id === item.channelId)?.name ?? item.channelId} · {displayValue(item.value)} ·{" "}
            <time dateTime={item.timestamp}>
              {section ? new Date(item.timestamp).toLocaleString("vi-VN") : new Date(item.timestamp).toLocaleTimeString("vi-VN")}
            </time>
          </li>)}</ul>
      </section>}
    </div>}
  </div>;
}
