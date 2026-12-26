import type { ChannelValue, IchiBoardType } from "@/types/studio";

export type IchiSession = { guestId: string; accessExpiresAt: number };
export type IchiPage<T> = { data: T[]; pagination: { limit: number; offset: number; hasMore: boolean } };
export type IchiHealth = { status: "ok" | "unavailable"; checks: { mongodb: string; mqtt: string } };
export type IchiDeviceTokenStatus = { state: "unissued" | "issued" | "pending"; brokerReady: boolean };
export type IchiDeviceToken = { deviceId: string; username: string; token: string };
export type IchiDeviceStatus = { deviceId: string; status: "online" | "offline"; lastSeen: string | null; mqttPaused?: boolean };
export type IchiDevice = IchiDeviceStatus & {
  name: string; boardType: IchiBoardType; ownerId: string; projectId: string | null;
  firmwareVersion: string; createdAt: string; updatedAt: string;
};
export const ichiDataTypes = ["boolean", "integer", "float", "string"] as const;
export type IchiDataType = (typeof ichiDataTypes)[number];
export type IchiDatastream = {
  deviceId: string; virtualPin: string; name: string; dataType: IchiDataType;
  direction: "input" | "output" | "bidirectional"; unit?: string | null; min?: number | null; max?: number | null;
  defaultValue?: ChannelValue | null; createdAt: string; updatedAt: string;
};
export type IchiReading = {
  deviceId: string; virtualPin: string; messageId: string; timestamp: string;
  receivedAt: string; deviceTimestamp: string | null; value: ChannelValue;
};
export type IchiCommand = {
  commandId: string; deviceId: string; virtualPin: string;
  status: "pending" | "sent" | "acknowledged" | "failed" | "expired";
  createdAt: string; updatedAt: string; expiresAt: string; value: ChannelValue;
  attempts: number; sentAt?: string | null; acknowledgedAt?: string | null;
  actualValue?: ChannelValue; error?: string;
};

export type IchiEnvelope<T> = { deviceId: string; streamId: string; revision: number; data: T };
export type IchiRealtimeEvents = {
  "device:snapshot": { status: IchiDeviceStatus; states: IchiReading[]; commands: IchiCommand[] };
  "device:status": Omit<IchiDeviceStatus, "deviceId"> & { reason: string };
  "device:datastream": { virtualPin: string; action: "created" | "updated" | "deleted" };
  "device:state": { states: IchiReading[]; removedPins?: string[] };
  "device:telemetry": Omit<IchiReading, "deviceId" | "virtualPin" | "value"> & {
    values: Pick<IchiReading, "virtualPin" | "value">[];
  };
  "device:command": IchiCommand;
  "device:ack": IchiCommand;
  "device:deleted": Record<string, never>;
};
export type IchiEvent = { [K in keyof IchiRealtimeEvents]: IchiEnvelope<IchiRealtimeEvents[K]> & { event: K } }[keyof IchiRealtimeEvents];
export type IchiRoomAck = { ok: true; deviceId: string; streamId?: string; revision?: number } |
  { ok: false; status: number; message: string };
