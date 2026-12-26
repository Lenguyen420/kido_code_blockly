import { describe, expect, it, vi } from "vitest";
import type { IchiLiveDevice } from "@/core/iot/ichi-realtime-state";
import type { IchiReading } from "@/core/iot/ichi-types";
import { filterTelemetry, nextTelemetryCursor, parseTelemetryFilters, telemetryChartPoints } from "@/core/iot/telemetry-history";
import { ichiTelemetry, mergeIchiTelemetry, readIchiTelemetryPage } from "@/services/ichi-repository";
import type { Telemetry } from "@/types/studio";

const time = (second: number) => new Date(second * 1000).toISOString();
const sample = (id: string, at: number, channelId = "V0"): Telemetry => ({
  id, deviceId: "board", channelId, timestamp: time(at), value: at,
});
const reading = (messageId: string, at: number, virtualPin = "V0"): IchiReading => ({
  messageId, deviceId: "board", virtualPin, timestamp: time(at), receivedAt: time(at), deviceTimestamp: null, value: at,
});

describe("Ichi Datastream history", () => {
  it("validates and converts local dates, then applies the same inclusive pin and time filters to realtime", () => {
    const filters = parseTelemetryFilters("V0", "2026-12-22T09:00", "2026-12-22T10:00");
    expect(filters.from).toBe(new Date("2026-12-22T09:00").toISOString());
    expect(() => parseTelemetryFilters("", "2026-12-22T10:00", "2026-12-22T09:00")).toThrow();
    expect(() => parseTelemetryFilters("", "invalid", "")).toThrow();
    expect(filterTelemetry([sample("a", 1), sample("b", 2), sample("c", 3), sample("d", 2, "V1"), sample("e", 4)],
      { virtualPin: "V0", from: time(2), to: time(3) }).map((item) => item.id)).toEqual(["b", "c"]);
  });

  it("advances the inclusive cursor across timestamp ties and restarts the offset at the next timestamp", () => {
    const first = nextTelemetryCursor([sample("a", 9), sample("b", 8), sample("c", 8)], true);
    expect(first).toEqual({ to: time(8), offset: 2 });
    const second = nextTelemetryCursor([sample("d", 8), sample("e", 8)], true, first);
    expect(second).toEqual({ to: time(8), offset: 4 });
    expect(nextTelemetryCursor([sample("f", 8), sample("g", 7)], true, second)).toEqual({ to: time(7), offset: 1 });
    expect(nextTelemetryCursor([sample("z", 5)], false, second)).toBeUndefined();
  });

  it("deduplicates overlapping REST pages and realtime by pin while keeping old and out-of-order readings", async () => {
    const filters = { virtualPin: "V0", to: time(8), offset: 1, limit: 35 };
    const backend = vi.spyOn(ichiTelemetry, "history").mockResolvedValue({
      data: [reading("batch", 8), reading("old", 3)], pagination: { hasMore: true, limit: 35, offset: 1 },
    });
    try {
      const page = await readIchiTelemetryPage("board", filters);
      expect(backend).toHaveBeenCalledWith("board", filters);
      expect(page.pagination.hasMore).toBe(true);
      const live: IchiLiveDevice = { streamId: "stream", revision: 2, states: new Map(), commands: new Map(),
        readings: [reading("new", 10), reading("batch", 8), reading("batch", 8, "V1"), reading("late", 6)] };
      const merged = mergeIchiTelemetry([...page.data, ...page.data], [live], Infinity);
      expect(merged.map((row) => row.id)).toEqual(["old:V0", "late:V0", "batch:V0", "batch:V1", "new:V0"]);
      expect(filterTelemetry(merged, filters).map((row) => row.id)).toEqual(["old:V0", "late:V0", "batch:V0"]);
    } finally { backend.mockRestore(); }
  });

  it("keeps only numeric chart points and sorts them by the full timestamp", () => {
    expect(telemetryChartPoints([sample("next-day", 86401), { ...sample("flag", 8), value: true }, sample("today", 1)]))
      .toEqual([{ time: 1000, value: 1 }, { time: 86401000, value: 86401 }]);
  });
});
