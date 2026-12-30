import { acceptsDatastreamValue } from "@/core/iot/virtual-pins";
import { dashboardSchema } from "@/core/iot/dashboard";
import type { TelemetryFilters } from "@/core/iot/telemetry-history";
import { publishIoTChange } from "@/stores/iot-state";
import type { Ack, BoardId, Channel, ChannelValue, Dashboard, Device, IchiBoardType } from "@/types/studio";
import type { DeviceHistory } from "./device-repository";
import type { IchiCommand, IchiDatastream, IchiDevice, IchiDeviceStatus, IchiDeviceToken, IchiDeviceTokenStatus, IchiReading } from "@/core/iot/ichi-types";
import { finished, mergeReadings, type IchiLiveDevice } from "@/core/iot/ichi-realtime-state";
import { getIchiGuest, ichiData, ichiList, ichiPage, IchiError } from "./ichi-api";
import { ichiRealtimeSnapshot, mergeIchiCommandResponse, observeIchiRealtime } from "./ichi-realtime";
type DeviceFields = Pick<Device, "name" | "boardId" | "firmwareVersion" | "ichiBoardType">;
type DeviceFilters = { search?: string; status?: Device["status"]; boardType?: IchiBoardType; projectId?: string };

export const ichiBoards: Record<IchiBoardType, { boardId: BoardId; label: string }> = {
  "esp32-devkit-v1": { boardId: "esp32-devkit-v1", label: "ESP32 DevKit V1" },
  esp32: { boardId: "esp32-devkit-v1", label: "ESP32 (bo mạch khác)" },
  "esp32-s3": { boardId: "esp32-s3", label: "ESP32-S3" },
  "esp32-c3": { boardId: "esp32-c3", label: "ESP32-C3" },
  "homebit-v3": { boardId: "esp32-s3", label: "HOME:BIT V3 (ESP32-S3)" },
};
const access = { input: "read", output: "write", bidirectional: "read-write" } as const;
const direction = { read: "input", write: "output", "read-write": "bidirectional" } as const;
const devicePath = (id: string) => "/devices/" + encodeURIComponent(id);
const dashboardPath = (id: string) => "/dashboards/" + encodeURIComponent(id);
const streamPath = (id: string) => devicePath(id) + "/datastreams";
const commandPath = (id: string) => devicePath(id) + "/commands";

export const ichiDeviceToken = {
  status: (id: string) => ichiData<IchiDeviceTokenStatus>(devicePath(id) + "/token"),
  issue: (id: string) => ichiData<IchiDeviceToken>(devicePath(id) + "/token", "POST"),
  rotate: (id: string) => ichiData<IchiDeviceToken>(devicePath(id) + "/token/rotate", "POST"),
  revoke: (id: string) => ichiData<void>(devicePath(id) + "/token", "DELETE"),
};

export const ichiDatastreams = {
  create: (id: string, { name, virtualPin, dataType, direction, unit }: Pick<IchiDatastream, "name" | "virtualPin" | "dataType" | "direction" | "unit">) =>
    ichiData<IchiDatastream>(streamPath(id), "POST", { name, virtualPin, dataType, direction, unit }),
  updateMetadata: (id: string, pin: string, changes: { name?: string; unit?: string; direction?: "bidirectional" }) =>
    ichiData<IchiDatastream>(streamPath(id) + "/" + encodeURIComponent(pin), "PATCH", changes),
  list: (id: string) => ichiList<IchiDatastream>(streamPath(id)),
  get: (id: string, pin: string) => ichiData<IchiDatastream>(streamPath(id) + "/" + encodeURIComponent(pin)),
};

export const ichiDeviceState = {
  list: (id: string) => ichiData<IchiReading[]>(devicePath(id) + "/state"),
  get: (id: string, pin: string) => ichiData<IchiReading>(devicePath(id) + "/state/" + encodeURIComponent(pin)),
};

function deviceView({ deviceId, boardType, ...value }: IchiDevice): Device {
  return { ...value, id: deviceId, boardId: ichiBoards[boardType].boardId, ichiBoardType: boardType, channels: [] };
}

