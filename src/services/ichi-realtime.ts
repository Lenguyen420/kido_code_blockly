import { io, type Socket } from "socket.io-client";
import type { IchiCommand, IchiEnvelope, IchiEvent, IchiRealtimeEvents, IchiRoomAck } from "@/core/iot/ichi-types";
import { applyIchiCommand, applyIchiEvent, removedDevice, type IchiLiveDevice } from "@/core/iot/ichi-realtime-state";
import { ensureIchiGuest, IchiError } from "./ichi-api";

type Connection = "idle" | "connecting" | "online" | "reconnecting" | "unauthorized";
type View = {
  connection: Connection;
  devices: ReadonlyMap<string, IchiLiveDevice>;
  sync: number;
  subscriptionError: boolean;
};
type ServerEvents = { [K in keyof IchiRealtimeEvents]: (packet: IchiEnvelope<IchiRealtimeEvents[K]>) => void } &
  { "device:unsubscribe": (packet: { deviceId: string; reason: "access-revoked" }) => void };
type ClientEvents = Record<"device:subscribe" | "device:unsubscribe",
  (packet: { deviceId: string }, reply: (ack: IchiRoomAck) => void) => void>;

const eventNames = ["device:snapshot", "device:state", "device:status", "device:telemetry", "device:datastream",
  "device:command", "device:ack", "device:deleted"] as const;
const initial: View = { connection: "idle", devices: new Map(), sync: 0, subscriptionError: false };
let view = initial;
const listeners = new Set<() => void>();
const demand = new Map<string, number>();

