"use client";

import { useEffect } from "react";
import { useIchiRealtime } from "./use-ichi-realtime";
import { useLocalQuery } from "./use-local-query";
import { useIoTState } from "@/stores/iot-state";

export function useIoTQuery<T>(load: () => Promise<T>, live = false) {
  const revision = useIoTState((state) => state.revision);
  const { connection, sync, subscriptionError } = useIchiRealtime(live);
  const query = useLocalQuery(load, revision + sync);
  const { reload } = query;
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, connection === "online" && !subscriptionError ? 30_000 : 8000);
    return () => clearInterval(timer);
  }, [live, reload, connection, subscriptionError]);
  return query;
}
