"use client";

import { useLocalQuery } from "./use-local-query";
import { useIoTState } from "@/stores/iot-state";

export function useIoTQuery<T>(load: () => Promise<T>) {
  const revision = useIoTState((state) => state.revision);
  return useLocalQuery(load, revision);
}