export const ichiRealtimeSnapshot = () => view;
export const ichiRealtimeInitial = () => initial;
export function observeIchiRealtime(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(patch: Partial<View>) {
  view = { ...view, ...patch };
  for (const listener of listeners) listener();
}

function setDevice(id: string, value?: IchiLiveDevice, refresh = false) {
  const devices = new Map(view.devices);
  if (value) devices.set(id, value);
  else devices.delete(id);
  publish({ devices, ...(refresh && { sync: view.sync + 1 }) });
}

export function mergeIchiCommandResponse(command: IchiCommand) {
  const current = view.devices.get(command.deviceId);
  if (current && !current.removed) setDevice(command.deviceId, applyIchiCommand(current, command));
}

let reconcileRooms: (() => void) | undefined;
export function watchIchiDevices(ids: string[]) {
  for (const id of ids) demand.set(id, (demand.get(id) ?? 0) + 1);
  queueMicrotask(() => reconcileRooms?.());
  return () => {
    for (const id of ids) {
      const refs = demand.get(id) ?? 0;
      if (refs > 1) demand.set(id, refs - 1);
      else demand.delete(id);
    }
    queueMicrotask(() => reconcileRooms?.());
  };
}

let closeRealtime: (() => void) | undefined;
export function startIchiRealtime(owner: string, path: string) {
  closeRealtime?.();
  // The browser sends the signed Guest access cookie with this same-origin upgrade.
  const socket: Socket<ServerEvents, ClientEvents> = io("/iot", {
    path, addTrailingSlash: false, transports: ["websocket"], autoConnect: false,
    reconnection: false, timeout: 6000, forceNew: true,
  });
  const joined = new Set<string>();
  let closed = false;
  let epoch = 0;
  let attempts = 0;
  let connecting = false;
  let running = false;
  let wantRooms = false;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let roomRetry: ReturnType<typeof setTimeout> | undefined;

  function schedule(force = false) {
    if (closed || reconnect || socket.connected || connecting) return;
    publish({ connection: attempts ? "reconnecting" : "connecting" });
    const delay = attempts ? Math.min(8000, 500 * 2 ** (attempts - 1)) : 0;
    attempts++;
    reconnect = setTimeout(() => {
      reconnect = undefined;
      connecting = true;
      void ensureIchiGuest(owner, force).then(() => {
        connecting = false;
        if (!closed && !socket.connected) socket.connect();
      }, (error: unknown) => {
        connecting = false;
        if (closed) return;
        if (error instanceof IchiError && [401, 403, 409].includes(error.status)) {
          publish({ connection: "unauthorized", devices: new Map() });
        } else {
          schedule(force);
        }
      });
    }, delay);
  }

  function requestRooms() {
    wantRooms = true;
    if (running || !socket.connected || roomRetry) return;
    running = true;
    void reconcile().finally(() => {
      running = false;
      if (wantRooms && !roomRetry) requestRooms();
    });
  }

  function deferRooms(delay: number) {
    if (closed || roomRetry) return;
    publish({ subscriptionError: true });
    roomRetry = setTimeout(() => {
      roomRetry = undefined;
      requestRooms();
    }, delay);
  }

  async function reconcile() {
    const connection = epoch;
    while (!closed && connection === epoch && socket.connected) {
      wantRooms = false;
      for (const id of view.devices.keys()) {
        if (!demand.has(id) && !joined.has(id)) setDevice(id);
      }
      const target = [...demand.keys()].filter((id) => !view.devices.get(id)?.removed).slice(0, 16);
      const remove = [...joined].find((id) => !target.includes(id));
      const add = target.find((id) => !joined.has(id));
      const id = remove ?? add;
      if (!id) {
        if (view.subscriptionError) publish({ subscriptionError: false });
        return;
      }
      try {
        const result = await socket.timeout(6000).emitWithAck(remove ? "device:unsubscribe" : "device:subscribe", { deviceId: id });
        if (closed || connection !== epoch) return;
        if (result.ok) {
          if (remove) {
            joined.delete(id);
            if (view.devices.has(id)) setDevice(id);
          } else joined.add(id);
        } else if (result.status === 404) {
          joined.delete(id);
          if (demand.has(id)) setDevice(id, removedDevice());
        } else if (result.status === 401) {
          socket.disconnect();
          schedule(true);
          return;
        } else {
          deferRooms(result.status === 429 ? 10_000 : 2000);
          return;
        }
      } catch {
        if (!closed && connection === epoch && socket.connected) {
          // A timed-out subscribe might already have joined. Reconnect to reset room ownership.
          socket.disconnect();
          schedule();
        }
        return;
      }
    }
  }

  reconcileRooms = requestRooms;
  socket.on("connect", () => {
    attempts = 0;
    publish({ connection: "online", sync: view.sync + 1 });
    requestRooms();
  });
  socket.on("disconnect", (reason) => {
    if (closed) return;
    epoch++;
    joined.clear();
    clearTimeout(roomRetry);
    roomRetry = undefined;
    publish({ connection: "reconnecting", subscriptionError: false,
      devices: new Map([...view.devices].filter(([, device]) => device.removed)) });
    if (reason !== "io client disconnect") {
      attempts = Math.max(1, attempts);
      schedule(reason === "io server disconnect");
    }
  });
  socket.on("connect_error", (error: Error & { data?: { status?: number } }) => {
    schedule(error.data?.status === 401);
  });
  socket.on("device:unsubscribe", ({ deviceId }) => {
    joined.delete(deviceId);
    if (demand.has(deviceId)) setDevice(deviceId, removedDevice());
    requestRooms();
  });
  for (const event of eventNames) {
    socket.on(event, (packet: IchiEnvelope<IchiRealtimeEvents[typeof event]>) => {
      if (!demand.has(packet.deviceId)) return;
      const old = view.devices.get(packet.deviceId);
      const next = applyIchiEvent(old, { ...packet, event } as IchiEvent);
      if (old !== next) setDevice(packet.deviceId, next, event === "device:datastream");
      if (next?.removed) {
        joined.delete(packet.deviceId);
        requestRooms();
      }
    });
  }

  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(reconnect);
    clearTimeout(roomRetry);
    socket.removeAllListeners();
    socket.disconnect();
    reconcileRooms = undefined;
    closeRealtime = undefined;
    publish({ ...initial, sync: view.sync });
  }
  closeRealtime = stop;
  schedule();
  return stop;
}
