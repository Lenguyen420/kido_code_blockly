"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { telemetryChartPoints } from "@/core/iot/telemetry-history";
import type { Telemetry } from "@/types/studio";

export function TelemetryChart({ samples, title, name, unit, height = "h-24" }: {
  samples: Telemetry[]; title: string; name: string; unit?: string; height?: string;
}) {
  const points = telemetryChartPoints(samples);
  if (!points.length) return <p className="text-sm text-muted-foreground">Chưa có dữ liệu số.</p>;
  return <div className={`${height} min-w-0 rounded-lg bg-muted/40 p-1`} aria-label={"Biểu đồ " + title}>
    <ResponsiveContainer width="100%" height="100%" minWidth={1}>
      <LineChart data={points}>
        <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} hide />
        <YAxis hide domain={["auto", "auto"]} />
        <Tooltip labelFormatter={(time) => new Date(Number(time)).toLocaleString("vi-VN")} />
        <Line dataKey="value" name={name} unit={unit} stroke="var(--iot-accent, var(--primary))" strokeWidth={2} dot isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}
