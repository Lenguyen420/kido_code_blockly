import type { IchiCommand, IchiDeviceStatus, IchiEvent, IchiReading } from "./ichi-types";

export type IchiLiveDevice = {
  streamId: string;
  revision: number;
  status?: IchiDeviceStatus;
  states: ReadonlyMap<string, IchiReading>;
  commands: ReadonlyMap<string, IchiCommand>;
  readings: IchiReading[];
  removed?: boolean;
};

const rank: Record<IchiCommand["status"], number> = { pending: 0, sent: 1, acknowledged: 2, failed: 2, expired: 2 };
export const finished = (command: IchiCommand) => rank[command.status] === 2;

export function latestCommand(old: IchiCommand | undefined, next: IchiCommand) {
  if (!old) return next;
  if (rank[old.status] > rank[next.status] ||
    (rank[old.status] === rank[next.status] && old.updatedAt > next.updatedAt)) return old;
  return { ...old, ...next, error: next.error ?? (old.status === next.status ? old.error : undefined) };
}

export function mergeReadings<T extends { timestamp: string }>(initial: T[], live: T[], key: (row: T) => string, limit: number) {
  const rows = new Map<string, T>();
  for (const row of initial) rows.set(key(row), row);
  for (const row of live) rows.set(key(row), row);
  return [...rows.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp) || key(a).localeCompare(key(b))).slice(-limit);
}

export const readingKey = (reading: IchiReading) => reading.messageId + ":" + reading.virtualPin;

export function applyIchiCommand(device: IchiLiveDevice, update: IchiCommand): IchiLiveDevice {
  const commands = new Map(device.commands);
  const previous = commands.get(update.commandId);
  const command = latestCommand(previous, update);
  commands.set(command.commandId, command);
  if (commands.size > 64) commands.delete(commands.keys().next().value!);
  const { status, actualValue, acknowledgedAt, virtualPin } = command;
  const current = device.states.get(virtualPin);
  if (previous?.status === "acknowledged" || status !== "acknowledged" || actualValue === undefined || !acknowledgedAt ||
    (current && current.timestamp >= acknowledgedAt)) return { ...device, commands };

  // The backend assigns this same value and timestamp to DeviceState after accepting the ACK.
  const states = new Map(device.states);
  states.set(virtualPin, { deviceId: command.deviceId, virtualPin, messageId: command.commandId,
    timestamp: acknowledgedAt, receivedAt: acknowledgedAt, deviceTimestamp: null, value: actualValue });
  return { ...device, commands, states };
}

export function applyIchiEvent(previous: IchiLiveDevice | undefined, packet: IchiEvent): IchiLiveDevice | undefined {
  const { streamId, revision, deviceId } = packet;
  if (!Number.isSafeInteger(revision) || revision < 0 || previous?.removed) return previous;
  if (packet.event === "device:snapshot") {
    if (previous && (previous.streamId !== streamId || previous.revision > revision)) return previous;
    return {
      streamId, revision, status: packet.data.status,
      states: new Map(packet.data.states.map((item) => [item.virtualPin, item])),
      commands: new Map(packet.data.commands.map((item) => [item.commandId, latestCommand(previous?.commands.get(item.commandId), item)])),
      readings: previous?.readings ?? [],
    };
  }
  if (!previous || previous.streamId !== streamId || revision <= previous.revision) return previous;
  const next = { ...previous, revision };
  switch (packet.event) {
    case "device:status":
      return { ...next, status: { deviceId, status: packet.data.status, lastSeen: packet.data.lastSeen, mqttPaused: packet.data.mqttPaused } };
    case "device:state": {
      const states = new Map(previous.states);
      for (const pin of packet.data.removedPins ?? []) states.delete(pin);
      for (const item of packet.data.states) {
        const current = states.get(item.virtualPin);
        if (!current || item.timestamp >= current.timestamp) states.set(item.virtualPin, item);
      }
      return { ...next, states };
    }
    case "device:datastream": {
      if (packet.data.action !== "deleted") return next;
      const states = new Map(previous.states);
      states.delete(packet.data.virtualPin);
      return { ...next, states, readings: previous.readings.filter((item) => item.virtualPin !== packet.data.virtualPin) };
    }
    case "device:telemetry": {
      const { values, ...metadata } = packet.data;
      const items = values.map((item) => ({ ...metadata, ...item, deviceId }));
      return { ...next, readings: mergeReadings(previous.readings, items, readingKey, 512) };
    }
    case "device:command":
    case "device:ack":
      return applyIchiCommand(next, packet.data);
    case "device:deleted":
      return removedDevice();
  }
}

export function removedDevice(): IchiLiveDevice {
  return { streamId: "", revision: 0, states: new Map(), commands: new Map(), readings: [], removed: true };
}