function channelView(stream: IchiDatastream, reading?: IchiReading): Channel {
  const common = {
    id: stream.virtualPin, name: stream.name, access: access[stream.direction],
    configuredValue: stream.defaultValue ?? undefined, createdAt: stream.createdAt,
  };
  const value = stream.defaultValue;
  const channel: Channel = stream.dataType === "float" || stream.dataType === "integer" ? {
    ...common, type: "number", value: typeof value === "number" ? value : stream.min ?? Math.min(0, stream.max ?? 0),
    min: stream.min ?? undefined, max: stream.max ?? undefined, unit: stream.unit ?? undefined, integer: stream.dataType === "integer",
  } : stream.dataType === "boolean" ? { ...common, type: "boolean", value: value === true } :
    { ...common, type: "string", value: typeof value === "string" ? value : "" };
  return applyReading(channel, reading);
}

async function optional<T>(load: () => Promise<T>) {
  try { return await load(); }
  catch (error) {
    if (error instanceof IchiError && error.status === 404) return undefined;
    throw error;
  }
}

export const ichiDevices = {
  async setPaused(id: string, paused: boolean) {
    try {
      await ichiData(devicePath(id) + "/connection/" + (paused ? "pause" : "resume"), "POST");
    } catch (error) {
      if (error instanceof IchiError && error.message === "An issued device token is required.") {
        throw new IchiError(409, "Hãy cấp Device Token trước khi điều khiển kết nối.");
      }
      throw error;
    } finally {
      publishIoTChange();
    }
  },
  status: (id: string) => ichiData<IchiDeviceStatus>(devicePath(id) + "/status"),
  summary: () => ichiData<{ total: number; online: number; offline: number }>("/devices/summary"),
  async pendingRemovals() {
    const devices = await ichiData<{ deviceId: string; name: string }[]>("/devices/pending-deletions");
    return devices.map(({ deviceId, name }) => ({ id: deviceId, name }));
  },
  async list(filters?: DeviceFilters) {
    return (await ichiList<IchiDevice>("/devices", filters)).map(deviceView);
  },
  async get(id: string) {
    return optional(async () => {
      const [device, streams, samples] = await Promise.all([
        ichiData<IchiDevice>(devicePath(id)), ichiDatastreams.list(id), ichiDeviceState.list(id),
      ]);
      const values = new Map(samples.map((reading) => [reading.virtualPin, reading]));
      return { ...deviceView(device), channels: streams.map((stream) => channelView(stream, values.get(stream.virtualPin))) };
    });
  },
  async save({ name, boardId, firmwareVersion, ichiBoardType }: DeviceFields, id?: string) {
    try {
      await ichiData(id ? devicePath(id) : "/devices", id ? "PATCH" : "POST", { name, boardType: ichiBoardType ?? boardId, firmwareVersion });
    } catch (failure) {
      if (failure instanceof IchiError && failure.status === 409 && failure.message === "Guest device quota reached.")
        throw new IchiError(409, "Phiên khách đã đạt giới hạn thiết bị.");
      throw failure;
    }
    publishIoTChange();
  },
  async remove(id: string) {
    await ichiData(devicePath(id), "DELETE");
    publishIoTChange();
  },
  async saveChannel(id: string, channel: Channel, editing: boolean) {
    const common = {
      name: channel.name,
      direction: direction[channel.access],
      dataType: channel.type === "number" ? channel.integer ? "integer" : "float" : channel.type,
      defaultValue: editing ? channel.configuredValue ?? null : channel.configuredValue,
    };
    const fields = editing
      ? { ...common, unit: channel.type === "number" ? channel.unit || null : null,
          min: channel.type === "number" ? channel.min ?? null : null, max: channel.type === "number" ? channel.max ?? null : null }
      : { ...common, ...(channel.type === "number" && { unit: channel.unit, min: channel.min, max: channel.max }) };
    try {
      await ichiData(editing ? streamPath(id) + "/" + encodeURIComponent(channel.id) : streamPath(id), editing ? "PATCH" : "POST",
        editing ? fields : { ...fields, virtualPin: channel.id });
    } catch (error) {
      if (error instanceof IchiError && error.status === 409 && error.message === "Virtual Pin already exists on this device.")
        throw new IchiError(409, "Virtual Pin này đã được dùng trên thiết bị.");
      throw error;
    }
    publishIoTChange();
  },
  async removeChannel(id: string, pin: string) {
    await ichiData(streamPath(id) + "/" + encodeURIComponent(pin), "DELETE");
    publishIoTChange();
  },
};

