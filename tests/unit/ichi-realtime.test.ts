import { describe, expect, it } from "vitest";
import { applyIchiEvent, latestCommand, mergeReadings, readingKey } from "@/core/iot/ichi-realtime-state";
import type { IchiCommand, IchiEvent, IchiReading } from "@/core/iot/ichi-types";

const time = (second: number) => new Date(second * 1000).toISOString();
const row = (messageId: string, tick: number, value: number): IchiReading => ({
  deviceId: "board", virtualPin: "V0", messageId, timestamp: time(tick), receivedAt: time(tick + 5),
  deviceTimestamp: null, value,
});
const command: IchiCommand = {
  commandId: "command", deviceId: "board", virtualPin: "V2", status: "pending",
  value: true, createdAt: time(1), expiresAt: time(30), updatedAt: time(1), attempts: 0,
};
const snapshot = { event: "device:snapshot", streamId: "first", revision: 4, deviceId: "board", data: {
  status: { deviceId: "board", status: "online", lastSeen: time(2) }, states: [row("new", 4, 33)], commands: [command],
} } satisfies IchiEvent;

describe("Ichi realtime state", () => {
  it("updates the MQTT policy while offline and waits for new presence before showing online", () => {
    const initial = applyIchiEvent(undefined, snapshot);
    const pause = { ...snapshot, event: "device:status", revision: 5,
      data: { status: "offline", lastSeen: time(2), reason: "mqtt-paused", mqttPaused: true } } satisfies IchiEvent;
    const blocked = applyIchiEvent(initial, pause);
    expect(blocked?.status).toMatchObject({ status: "offline", mqttPaused: true });
    const allowed = applyIchiEvent(blocked, { ...pause, revision: 6, data: { ...pause.data, reason: "mqtt-resumed", mqttPaused: false } });
    expect(allowed?.status).toMatchObject({ status: "offline", mqttPaused: false });
    expect(applyIchiEvent(allowed, pause)).toBe(allowed);
  });

  it("requires a snapshot and discards duplicate, stale and other-stream frames", () => {
    const changed = { ...snapshot, event: "device:status", revision: 6,
      data: { status: "offline", lastSeen: time(5), reason: "offline" } } satisfies IchiEvent;
    expect(applyIchiEvent(undefined, changed)).toBeUndefined();
    const current = applyIchiEvent(applyIchiEvent(undefined, snapshot), changed);
    expect(current?.status?.status).toBe("offline");
    expect(applyIchiEvent(current, changed)).toBe(current);
    expect(applyIchiEvent(current, { ...changed, revision: 5 })).toBe(current);
    expect(applyIchiEvent(current, { ...changed, revision: 7, streamId: "old" })).toBe(current);
    expect(applyIchiEvent(current, snapshot)).toBe(current);
    expect(applyIchiEvent(undefined, { ...snapshot, streamId: "second", revision: 0 })?.streamId).toBe("second");
  });

  it("keeps late telemetry in sorted history without overwriting current state", () => {
    const reading = row("late", 2, 15);
    const { value, virtualPin, ...metadata } = reading;
    const telemetry = { ...snapshot, event: "device:telemetry", revision: 6,
      data: { ...metadata, values: [{ value, virtualPin }] } } satisfies IchiEvent;
    const initial = applyIchiEvent(undefined, snapshot);
    const current = applyIchiEvent(initial, telemetry);
    expect(current?.states.get("V0")?.value).toBe(33);
    expect(current?.readings).toEqual([reading]);
    expect(applyIchiEvent(current, { ...telemetry, revision: 7 })?.readings).toEqual([reading]);
    expect(mergeReadings([row("new", 4, 33), reading], [reading], readingKey, 5).map((item) => item.messageId))
      .toEqual(["late", "new"]);
    const olderState = applyIchiEvent(current, { ...snapshot, event: "device:state", revision: 8, data: { states: [reading] } });
    expect(olderState?.states.get("V0")?.value).toBe(33);
    const cleared = applyIchiEvent(olderState, { ...snapshot, event: "device:state", revision: 9, data: { states: [], removedPins: ["V0"] } });
    expect(cleared?.states.has("V0")).toBe(false);
  });

  it("keeps the execution ACK when a delayed command update arrives and clears deleted devices", () => {
    const confirmed = { ...command, status: "acknowledged", updatedAt: time(3), actualValue: true } as const;
    expect(latestCommand(confirmed, { ...command, status: "sent", updatedAt: time(5) })).toBe(confirmed);
    const ack = applyIchiEvent(applyIchiEvent(undefined, snapshot),
      { ...snapshot, event: "device:ack", revision: 6, data: confirmed });
    expect(ack?.commands.get("command")?.status).toBe("acknowledged");
    const removed = applyIchiEvent(ack, { ...snapshot, event: "device:deleted", revision: 7, data: {} });
    expect(removed?.removed).toBe(true);
    expect(removed?.commands.size).toBe(0);
    expect(applyIchiEvent(removed, snapshot)).toBe(removed);
  });
});
