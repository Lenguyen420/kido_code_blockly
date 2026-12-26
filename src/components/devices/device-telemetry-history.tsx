"use client";

import { useCallback, useState, type FormEvent } from "react";
import { TelemetryChart } from "@/components/iot/telemetry-chart";
import { VirtualPinSelect } from "@/components/iot/virtual-pin-select";
import { LoadingState } from "@/components/layout/loading-state";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass, panelClass } from "@/components/ui/studio-ui";
import type { IchiLiveDevice } from "@/core/iot/ichi-realtime-state";
import { filterTelemetry, nextTelemetryCursor, parseTelemetryFilters, type TelemetryCursor, type TelemetryFilters } from "@/core/iot/telemetry-history";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { mergeIchiTelemetry, readIchiTelemetryPage } from "@/services/ichi-repository";
import type { Device, Telemetry } from "@/types/studio";

const pageSize = 35;

export function DeviceTelemetryHistory({ device, live }: { device: Device; live?: IchiLiveDevice }) {
  const [filters, setFilters] = useState<TelemetryFilters>({});
  const [error, setError] = useState("");
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      setFilters(parseTelemetryFilters(String(data.get("pin") ?? ""), String(data.get("from") ?? ""), String(data.get("to") ?? "")));
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể áp dụng bộ lọc.");
    }
  }

  return <section className={panelClass + " min-w-0 space-y-3"}>
    <h2 className="text-lg font-bold">Dữ liệu nhận</h2>
    <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={apply}>
      <label className={labelClass}>Virtual Pin<VirtualPinSelect channels={device.channels} real allLabel="Tất cả kênh" name="pin" className={fieldClass} /></label>
      <label className={labelClass}>Từ thời điểm<input type="datetime-local" name="from" className={fieldClass} /></label>
      <label className={labelClass}>Đến thời điểm<input type="datetime-local" name="to" className={fieldClass} /></label>
      <Button type="submit" variant="outline">Lọc dữ liệu</Button>
    </form>
    <Feedback message={error} error />
    <TelemetryResults key={JSON.stringify(filters)} device={device} live={live} filters={filters} />
  </section>;
}

function TelemetryResults({ device, live, filters }: { device: Device; live?: IchiLiveDevice; filters: TelemetryFilters }) {
  const id = device.id;
  const load = useCallback(() => readIchiTelemetryPage(id, { ...filters, limit: pageSize }), [id, filters]);
  const query = useIoTQuery(load, true);
  const [archive, setArchive] = useState<{ data: Telemetry[]; next?: TelemetryCursor }>();
  const [paging, setPaging] = useState(false);
  const [pageError, setPageError] = useState("");
  const first = query.value;
  const next = archive ? archive.next : first && nextTelemetryCursor(first.data, first.pagination.hasMore);
  const rows = filterTelemetry(mergeIchiTelemetry([...(archive?.data ?? []), ...(first?.data ?? [])], [live], Infinity), filters).reverse();
  const channels = new Map(device.channels.map((channel) => [channel.id, channel]));
  const selected = filters.virtualPin && channels.get(filters.virtualPin);

  async function loadMore() {
    if (!next || paging) return;
    setPaging(true);
    setPageError("");
    try {
      const older = await readIchiTelemetryPage(id, { ...filters, ...next, limit: pageSize });
      // Keep the first page present when navigation began, even as the latest page refreshes.
      const data = [...(archive?.data ?? first?.data ?? []), ...older.data];
      setArchive({ data, next: nextTelemetryCursor(older.data, older.pagination.hasMore, next) });
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Không thể tải thêm dữ liệu.");
    } finally { setPaging(false); }
  }

  return <>
    <Feedback message={query.error} error />
    {!first && !query.error && <LoadingState />}
    {(first || rows.length > 0) && selected && selected.type === "number" &&
      <TelemetryChart samples={rows} title={selected.name} name={selected.name} unit={selected.unit} height="h-44" />}
    {first && !filters.virtualPin && device.channels.some((channel) => channel.type === "number") &&
      <p className="text-sm text-muted-foreground">Chọn một kênh kiểu số để xem biểu đồ.</p>}
    {first && !rows.length && <p className="text-sm text-muted-foreground">Không có mẫu dữ liệu phù hợp.</p>}
    {rows.length > 0 && <ul className="max-h-64 space-y-2 overflow-auto">{rows.map((item) =>
      <li className="break-words rounded-lg bg-muted p-2 text-sm" key={item.id}>
        {channels.get(item.channelId)?.name ?? item.channelId} · {typeof item.value === "boolean" ? item.value ? "Bật" : "Tắt" : item.value} ·{" "}
        <time dateTime={item.timestamp}>{new Date(item.timestamp).toLocaleString("vi-VN")}</time>
      </li>)}</ul>}
    <Feedback message={pageError} error />
    {next && <Button variant="outline" disabled={paging} onClick={() => void loadMore()}>{paging ? "Đang tải…" : "Tải thêm dữ liệu cũ"}</Button>}
  </>;
}
