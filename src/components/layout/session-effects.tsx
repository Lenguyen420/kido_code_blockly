"use client";

import { useEffect } from "react";
import { useStudioPreferences } from "@/stores/studio-preferences";
import { watchIoTCrossTab } from "@/stores/iot-state";
import { localIoT } from "@/services/local-iot-transport";
import { studioApiEnabled } from "@/services/studio-api";

export function SessionEffects() {
  const reduceMotion = useStudioPreferences((state) => state.reduceMotion);
  useEffect(() => {
    void useStudioPreferences.persist.rehydrate();
    const stopWatching = watchIoTCrossTab();
    if (studioApiEnabled) return stopWatching;
    void localIoT.stopRobot().catch(() => {});
    const close = () => { void localIoT.disconnect().catch(() => {}); };
    window.addEventListener("pagehide", close);
    return () => { stopWatching?.(); window.removeEventListener("pagehide", close); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("studio-reduce-motion", reduceMotion);
  }, [reduceMotion]);
  return null;
}
