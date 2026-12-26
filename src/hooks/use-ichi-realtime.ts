"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ichiRealtimeInitial, ichiRealtimeSnapshot, observeIchiRealtime, watchIchiDevices } from "@/services/ichi-realtime";

const unsubscribe = () => () => {};

export function useIchiRealtime(enabled: boolean) {
  return useSyncExternalStore(enabled ? observeIchiRealtime : unsubscribe,
    enabled ? ichiRealtimeSnapshot : ichiRealtimeInitial, ichiRealtimeInitial);
}

export function useIchiDevices(enabled: boolean, deviceIds: string[]) {
  const key = enabled ? Array.from(new Set(deviceIds)).sort().join(",") : "";
  useEffect(() => {
    if (key) return watchIchiDevices(key.split(","));
  }, [key]);
  return useIchiRealtime(enabled).devices;
}
