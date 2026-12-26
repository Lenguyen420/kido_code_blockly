import type { Telemetry } from "@/types/studio";

export type TelemetryFilters = { virtualPin?: string; from?: string; to?: string };
export type TelemetryCursor = { to: string; offset: number };

export function parseTelemetryFilters(virtualPin: string, start: string, end: string): TelemetryFilters {
  const from = start ? new Date(start) : undefined;
  const to = end ? new Date(end) : undefined;
  if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime()))) {
    throw new Error("Ngày giờ không hợp lệ.");
  }
  if (from && to && from > to) throw new Error("Thời điểm bắt đầu phải trước hoặc bằng thời điểm kết thúc.");
  return { virtualPin: virtualPin || undefined, from: from?.toISOString(), to: to?.toISOString() };
}

export function filterTelemetry(rows: Telemetry[], { virtualPin, from, to }: TelemetryFilters) {
  return rows.filter((row) => (!virtualPin || row.channelId === virtualPin) &&
    (!from || row.timestamp >= from) && (!to || row.timestamp <= to));
}

export function nextTelemetryCursor(rows: Telemetry[], hasMore: boolean, previous?: TelemetryCursor): TelemetryCursor | undefined {
  const oldest = rows.at(-1);
  if (!hasMore || !oldest) return undefined;
  // The server's upper time bound is inclusive. Offset only over rows already seen at that timestamp.
  const offset = rows.filter((row) => row.timestamp === oldest.timestamp).length;
  return { to: oldest.timestamp, offset: oldest.timestamp === previous?.to ? previous.offset + offset : offset };
}

export function telemetryChartPoints(rows: Telemetry[]) {
  return rows.flatMap(({ timestamp, value }) => typeof value === "number" ? [{ time: Date.parse(timestamp), value }] : [])
    .sort((a, b) => a.time - b.time);
}