export const ichiDashboards = {
  list: () => ichiData<Dashboard[]>("/dashboards"),
  get: (id: string) => optional(() => ichiData<Dashboard>(dashboardPath(id))),
  async save(dashboard: Dashboard) {
    await ichiData("/dashboards", "POST", dashboardSchema.parse(dashboard));
    publishIoTChange();
  },
  async remove(id: string) {
    await ichiData(dashboardPath(id), "DELETE");
    publishIoTChange();
  },
};

export type IchiProjectLink = { deviceId: string; virtualPin: string; dashboardId: string };
export type IchiQuickSetupTemplate = "led" | "smart-home" | "weather" | "irrigation" | "robot" | "custom" |
  import("@/core/iot/sample-projects").IchiSampleId;
export type IchiQuickSetup = { name: string; source: { deviceId: string } | { boardType: IchiBoardType } } & (
  | { template: Exclude<IchiQuickSetupTemplate, "custom"> }
  | { template: "custom"; custom: Pick<IchiDatastream, "name" | "virtualPin" | "dataType" | "direction"> & { widget: Dashboard["widgets"][number]["type"] } }
);
const projectLinkPath = (projectId: string) => "/project-links/" + encodeURIComponent(projectId);
const quickSetupErrors: Record<string, string> = {
  "Invalid request.": "API không chấp nhận cấu hình này. Hãy kiểm tra bo mạch và các kênh Virtual Pin trong dự án.",
  "Guest device quota reached.": "Phiên khách đã đạt giới hạn thiết bị. Bạn có thể dùng thiết bị có sẵn.",
  "Guest dashboard quota reached.": "Phiên khách đã đạt giới hạn Dashboard.",
  "Guest project link quota reached.": "Phiên khách đã đạt giới hạn liên kết dự án.",
  "Quick Setup is already running. Retry in a moment.": "Thiết lập nhanh đang chạy. Vui lòng thử lại sau ít phút.",
  "Selected Virtual Pin is already in use by an incompatible Datastream.": "Virtual Pin đã có kênh không tương thích. Hãy chọn pin khác.",
  "A required sample Virtual Pin is already in use by an incompatible Datastream.": "Virtual Pin của mẫu đã có kênh không tương thích. Hãy chọn thiết bị khác hoặc tạo thiết bị mới.",
  "There are not enough free Virtual Pins on this device.": "Thiết bị không còn đủ Virtual Pin trống cho mẫu này.",
};

export const ichiProjectLinks = {
  get: (projectId: string) => ichiData<IchiProjectLink | null>(projectLinkPath(projectId)),
  save: (projectId: string, { deviceId, virtualPin, dashboardId }: IchiProjectLink) =>
    ichiData<IchiProjectLink>(projectLinkPath(projectId), "PUT", { deviceId, virtualPin, dashboardId }),
  remove: (projectId: string) => ichiData<void>(projectLinkPath(projectId), "DELETE"),
  async quickSetup(projectId: string, input: IchiQuickSetup | { template: "workspace"; name: string; source: IchiQuickSetup["source"];
    channels: import("@/core/iot/workspace-setup").WorkspaceChannel[] }) {
    try { return await ichiData<IchiProjectLink>(projectLinkPath(projectId) + "/quick-setup", "POST", input); }
    catch (failure) {
      if (failure instanceof IchiError) {
        if (failure.status === 0 || failure.status === 408 || failure.status === 503) {
          throw new IchiError(failure.status, "Chưa nhận được kết quả thiết lập. Thử lại để tiếp tục.");
        }
        if (Object.hasOwn(quickSetupErrors, failure.message)) throw new IchiError(failure.status, quickSetupErrors[failure.message]);
      }
      throw failure;
    }
  },
};

const updates = new Map<string, Promise<void>>();
export async function changeIchiDashboard(id: string, change: (dashboard: Dashboard) => Dashboard) {
  const update = (updates.get(id)?.catch(() => undefined) ?? Promise.resolve()).then(async () => {
    const dashboard = await ichiData<Dashboard>(dashboardPath(id));
    await ichiData(dashboardPath(id), "PUT", dashboardSchema.parse(change(dashboard)));
    publishIoTChange();
  });
  updates.set(id, update);
  try { await update; }
  finally { if (updates.get(id) === update) updates.delete(id); }
}

