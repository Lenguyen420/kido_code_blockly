import type { Channel, ChannelValue } from "@/types/studio";

export const virtualPins = Array.from({ length: 256 }, (_, index) => "V" + index);
const allowedPins = new Set(virtualPins);
export const isVirtualPin = (value: string) => allowedPins.has(value);

export function virtualPinOptions(channels: readonly Pick<Channel, "id" | "name">[]) {
  const available = new Map(channels.map(({ id, name }) => [id, name]));
  return virtualPins.flatMap((id) => available.has(id) ? [{ value: id, label: id + " · " + available.get(id) }] : []);
}

export function acceptsDatastreamValue(channel: Channel, value: ChannelValue) {
  return typeof value === channel.type && (channel.type !== "number" || typeof value === "number" &&
    Number.isFinite(value) && (!channel.integer || Number.isSafeInteger(value)) &&
    value >= (channel.min ?? -Infinity) && value <= (channel.max ?? Infinity));
}

export function sensorUnit(name: string) {
  switch (name.trim().normalize().toLowerCase()) {
    case "nhiệt độ": return "°C";
    case "độ ẩm": return "%";
  }
}
