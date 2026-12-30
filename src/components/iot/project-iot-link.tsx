"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { DeviceSelect } from "@/components/devices/device-select";
import { LoadingState } from "@/components/layout/loading-state";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, fieldClass, labelClass, panelClass } from "@/components/ui/studio-ui";
import { iotDashboardHref, iotDashboardsPath, iotDevicesPath } from "@/core/iot/routes";
import { ichiSampleId, type IchiSampleId } from "@/core/iot/sample-projects";
import { useLocalQuery } from "@/hooks/use-local-query";
import { changeIchiDashboard, ichiBoards, ichiDashboards, ichiDatastreams, ichiDevices, ichiProjectLinks, type IchiProjectLink } from "@/services/ichi-repository";
import { updateWorkspaceWidgets, workspaceSetup } from "@/core/iot/workspace-setup";
import { sensorUnit } from "@/core/iot/virtual-pins";
import { widgetLabels } from "@/core/iot/dashboard";
import { publishIoTChange } from "@/stores/iot-state";
import { projectRepository } from "@/services/project-repository";
import type { BoardId, IchiBoardType } from "@/types/studio";
import { useRealIoT } from "./guest-iot";
import { ProjectQuickSetup } from "./project-quick-setup";
import { VirtualPinSelect } from "./virtual-pin-select";

export function ProjectIoTLink({ projectId, edit }: { projectId: string; edit: boolean }) {
  const real = useRealIoT();
  if (!real) return <section className={panelClass + " space-y-3"}>
    <PageTitle title="Liên kết dự án Ichi IoT" description="Liên kết dự án sử dụng thiết bị và Dashboard trong chế độ IoT thật." />
    <Button variant="outline" asChild><Link href={iotDashboardsPath}>Xem Dashboard</Link></Button>
  </section>;
  return <GuestProjectLink key={projectId} projectId={projectId} edit={edit} />;
}

async function loadProposal(projectId: string) {
  const project = await projectRepository.get(projectId);
  if (!project) return null;
  const link = await ichiProjectLinks.get(projectId);
  const devices = await ichiDevices.list(link ? undefined : { projectId });
  const device = link ? devices.find(item => item.id === link.deviceId) : devices[0];
  const [streams, dashboards] = device ? await Promise.all([ichiDatastreams.list(device.id), ichiDashboards.list()]) : [[], []];
  const matches = dashboards.filter(item => link ? item.id === link.dashboardId : item.deviceId === device?.id);
  const dashboard = matches[0];
  if (link && (!dashboard || !device)) throw new Error("Thiết bị hoặc Dashboard đã thay đổi. Hãy kiểm tra liên kết.");
  const plan = workspaceSetup(project.workspace, streams, dashboard, device?.id);
  if (!link && (devices.length > 1 || matches.length > 1)) plan.errors.push("Có nhiều thiết bị hoặc Dashboard phù hợp. Hãy chọn liên kết thủ công.");
  const name = project.name.slice(0, 90);
  const boardType = device?.ichiBoardType ?? (Object.hasOwn(ichiBoards, project.boardId) ? project.boardId : "esp32-devkit-v1") as IchiBoardType;
  return { name, boardType, boardId: project.boardId, sample: ichiSampleId(project.workspace), link, plan,
    deviceId: device?.id, dashboardId: dashboard?.id, deviceName: device?.name ?? name, dashboardName: dashboard?.name ?? name };
}

