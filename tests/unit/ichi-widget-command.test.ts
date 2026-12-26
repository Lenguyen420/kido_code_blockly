import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IchiCommand } from "@/core/iot/ichi-types";
import { IchiError } from "@/services/ichi-api";
import { applyIchiCommand, type IchiLiveDevice } from "@/core/iot/ichi-realtime-state";
import { ichiCommands, IchiCommandTimeout, sendIchiCommand } from "@/services/ichi-repository";

const live = vi.hoisted(() => ({ inspect: undefined as (() => void) | undefined, command: undefined as IchiCommand | undefined,
  unsubscribe: vi.fn(), merge: vi.fn() }));
vi.mock("@/services/ichi-api", async (original) => ({ ...await original<typeof import("@/services/ichi-api")>(),
  getIchiGuest: () => ({ guestId: "guest" }) }));
vi.mock("@/services/ichi-realtime", () => ({
  ichiRealtimeSnapshot: () => ({ devices: new Map([["board", { commands: new Map([["command", live.command]]) }]]) }),
  observeIchiRealtime: (inspect: () => void) => { live.inspect = inspect; return live.unsubscribe; },
  mergeIchiCommandResponse: live.merge,
}));

const time = (seconds: number) => new Date(seconds * 1000).toISOString();
const pending: IchiCommand = { commandId: "command", deviceId: "board", virtualPin: "V0", status: "pending",
  createdAt: time(1), updatedAt: time(1), expiresAt: time(13), value: true, attempts: 0 };
const confirmed: IchiCommand = { ...pending, status: "acknowledged", actualValue: false,
  acknowledgedAt: time(3), updatedAt: time(3) };

describe("Widget command", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    live.command = undefined;
    live.inspect = undefined;
    live.unsubscribe.mockClear();
    live.merge.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("blocks a duplicate POST and accepts realtime ACK while the REST check is in flight", async () => {
    const post = vi.spyOn(ichiCommands, "send").mockResolvedValue(pending);
    const get = vi.spyOn(ichiCommands, "get").mockReturnValue(new Promise(() => {}));
    const result = sendIchiCommand("board", "V0", true);
    await expect(sendIchiCommand("board", "V0", false)).rejects.toMatchObject({ status: 409 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(get).toHaveBeenCalledOnce();
    live.command = confirmed;
    live.inspect?.();
    await expect(result).resolves.toMatchObject({ status: "ack", reportedValue: false });
    expect(post).toHaveBeenCalledOnce();
    expect(live.unsubscribe).toHaveBeenCalledOnce();
  });

  it.each(["failed", "expired"] as const)("returns the backend %s result through REST fallback", async (status) => {
    vi.spyOn(ichiCommands, "send").mockResolvedValue(pending);
    const terminal = { ...pending, status, error: "Device rejected the request" };
    vi.spyOn(ichiCommands, "get").mockResolvedValue(terminal);
    const result = sendIchiCommand("board", "V0", true);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(result).resolves.toMatchObject({ status });
    expect(live.merge).toHaveBeenCalledWith(terminal);
  });

  it("uses the actual value when REST confirms the ACK before realtime", async () => {
    vi.spyOn(ichiCommands, "send").mockResolvedValue(pending);
    vi.spyOn(ichiCommands, "get").mockResolvedValue(confirmed);
    const result = sendIchiCommand("board", "V0", true);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toMatchObject({ status: "ack", reportedValue: false });
    expect(live.merge).toHaveBeenCalledWith(confirmed);
    expect(live.unsubscribe).toHaveBeenCalledOnce();
  });

  it("enforces the ACK deadline even if REST has not replied", async () => {
    const post = vi.spyOn(ichiCommands, "send").mockResolvedValue(pending);
    vi.spyOn(ichiCommands, "get").mockReturnValue(new Promise(() => {}));
    const result = expect(sendIchiCommand("board", "V0", true)).rejects.toBeInstanceOf(IchiCommandTimeout);
    await vi.advanceTimersByTimeAsync(14_000);
    await result;
    expect(post).toHaveBeenCalledOnce();
    expect(live.unsubscribe).toHaveBeenCalledOnce();
  });

  it("holds the pin after an ambiguous POST timeout without automatically resending", async () => {
    const post = vi.spyOn(ichiCommands, "send").mockRejectedValueOnce(new IchiError(408, "Request timed out"));
    await expect(sendIchiCommand("board", "V0", true)).rejects.toBeInstanceOf(IchiCommandTimeout);
    await expect(sendIchiCommand("board", "V0", true)).rejects.toMatchObject({ status: 409 });
    await vi.advanceTimersByTimeAsync(14_000);
    expect(post).toHaveBeenCalledOnce();
    post.mockResolvedValue(confirmed);
    await expect(sendIchiCommand("board", "V0", true)).resolves.toMatchObject({ status: "ack" });
  });

  it("uses the actual ACK value without replacing newer DeviceState or restoring a cleared reading", () => {
    const device: IchiLiveDevice = { streamId: "stream", revision: 1, commands: new Map(), states: new Map(), readings: [] };
    expect(applyIchiCommand(device, { ...pending, status: "failed" }).states.size).toBe(0);
    const acknowledged = applyIchiCommand(device, confirmed);
    const ackState = acknowledged.states.get("V0")!;
    expect(ackState).toMatchObject({ value: false, timestamp: confirmed.acknowledgedAt });
    const newer = { ...ackState, value: true, timestamp: time(4) };
    expect(applyIchiCommand({ ...device, states: new Map([["V0", newer]]) }, confirmed).states.get("V0")).toBe(newer);
    expect(applyIchiCommand({ ...acknowledged, states: new Map() }, confirmed).states.size).toBe(0);
  });
});