function commandAck(command: IchiCommand): Ack | undefined {
  const { commandId } = command;
  if (command.status === "acknowledged") return command.actualValue === undefined
    ? { commandId, status: "failed", error: "ACK thiếu giá trị thực tế từ thiết bị." }
    : { commandId, status: "ack", reportedValue: command.actualValue };
  if (command.status === "expired") return { commandId, status: "expired", error: "Lệnh đã hết thời hạn." };
  if (command.status === "failed") return { commandId, status: "failed", error: command.error || "Thiết bị báo lỗi." };
}

const commandView = (command: IchiCommand): DeviceHistory["commands"][number] => ({
  commandId: command.commandId, deviceId: command.deviceId, channelId: command.virtualPin, value: command.value,
  issuedAt: command.createdAt, ttlMs: Date.parse(command.expiresAt) - Date.parse(command.createdAt),
  deliveryStatus: command.status, ack: commandAck(command),
});

export const ichiCommands = {
  list: (id: string, limit = 50) => ichiPage<IchiCommand>(commandPath(id), { limit }),
  get: (id: string, commandId: string) => ichiData<IchiCommand>(commandPath(id) + "/" + encodeURIComponent(commandId)),
  send: (id: string, virtualPin: string, value: ChannelValue, ttlMs: number) =>
    ichiData<IchiCommand>(commandPath(id), "POST", { virtualPin, value, ttlMs }),
};

export class IchiCommandTimeout extends Error {}

const commandTtlMs = 12_000;
const commandWaitMs = commandTtlMs + 2_000;
const pendingCommands = new Set<string>();
const isCommandTransportError = (failure: unknown) => failure instanceof IchiError &&
  (failure.status === 0 || failure.status === 408 || failure.status >= 500);

function waitForCommand(id: string, commandId: string, owner: string | undefined) {
  return new Promise<IchiCommand>((resolve, reject) => {
    let done = false;
    function complete(operation: () => void) {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timeout);
      clearTimeout(pollTimer);
      operation();
    }
    function checkOwner() {
      if (owner === getIchiGuest()?.guestId) return true;
      complete(() => reject(new IchiError(401, "Phiên khách đã thay đổi.")));
      return false;
    }
    function inspect() {
      if (!checkOwner()) return;
      const command = ichiRealtimeSnapshot().devices.get(id)?.commands.get(commandId);
      if (command && finished(command)) complete(() => resolve(command));
    }
    async function poll() {
      if (!checkOwner()) return;
      try {
        const current = await ichiCommands.get(id, commandId);
        if (done || !checkOwner()) return;
        if (finished(current)) {
          complete(() => {
            mergeIchiCommandResponse(current);
            resolve(current);
          });
          return;
        }
      } catch (failure) {
        if (!isCommandTransportError(failure) && !(failure instanceof IchiError && failure.status === 429)) {
          complete(() => reject(failure));
          return;
        }
      }
      if (!done) pollTimer = setTimeout(poll, 3000);
    }
    const unsubscribe = observeIchiRealtime(inspect);
    const timeout = setTimeout(() => complete(() => reject(new IchiCommandTimeout(
      "Chưa nhận ACK từ thiết bị. Kiểm tra nhật ký lệnh trước khi gửi lại.",
    ))), commandWaitMs);
    let pollTimer = setTimeout(poll, 1000);
    inspect();
  });
}