function GuestProjectLink({ projectId, edit }: { projectId: string; edit: boolean }) {
  const router = useRouter();
  const load = useCallback(() => loadProposal(projectId), [projectId]);
  const query = useLocalQuery(load);
  const link = query.value?.link;
  const [names, setNames] = useState<Record<string, string>>({});
  const [manual, setManual] = useState(false);
  const [selectedBoard, setSelectedBoard] = useState<IchiBoardType>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const proposal = query.value;
  const showPlan = !manual && !!(proposal?.plan.changes.length || proposal?.plan.errors.length || (!link && proposal?.plan.channels.length));
  useEffect(() => {
    if (link && !edit && !showPlan) router.replace(iotDashboardHref(link.dashboardId));
  }, [edit, link, router, showPlan]);

  if (query.error) return <Feedback message={query.error} error />;
  if (query.value === undefined || (link && !edit && !showPlan)) return <LoadingState message="Đang mở liên kết IoT…" />;
  if (!query.value) return <Feedback message="Không tìm thấy dự án Blockly." error />;
  const { plan, name, boardType, deviceId, dashboardId, deviceName, dashboardName } = query.value;
  const compatibleBoards = (Object.keys(ichiBoards) as IchiBoardType[]).filter(id => ichiBoards[id].boardId === query.value?.boardId);
  const selected = selectedBoard && compatibleBoards.includes(selectedBoard) ? selectedBoard : boardType;
  const unsupported = !deviceId && !compatibleBoards.length;
  const channels = plan.channels.map(row => {
    const { channel, create, rename } = row;
    const name = (create || rename) ? names[channel.virtualPin]?.trim() ?? channel.name : channel.name;
    const numeric = channel.dataType === "float" || channel.dataType === "integer";
    const unit = channel.unit || (numeric ? sensorUnit(name) : undefined);
    return { ...row, addUnit: row.addUnit || (!create && !channel.unit && !!unit), channel: { ...channel, name, unit } };
  });
  const invalidName = channels.some(({ channel }) => !channel.name || /^v\d+$/i.test(channel.name));
  async function confirmSetup() {
    if (pending.current || invalidName || plan.errors.length || unsupported) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (JSON.stringify(await load()) !== JSON.stringify(proposal)) {
        query.reload();
        throw new Error("Chương trình hoặc liên kết đã thay đổi. Vui lòng kiểm tra lại đề xuất.");
      }
      if (deviceId) {
        for (const { channel, create, rename, widen, addUnit } of channels) {
          if (create && dashboardId) await ichiDatastreams.create(deviceId, channel);
          if (rename || addUnit || widen) await ichiDatastreams.updateMetadata(deviceId, channel.virtualPin, {
            name: rename ? channel.name : undefined,
            unit: addUnit ? channel.unit : undefined,
            direction: widen ? "bidirectional" : undefined,
          });
        }
      }
      if (!deviceId || !dashboardId) {
        const created = await ichiProjectLinks.quickSetup(projectId, {
          template: "workspace", name, source: deviceId ? { deviceId } : { boardType: selected },
          channels: channels.map(({ channel }) => channel),
        });
        publishIoTChange();
        router.replace(iotDashboardHref(created.dashboardId));
        return;
      }
      if (channels.some(row => row.addWidget || row.retitle)) {
        await changeIchiDashboard(dashboardId, current => updateWorkspaceWidgets(current, deviceId, channels));
      }
      else publishIoTChange();
      if (!link) await ichiProjectLinks.save(projectId, { deviceId, dashboardId, virtualPin: plan.channels[0].channel.virtualPin });
      router.replace(iotDashboardHref(dashboardId));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể đồng bộ Dashboard.");
      query.reload();
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  if (showPlan) return <section className={panelClass + " space-y-4"}>
    <PageTitle title={link ? "Đồng bộ Dashboard với Blockly" : "Đề xuất thiết lập Ichi IoT"} description={name} />
    <div className="grid gap-3 sm:grid-cols-2">
      {deviceId ? <p>Thiết bị đã có <strong className="block break-words">{deviceName} · {ichiBoards[boardType].label}</strong></p> :
        <label className={labelClass}>Bo mạch sử dụng
          <select className={fieldClass} value={selected} disabled={busy || unsupported}
            onChange={event => setSelectedBoard(event.target.value as IchiBoardType)}>
            {compatibleBoards.map(id => <option key={id} value={id}>{ichiBoards[id].label}</option>)}
          </select>
        </label>}
      <p>{dashboardId ? "Dashboard đã có" : "Dashboard mới"} <strong className="block break-words">{dashboardName}</strong></p>
    </div>
    <ul className="space-y-2">
      {channels.map(({ channel, create, rename, widen, addWidget, retitle, addUnit }, index) => <li key={channel.virtualPin} className="space-y-2 rounded-xl border p-4">
        <div className="grid grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)] gap-3 sm:grid-cols-2">
          <label className={labelClass}>Virtual Pin
            <input className={fieldClass} readOnly value={channel.virtualPin} />
          </label>
          <label className={labelClass}>Tên kênh
            <input className={fieldClass} readOnly={!create && !rename} disabled={busy} maxLength={90}
              value={create || rename ? names[channel.virtualPin] ?? plan.channels[index].channel.name : channel.name}
              onChange={event => setNames({ ...names, [channel.virtualPin]: event.target.value })} />
          </label>
        </div>
        <p className="text-sm">{channel.dataType} · {channel.direction === "input" ? "Chỉ đọc" : channel.direction === "output" ? "Chỉ ghi" : "Hai chiều"}
          {" · "}{create ? "Tạo kênh" : rename ? "Đổi tên kênh" : "Giữ kênh"}{widen && " · Mở rộng hai chiều"}
          {channel.unit && <> · {addUnit ? "Bổ sung đơn vị" : "Đơn vị"} {channel.unit}</>}
          {retitle && " · Đổi tiêu đề tiện ích"}{addWidget && " · Thêm " + widgetLabels[channel.widget]}</p>
      </li>)}
    </ul>
    <Feedback error message={[...plan.errors, invalidName ? "Hãy nhập tên mô tả cho từng kênh, ví dụ Nhiệt độ hoặc Đèn LED." : "", unsupported ? "Dự án chưa hỗ trợ thiết lập Ichi IoT tự động cho bo mạch này." : "", error].join(" ")} />
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy || invalidName || unsupported || !!plan.errors.length} onClick={() => void confirmSetup()}>
        {busy ? "Đang xử lý…" : link ? "Xác nhận đồng bộ" : deviceId ? "Xác nhận liên kết" : "Xác nhận tạo thiết bị và Dashboard"}
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => setManual(true)}>
        {link && !edit ? "Mở Dashboard hiện tại" : "Thiết lập thủ công"}
      </Button>
    </div>
  </section>;
  return <section className={panelClass + " space-y-4"}>
    <PageTitle title="Liên kết dự án Ichi IoT" description={query.value.name} />
    <LinkForm projectId={projectId} name={query.value.name} boardId={query.value.boardId} sample={query.value.sample} initial={link ?? null}
      onSave={(saved, quick) => { if (quick || !edit) router.replace(iotDashboardHref(saved.dashboardId)); }} />
  </section>;
}

