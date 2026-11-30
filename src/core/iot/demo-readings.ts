import { smartHomeId } from "@/mocks/devices";
import type { Channel } from "@/types/studio";

export function sampleChannel(deviceId: string, channel: Channel, timestamp: number): Channel {
  if (channel.access !== "read" || channel.type !== "number") return channel;
  const phase = Math.sin(timestamp / 18_000);
  const homes = deviceId === smartHomeId;
  const weather = deviceId === "esp32-003";
  const base = homes ? { V1: 28.5, V2: 65 } : weather ? { V1: 26, V2: 72 } : {};
  const reading = channel.id === "V1" ? base.V1 : channel.id === "V2" ? base.V2 : undefined;
  if (reading === undefined) return channel;
  const value = Math.round((reading + phase * (channel.id === "V1" ? 0.8 : 2)) * 10) / 10;
  return { ...channel, value: Math.max(channel.min ?? -Infinity, Math.min(channel.max ?? Infinity, value)) };
}
