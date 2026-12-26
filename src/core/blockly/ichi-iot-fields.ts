import { ichiDataTypes, type IchiDatastream } from "@/core/iot/ichi-types";
import { isVirtualPin, virtualPinOptions } from "@/core/iot/virtual-pins";
import type { JsonObject } from "@/types/studio";

export const ichiIoTBlocks = {
  wifi: "kido_ichi_iot_wifi", connect: "kido_ichi_iot_connect", connected: "kido_ichi_iot_on_connected",
  receive: "kido_ichi_iot_on_receive", send: "kido_ichi_iot_send", read: "kido_ichi_iot_read",
  status: "kido_ichi_iot_is_connected", update: "kido_ichi_iot_update", disconnect: "kido_ichi_iot_disconnect",
} as const;
export const ichiIoTBlockTypes = new Set<string>(Object.values(ichiIoTBlocks));
export const emptyIchiPin = "none";
export { ichiDataTypes };
export type IchiBlockStream = Pick<IchiDatastream, "virtualPin" | "name" | "dataType" | "direction">;
export type IchiPinUse = "send" | "receive";

export function ichiPinSupports(stream: IchiBlockStream, usage: IchiPinUse, dataType: unknown) {
  const direction = usage === "send" ? "input" : "output";
  return stream.dataType === dataType && (stream.direction === direction || stream.direction === "bidirectional");
}

export function ichiPinOptions(streams: readonly IchiBlockStream[], usage: IchiPinUse, dataType: unknown) {
  return virtualPinOptions(streams.filter((stream) => ichiPinSupports(stream, usage, dataType))
    .map(({ virtualPin, name }) => ({ id: virtualPin, name })));
}

export function isIchiBlockPin(value: unknown): value is string {
  return typeof value === "string" && (value === emptyIchiPin || isVirtualPin(value));
}

export function validIchiBlockFields(type: string, fields: JsonObject) {
  if (type !== ichiIoTBlocks.receive && type !== ichiIoTBlocks.send && type !== ichiIoTBlocks.read) {
    return Object.keys(fields).length === 0;
  }
  return Object.entries(fields).every(([key, value]) => key === "PIN" ? isIchiBlockPin(value) :
    key === "DATA_TYPE" && ichiDataTypes.some((dataType) => value === dataType));
}
