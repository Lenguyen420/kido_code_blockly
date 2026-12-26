import * as Blockly from "blockly";
import { emptyIchiPin, ichiDataTypes, ichiIoTBlocks, ichiPinOptions, isIchiBlockPin, type IchiBlockStream, type IchiPinUse } from "./ichi-iot-fields";
import { toolboxBlock } from "./toolbox-items";
import { IchiWifiField } from "./ichi-wifi-field";
import { virtualPins } from "@/core/iot/virtual-pins";

const bindings = new WeakMap<Blockly.Workspace, { streams: readonly IchiBlockStream[]; allowNew: boolean }>();
const blockTypeChecks = { boolean: "Boolean", integer: "Number", float: "Number", string: "String" } as const;
const typeLabels = { boolean: "Đúng / sai", integer: "Số nguyên", float: "Số thực", string: "Văn bản" };
const pinField = "kido_field_ichi_iot_pin";
const typedPin = "kido_ichi_iot_typed_pin";

class IchiPinField extends Blockly.FieldDropdown {
  constructor(usage: IchiPinUse) {
    super(function () {
      const block = this.getSourceBlock();
      const workspace = block?.workspace;
      const target = workspace instanceof Blockly.WorkspaceSvg && workspace.isFlyout ? workspace.targetWorkspace : workspace;
      const binding = target && bindings.get(target);
      const streams = binding?.streams ?? [];
      const options: [string, string][] = ichiPinOptions(streams, usage, block?.getFieldValue("DATA_TYPE"))
        .map(({ label, value }) => [label, value]);
      if (binding?.allowNew) {
        const used = new Set(streams.map(stream => stream.virtualPin));
        for (const pin of virtualPins) {
          if (!used.has(pin)) options.push([pin, pin]);
        }
      }
      return [[options.length ? "Chọn Virtual Pin" : "Không có Virtual Pin phù hợp", emptyIchiPin], ...options];
    });
  }

  static override fromJson(config: Blockly.FieldDropdownConfig & { usage?: IchiPinUse }) {
    return new IchiPinField(config.usage ?? "receive");
  }

  // A saved pin can be restored before the Guest session or its Datastreams have loaded.
  protected override doClassValidation_(value?: string) {
    return isIchiBlockPin(value) ? value : null;
  }

  protected override getText_() {
    const value = this.getValue();
    const label = this.getOptions(false).find(([, key]) => key === value)?.[0];
    return typeof label === "string" ? label : value ? `${value} · không khả dụng` : null;
  }
}

export function setIchiBlockStreams(workspace: Blockly.Workspace, streams: readonly IchiBlockStream[], allowNew = false) {
  bindings.set(workspace, { streams, allowNew });
  const flyout = workspace instanceof Blockly.WorkspaceSvg ? workspace.getFlyout()?.getWorkspace() : undefined;
  for (const surface of flyout ? [workspace, flyout] : [workspace]) {
    for (const block of surface.getAllBlocks(false)) {
      const field = block.getField("PIN");
      if (field instanceof IchiPinField) field.forceRerender();
    }
  }
}

export function registerIchiIoTBlocks() {
  Blockly.fieldRegistry.register(pinField, IchiPinField);
  Blockly.fieldRegistry.register("kido_field_ichi_wifi", IchiWifiField);
  Blockly.Extensions.register(typedPin, function (this: Blockly.Block) {
    const field = this.getField("DATA_TYPE");
    if (!(field instanceof Blockly.FieldDropdown)) return;
    const connection = this.outputConnection ?? this.getInput("VALUE")?.connection;
    const applyType = (value: string) => {
      const check = blockTypeChecks[value as keyof typeof blockTypeChecks];
      if (check) connection?.setCheck(check);
      return value;
    };
    field.setValidator(applyType);
    applyType(field.getValue() ?? "boolean");
    this.setOnChange((event) => {
      if (event instanceof Blockly.Events.BlockChange && event.blockId === this.id && event.element === "field" && event.name === "DATA_TYPE") {
        this.getField("PIN")?.forceRerender();
      }
    });
  });

  const style = "ichiIot";
  const statement = (type: string, message0: string) => ({ type, message0, style, previousStatement: null, nextStatement: null });
  const body = { type: "input_statement", name: "BODY" };
  const fields = (usage: IchiPinUse) => [
    { type: "field_dropdown", name: "DATA_TYPE", options: ichiDataTypes.map((key) => [typeLabels[key], key]) },
    { type: pinField, name: "PIN", usage },
  ];
  Blockly.common.defineBlocksWithJsonArray([
    { ...statement(ichiIoTBlocks.wifi, "kết nối Wi-Fi %1"), args0: [{ type: "kido_field_ichi_wifi", name: "WIFI" }],
      tooltip: "Nhập SSID và mật khẩu cho phiên editor. Khi để trống, bo dùng cấu hình Wi-Fi đã lưu." },
    { ...statement(ichiIoTBlocks.connect, "kết nối thiết bị Ichi IoT đã liên kết"), tooltip: "Sử dụng thiết bị đã liên kết với dự án." },
    { type: ichiIoTBlocks.connected, message0: "khi Ichi IoT kết nối thành công %1", args0: [body], style },
    { type: ichiIoTBlocks.receive, message0: "khi nhận giá trị %1 từ Virtual Pin %2 %3", args0: [...fields("receive"), body], style, extensions: [typedPin] },
    { ...statement(ichiIoTBlocks.send, "gửi giá trị %1 lên Virtual Pin %2 %3"), args0: [...fields("send"), { type: "input_value", name: "VALUE" }], inputsInline: true, extensions: [typedPin] },
    { type: ichiIoTBlocks.read, message0: "đọc giá trị %1 từ Virtual Pin %2", args0: fields("receive"), output: null, style, extensions: [typedPin] },
    { type: ichiIoTBlocks.status, message0: "Ichi IoT đã kết nối?", output: "Boolean", style },
    statement(ichiIoTBlocks.update, "cập nhật server ICHI IOT"),
    statement(ichiIoTBlocks.disconnect, "ngắt kết nối server ICHI IOT"),
  ]);
}

export const ichiIoTToolbox = Object.values(ichiIoTBlocks).map((type) => toolboxBlock(type));
