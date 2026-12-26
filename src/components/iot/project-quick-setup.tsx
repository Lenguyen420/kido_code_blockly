"use client";

import { useState, type FormEvent } from "react";
import { DeviceSelect } from "@/components/devices/device-select";
import { Button } from "@/components/ui/button";
import { fieldClass, labelClass } from "@/components/ui/studio-ui";
import { canBindWidget, widgetLabels } from "@/core/iot/dashboard";
import type { IchiDatastream } from "@/core/iot/ichi-types";
import type { IchiSampleId } from "@/core/iot/sample-projects";
import { ichiBoards, type IchiQuickSetup, type IchiQuickSetupTemplate } from "@/services/ichi-repository";
import type { BoardId, Device, IchiBoardType, Widget } from "@/types/studio";

type GeneralTemplate = Exclude<IchiQuickSetupTemplate, IchiSampleId>;
const templates: Record<GeneralTemplate, string> = {
  led: "LED", "smart-home": "Nhà thông minh", weather: "Trạm thời tiết", irrigation: "Tưới cây", robot: "Robot", custom: "Tùy chỉnh",
};
const sampleStreams: Record<IchiSampleId, string> = {
  "ichi-led-gpio25": "GPIO25 · V0 Boolean Output",
  "ichi-dht20": "DHT20 · Nhiệt độ V0 và độ ẩm V1 · Float Input",
};
const access = { input: "read", output: "write", bidirectional: "read-write" } as const;

export function ProjectQuickSetup({ name, boardId, sample, devices, busy, onSubmit }: {
  name: string; boardId: BoardId; sample?: IchiSampleId; devices: Device[]; busy: boolean; onSubmit: (input: IchiQuickSetup) => void;
}) {
  const [selected, setTemplate] = useState<GeneralTemplate>("led");
  const template = sample ?? selected;
  const [useExisting, setUseExisting] = useState(false);
  const [dataType, setDataType] = useState<IchiDatastream["dataType"]>("boolean");
  const [direction, setDirection] = useState<IchiDatastream["direction"]>("bidirectional");
  const type = dataType === "integer" || dataType === "float" ? "number" : dataType;
  const widgets = (Object.keys(widgetLabels) as Widget["type"][]).filter((widget) => canBindWidget(widget, { type, access: access[direction] }));
  const defaultBoard = Object.hasOwn(ichiBoards, boardId) ? boardId : "esp32-devkit-v1";
  const choices = sample ? devices.filter((device) => device.boardId === defaultBoard) : devices;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const source = useExisting ? { deviceId: String(form.get("device")) } :
      { boardType: (sample ? defaultBoard : String(form.get("board"))) as IchiBoardType };
    const common = { name: String(form.get("name")), source };
    if (template === "custom") {
      const widget = form.get("widget") as Widget["type"];
      if (!widgets.includes(widget)) return;
      onSubmit({ ...common, template, custom: {
        name: String(form.get("channel")), virtualPin: String(form.get("pin")).trim().toUpperCase(), dataType, direction, widget,
      } });
    } else onSubmit({ ...common, template });
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
      {sample ? <p className="text-sm font-medium">{sampleStreams[sample]}</p> : <label className={labelClass}>Mẫu IoT<select className={fieldClass} value={selected} onChange={(event) => setTemplate(event.target.value as GeneralTemplate)}>
        {Object.entries(templates).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>}
      <label className={labelClass}>Tên Dashboard<input className={fieldClass} name="name" defaultValue={name.slice(0, 90)} required maxLength={90} /></label>
      <label className={labelClass}>Thiết bị<select aria-label="Thiết bị" className={fieldClass} value={useExisting ? "existing" : "new"} onChange={(event) => setUseExisting(event.target.value === "existing")}>
        <option value="new">Tạo thiết bị mới</option>
        <option value="existing" disabled={!choices.length}>Dùng thiết bị có sẵn</option>
      </select></label>
      {useExisting ? <label className={labelClass}>Thiết bị có sẵn<DeviceSelect className={fieldClass} name="device" devices={choices} defaultValue="" required /></label> :
        <label className={labelClass}>Bo mạch<select className={fieldClass} name="board" defaultValue={defaultBoard} disabled={!!sample}>
          {Object.entries(ichiBoards).map(([id, board]) => <option value={id} key={id}>{board.label}</option>)}
        </select></label>}
      {useExisting && <p className="text-sm text-muted-foreground sm:col-span-2">{sample ?
        "Mẫu giữ nguyên Virtual Pin trong chương trình Blockly. Chọn thiết bị khác nếu các kênh trên pin này không tương thích." :
        "Kênh có sẵn được giữ nguyên. Mẫu dựng sẵn dùng pin trống nếu pin dự kiến đã có kênh khác."}</p>}
      {template === "custom" && <>
        <label className={labelClass}>Tên kênh<input className={fieldClass} name="channel" required maxLength={90} /></label>
        <label className={labelClass}>Virtual Pin<input className={fieldClass} name="pin" defaultValue="V0" required maxLength={4} /></label>
        <label className={labelClass}>Kiểu dữ liệu<select className={fieldClass} value={dataType} onChange={(event) => setDataType(event.target.value as typeof dataType)}>
          <option value="boolean">Đúng / sai</option><option value="integer">Số nguyên</option><option value="float">Số thực</option><option value="string">Văn bản</option>
        </select></label>
        <label className={labelClass}>Chiều dữ liệu<select className={fieldClass} value={direction} onChange={(event) => setDirection(event.target.value as typeof direction)}>
          <option value="input">Input</option><option value="output">Output</option><option value="bidirectional">Bidirectional</option>
        </select></label>
        <label className={labelClass}>Loại tiện ích<select className={fieldClass} name="widget" key={`${type}:${direction}`} required>
          {widgets.map((widget) => <option value={widget} key={widget}>{widgetLabels[widget]}</option>)}
        </select></label>
        {!widgets.length && <p className="text-sm text-muted-foreground">Chọn kiểu hoặc chiều dữ liệu có tiện ích tương thích.</p>}
      </>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy || (template === "custom" && !widgets.length)}>{busy ? "Đang thiết lập…" : "Tạo và mở Dashboard"}</Button></div>
    </fieldset>
  </form>;
}
