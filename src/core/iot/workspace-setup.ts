import { ichiDataTypes, ichiIoTBlocks, type IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { activeWorkspaceBlocks, branch, field } from "@/core/blockly/translate";
import type { Dashboard, JsonObject, Widget } from "@/types/studio";
import { ichiSampleId } from "./sample-projects";
import { isVirtualPin } from "./virtual-pins";

export type WorkspaceChannel = IchiBlockStream & { widget: Widget["type"]; unit?: string };

function widgetFor({ dataType, direction }: IchiBlockStream): Widget["type"] {
  if (dataType === "string") return direction === "input" ? "terminal" : "text-input";
  if (dataType === "boolean") return direction === "input" ? "led" : "switch";
  return direction === "input" ? "line-chart" : "slider";
}

function channelHint(block: JsonObject): { name: string; unit?: string } | undefined {
  const value = branch(block, "VALUE");
  if (!value) return;
  if (block.type === ichiIoTBlocks.send) {
    if (value.type === "kido_homebit_dht_read") {
      const data = field(value, "DATA");
      if (data === "temperature") return { name: "Nhiệt độ", unit: "°C" };
      if (data === "humidity") return { name: "Độ ẩm", unit: "%" };
    }
    if (value.type === "kido_sensor") return { name: "Ánh sáng", unit: "%" };
    if (value.type === "kido_adc_read") return { name: `ADC GPIO${field(value, "PIN")}` };
  }
  if (value.type === ichiIoTBlocks.read) {
    if (block.type === "kido_led") return { name: "Đèn LED" };
    if (block.type === "kido_gpio_write") return { name: `Đầu ra GPIO${field(block, "PIN")}` };
  }
}

function defaultName({ direction, dataType }: IchiBlockStream) {
  if (direction === "input") return dataType === "boolean" ? "Trạng thái" : dataType === "string" ? "Tin nhắn" : "Giá trị đo";
  return dataType === "boolean" ? "Công tắc" : dataType === "string" ? "Văn bản điều khiển" : "Giá trị điều khiển";
}

export function workspaceSetup(workspace: JsonObject, streams: readonly IchiBlockStream[] = [], dashboard?: Dashboard, deviceId?: string) {
  const sample = ichiSampleId(workspace);
  const errors = new Set<string>();
  const pins = new Map<string, IchiBlockStream>();
  const hints = new Map<string, ReturnType<typeof channelHint>>();
  for (const block of activeWorkspaceBlocks(workspace)) {
    const { type, fields } = block;
    const hint = channelHint(block);
    if (hint) {
      const pin = field(type === ichiIoTBlocks.send ? block : branch(block, "VALUE")!, "PIN");
      if (typeof pin === "string") {
        if (!hints.has(pin)) hints.set(pin, hint);
        else if (hints.get(pin)?.name !== hint.name) hints.set(pin, undefined);
      }
    }
    if (type !== ichiIoTBlocks.send && type !== ichiIoTBlocks.receive && type !== ichiIoTBlocks.read) continue;
    const { PIN: pin, DATA_TYPE: dataType } = (fields as JsonObject | undefined) ?? {};
    if (typeof pin !== "string" || !isVirtualPin(pin)) {
      errors.add("Hãy chọn Virtual Pin cho các khối ICHI IOT.");
      continue;
    }
    if (!ichiDataTypes.some(value => value === dataType)) {
      errors.add(`${pin} thiếu kiểu dữ liệu.`);
      continue;
    }
    const previous = pins.get(pin);
    if (previous && previous.dataType !== dataType) errors.add(`${pin} có nhiều kiểu dữ liệu trong chương trình.`);
    const use = type === ichiIoTBlocks.send ? "input" : "output";
    const direction = previous && previous.direction !== use ? "bidirectional" : use;
    pins.set(pin, { virtualPin: pin, name: pin, dataType: dataType as IchiBlockStream["dataType"], direction });
  }
  const channels = [...pins.values()].sort((a, b) => Number(a.virtualPin.slice(1)) - Number(b.virtualPin.slice(1))).map(stream => {
    const { virtualPin: pin, dataType, direction } = stream;
    const current = streams.find(row => row.virtualPin === pin);
    if (current && current.dataType !== dataType) errors.add(`${pin} đang là ${current.dataType}, chương trình dùng ${dataType}.`);
    const widen = !!current && current.direction !== "bidirectional" && current.direction !== direction;
    const channel: WorkspaceChannel = { ...stream, name: defaultName(stream), ...hints.get(pin), widget: widgetFor(stream) };
    if (current) {
      delete channel.unit;
      channel.name = current.name;
      if (widen || current.direction === "bidirectional") channel.direction = "bidirectional";
    }
    else if (sample === "ichi-led-gpio25" && pin === "V0" && dataType === "boolean") channel.name = "Đèn LED GPIO25";
    else if (sample === "ichi-dht20" && dataType === "float" && direction === "input" && (pin === "V0" || pin === "V1")) {
      channel.name = pin === "V0" ? "Nhiệt độ" : "Độ ẩm";
      channel.unit = pin === "V0" ? "°C" : "%";
    }
    const widgets = dashboard?.widgets.filter(w => w.deviceId === deviceId && w.channelId === pin) ?? [];
    const addWidget = !widgets.some(w => {
      const control = ["switch", "slider", "button", "text-input"].includes(w.type);
      return direction === "input" ? !control : control;
    });
    return { channel, create: !current, widen, addWidget };
  });
  const changes = channels.filter(row => row.create || row.widen || row.addWidget);
  if ((dashboard?.widgets.length ?? 0) + changes.filter(row => row.addWidget).length > 60) errors.add("Dashboard vượt giới hạn 60 tiện ích.");
  return { channels, changes, errors: [...errors] };
}

export function appendWorkspaceWidgets(dashboard: Dashboard, deviceId: string, channels: WorkspaceChannel[]): Dashboard {
  const widgets = [...dashboard.widgets];
  const boxes = [...widgets.map(w => w.layout), ...Object.values(dashboard.layouts).flatMap(layout => Object.values(layout ?? {}))];
  const bottom = Math.max(0, ...boxes.map(box => box.y + box.h));
  let index = 0;
  const layouts = { ...dashboard.layouts };
  for (const channel of channels) {
    if (widgets.some(w => w.deviceId === deviceId && w.channelId === channel.virtualPin && w.type === channel.widget)) continue;
    const id = crypto.randomUUID();
    widgets.push({
      id, type: channel.widget, deviceId, channelId: channel.virtualPin,
      config: { title: channel.name.slice(0, 90) },
      layout: { x: index % 3 * 4, y: bottom + Math.floor(index / 3) * 3, w: 4, h: 3 },
    });
    for (const key of ["md", "sm"] as const) {
      const columns = key === "md" ? 2 : 1;
      layouts[key] = { ...layouts[key], [id]: { x: index % columns * 4, y: bottom + Math.floor(index / columns) * 3, w: 4, h: 3 } };
    }
    index++;
  }
  return { ...dashboard, widgets, layouts };
}
