"use client";

import dynamic from "next/dynamic";
import { LoadingState } from "@/components/layout/loading-state";

const Studio = dynamic(() => import("./editor-studio"), {
  ssr: false,
  loading: () => <LoadingState message="Đang mở trình lập trình…" />,
});

export function EditorRoute({ id, iotEnabled, mqttEndpoint }: { id: string; iotEnabled: boolean; mqttEndpoint?: string }) {
  return <Studio key={id} id={id} iotEnabled={iotEnabled} mqttEndpoint={mqttEndpoint} />;
}
