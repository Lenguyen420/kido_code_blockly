"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, labelClass, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { changeDashboard, cloneDashboard, dashboardRepository } from "@/services/dashboard-repository";
import { deviceRepository } from "@/services/device-repository";
import type { Dashboard } from "@/types/studio";

const load = async () => {
  const [boards, devices] = await Promise.all([dashboardRepository.list(), deviceRepository.list()]);
  return { boards, devices };
};
export function DashboardList() {
  const query = useIoTQuery(load);
  const [edit, setEdit] = useState<Dashboard | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function act(fn: () => Promise<unknown>) {
    setError(""); setBusy(true);
    try { await fn(); } catch { setError("Không thể cập nhật bảng điều khiển. Hãy kiểm tra thông tin."); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name"));
    const deviceId = String(fields.get("device"));
    if (!edit || !deviceId) return;
    if (edit !== "new" && deviceId !== edit.deviceId && !window.confirm("Đổi thiết bị chính? Các tiện ích hiện có vẫn giữ kênh đã gán.")) return;
    void act(async () => {
      if (edit === "new") {
        const id = crypto.randomUUID();
        await dashboardRepository.save({ id, name, deviceId, layouts: {}, widgets: [] });
        router.push("/iot/" + id);
      } else {
        await changeDashboard(edit.id, (item) => ({ ...item, name, deviceId }));
        setEdit(null);
      }
    });
  }
  return <div className="space-y-5">
    <PageTitle title="Bảng điều khiển IoT" description="Theo dõi dữ liệu mô phỏng và gửi lệnh đến thiết bị mẫu.">
      <Button onClick={() => setEdit("new")} disabled={!query.value?.devices.length}>Tạo bảng điều khiển</Button>
    </PageTitle>
    <Feedback message={query.error ?? error} error />
    {!query.value && !query.error && <LoadingState />}
    {edit && <form onSubmit={submit} className={panelClass + " grid max-w-lg gap-3"} key={edit === "new" ? edit : edit.id}>
      <label className={labelClass}>Tên bảng điều khiển<input className={fieldClass} name="name" required maxLength={100} defaultValue={edit === "new" ? "" : edit.name}/></label>
      <label className={labelClass}>Thiết bị chính<select className={fieldClass} name="device" required defaultValue={edit === "new" ? "" : edit.deviceId}>
        <option value="" disabled>Chọn thiết bị</option>
        {query.value?.devices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}
      </select></label>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>Lưu bảng</Button><Button type="button" variant="outline" onClick={() => setEdit(null)}>Hủy</Button></div>
    </form>}
    {query.value?.devices.length === 0 && <p className={panelClass}>Hãy <Link href="/devices" className="font-semibold text-primary">thêm thiết bị</Link> để bắt đầu.</p>}
    {query.value?.boards.length === 0 && <p className={panelClass}>Chưa có bảng điều khiển.</p>}
    <ul className="grid gap-3 md:grid-cols-2">{query.value?.boards.map((board) => <li className={panelClass + " space-y-3"} key={board.id}>
      <Link href={"/iot/" + board.id} className="text-lg font-bold text-primary hover:underline">{board.name}</Link>
      <p className="text-sm text-muted-foreground">{query.value?.devices.find((item) => item.id === board.deviceId)?.name ?? "Thiết bị đã bị xóa"} · {board.widgets.length} tiện ích</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setEdit(board)}>Sửa bảng</Button>
        <Button variant="outline" disabled={busy} onClick={() => void act(() => dashboardRepository.save(cloneDashboard(board)))}>Nhân bản</Button>
        <Button variant="ghost" disabled={busy} onClick={() => {
          if (window.confirm("Xóa bảng “" + board.name + "”?")) void act(() => dashboardRepository.remove(board.id));
        }}>Xóa bảng</Button>
      </div>
    </li>)}</ul>
  </div>;
}