function LinkForm({ projectId, name, boardId, sample, initial, onSave }: {
  projectId: string; name: string; boardId: BoardId; sample?: IchiSampleId;
  initial: IchiProjectLink | null; onSave: (link: IchiProjectLink, quick?: boolean) => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [quick, setQuick] = useState(!initial);
  const [deviceId, setDeviceId] = useState(initial?.deviceId ?? "");
  const [virtualPin, setVirtualPin] = useState(initial?.virtualPin ?? "");
  const [dashboardId, setDashboardId] = useState(initial?.dashboardId ?? "");
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ message: "", error: false });
  const loadChoices = useCallback(async () => {
    const [devices, dashboards] = await Promise.all([ichiDevices.list(), ichiDashboards.list()]);
    return { devices, dashboards };
  }, []);
  const choices = useLocalQuery(loadChoices);
  const loadPins = useCallback(async () => ({ deviceId, channels: deviceId ?
    (await ichiDatastreams.list(deviceId)).map(({ virtualPin, name }) => ({ id: virtualPin, name })) : [] }), [deviceId]);
  const pinQuery = useLocalQuery(loadPins);
  const channels = pinQuery.value?.deviceId === deviceId ? pinQuery.value.channels : [];
  const canSave = choices.value?.devices.some(({ id }) => id === deviceId) &&
    choices.value.dashboards.some(({ id }) => id === dashboardId) && channels.some(({ id }) => id === virtualPin);

  async function act(operation: () => Promise<void>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage({ message: "", error: false });
    try { await operation(); }
    catch (failure) { setMessage({ message: failure instanceof Error ? failure.message : "Không thể cập nhật liên kết.", error: true }); }
    finally { submitting.current = false; setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    void act(async () => {
      const link = await ichiProjectLinks.save(projectId, { deviceId, virtualPin, dashboardId });
      setSaved(link);
      setMessage({ message: "Đã lưu liên kết.", error: false });
      onSave(link);
    });
  }

  if (choices.error) return <Feedback message={choices.error} error />;
  if (!choices.value) return <LoadingState message="Đang tải thiết bị và Dashboard…" />;
  const { devices, dashboards } = choices.value;
  if (!saved && quick) return <>
    <h2 className="text-lg font-bold">Thiết lập nhanh</h2>
    <ProjectQuickSetup devices={devices} name={name} boardId={boardId} sample={sample} busy={busy} onSubmit={(input) => void act(async () => {
      const link = await ichiProjectLinks.quickSetup(projectId, input);
      onSave(link, true);
    })} />
    <Feedback {...message} />
    <Button type="button" variant="outline" disabled={busy} onClick={() => {
      setQuick(false); setMessage({ message: "", error: false });
    }}>Liên kết Dashboard có sẵn</Button>
  </>;
  return <form className="grid gap-3 sm:grid-cols-3" onSubmit={submit}>
    <label className={labelClass}>Thiết bị<DeviceSelect devices={devices} className={fieldClass} required disabled={busy}
      value={deviceId} onChange={(event) => { setDeviceId(event.target.value); setVirtualPin(""); }} /></label>
    <label className={labelClass}>Virtual Pin<VirtualPinSelect channels={channels} real className={fieldClass} required
      disabled={busy || !channels.length} value={virtualPin} onChange={(event) => setVirtualPin(event.target.value)} /></label>
    <label className={labelClass}>Dashboard<select aria-label="Dashboard" className={fieldClass} required disabled={busy} value={dashboardId}
      onChange={(event) => setDashboardId(event.target.value)}>
      <option value="" disabled>Chọn Dashboard</option>
      {dashboards.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    <div className="space-y-2 sm:col-span-3">
      <Feedback message={pinQuery.error} error />
      <Feedback {...message} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !canSave}>Lưu liên kết</Button>
        {saved && <>
          <Button asChild variant="outline"><Link href={iotDashboardHref(saved.dashboardId)}>Mở Dashboard</Link></Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void act(async () => {
            await ichiProjectLinks.remove(projectId);
            setSaved(null); setDeviceId(""); setVirtualPin(""); setDashboardId("");
            setMessage({ message: "Đã hủy liên kết.", error: false });
          })}>Hủy liên kết</Button>
        </>}
        {!saved && <Button type="button" variant="outline" disabled={busy} onClick={() => {
          setQuick(true); setMessage({ message: "", error: false });
        }}>Thiết lập nhanh</Button>}
        {!devices.length && <Button asChild variant="outline"><Link href={iotDevicesPath}>Xem thiết bị</Link></Button>}
        {!dashboards.length && <Button asChild variant="outline"><Link href={iotDashboardsPath}>Xem Dashboard</Link></Button>}
      </div>
    </div>
  </form>;
}