export async function sendIchiCommand(id: string, virtualPin: string, value: ChannelValue): Promise<Ack> {
  const owner = getIchiGuest()?.guestId;
  const key = JSON.stringify([owner, id, virtualPin]);
  if (pendingCommands.has(key)) throw new IchiError(409, "Kênh này đang chờ kết quả của lệnh trước.");
  pendingCommands.add(key);
  let uncertain = false;
  try {
    let sent: IchiCommand;
    try { sent = await ichiCommands.send(id, virtualPin, value, commandTtlMs); }
    catch (failure) {
      if (!isCommandTransportError(failure)) throw failure;
      uncertain = true;
      const message = "Chưa xác định Backend đã nhận lệnh hay chưa. Kiểm tra nhật ký lệnh trước khi gửi lại.";
      throw failure instanceof IchiError && [408, 504].includes(failure.status)
        ? new IchiCommandTimeout(message) : new Error(message);
    }
    if (owner !== getIchiGuest()?.guestId) throw new IchiError(401, "Phiên khách đã thay đổi.");
    publishIoTChange();
    const result = finished(sent) ? sent : await waitForCommand(id, sent.commandId, owner);
    publishIoTChange();
    return commandAck(result)!;
  } finally {
    if (uncertain) setTimeout(() => pendingCommands.delete(key), commandWaitMs);
    else pendingCommands.delete(key);
  }
}

const telemetryView = (row: IchiReading): DeviceHistory["telemetry"][number] => ({
  id: row.messageId + ":" + row.virtualPin, deviceId: row.deviceId, channelId: row.virtualPin,
  timestamp: row.timestamp, receivedAt: row.receivedAt, value: row.value,
});

export const ichiTelemetry = {
  history: (id: string, filters: TelemetryFilters & { limit?: number; offset?: number } = {}) =>
    ichiPage<IchiReading>(devicePath(id) + "/telemetry", filters),
};

export async function readIchiTelemetryPage(id: string, filters: TelemetryFilters & { limit?: number; offset?: number }) {
  const { data, pagination } = await ichiTelemetry.history(id, filters);
  return { data: data.map(telemetryView), pagination };
}

export async function readIchiTelemetry(id: string, pin?: string): Promise<DeviceHistory["telemetry"]> {
  const page = await optional(() => readIchiTelemetryPage(id, { limit: 100, virtualPin: pin }));
  return (page?.data ?? []).reverse();
}

export async function readIchiHistory(id: string, sections = { telemetry: true, commands: true }): Promise<DeviceHistory> {
  const [telemetry, commands] = await Promise.all([
    sections.telemetry ? readIchiTelemetry(id) : [],
    sections.commands ? ichiCommands.list(id).then((page) => page.data) : [],
  ]);
  return { telemetry, commands: commands.map(commandView) };
}

function applyReading(channel: Channel, state?: IchiReading): Channel {
  const reported = state && (!channel.createdAt || (state.receivedAt ?? state.timestamp) >= channel.createdAt) &&
    acceptsDatastreamValue(channel, state.value) ? state.value : undefined;
  const value = reported ?? channel.configuredValue ?? channel.value;
  if (channel.type === "number") return { ...channel, reported: typeof reported === "number", value: typeof value === "number" ? value : channel.value };
  if (channel.type === "boolean") return { ...channel, reported: typeof reported === "boolean", value: typeof value === "boolean" ? value : channel.value };
  return { ...channel, reported: typeof reported === "string", value: typeof value === "string" ? value : channel.value };
}

export function mergeIchiDevice(device: Device, live?: IchiLiveDevice) {
  if (!live) return device;
  if (live.removed) return undefined;
  const channels = device.channels.map((channel) => applyReading(channel, live.states.get(channel.id)));
  const lastSeen = live.status?.lastSeen ?? device.lastSeen;
  return { ...device, status: live.status?.status ?? device.status, mqttPaused: live.status?.mqttPaused ?? device.mqttPaused, lastSeen, channels };
}

export function mergeIchiTelemetry(initial: DeviceHistory["telemetry"], live: (IchiLiveDevice | undefined)[], limit = Math.max(512, initial.length)) {
  return mergeReadings(initial, live.flatMap((device) => device?.readings.map(telemetryView) ?? []),
    (item) => item.deviceId + ":" + item.id, limit);
}

export function mergeIchiHistory(initial: DeviceHistory, live?: IchiLiveDevice): DeviceHistory {
  if (!live) return initial;
  const commands = new Map(initial.commands.map((item) => [item.commandId, item]));
  for (const item of live.commands.values()) {
    const old = commands.get(item.commandId);
    if (old?.ack || (old?.deliveryStatus === "sent" && item.status === "pending")) continue;
    commands.set(item.commandId, commandView(item));
  }
  return {
    telemetry: mergeIchiTelemetry(initial.telemetry, [live]),
    commands: [...commands.values()].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).slice(0, 50),
  };
}
