"use client";

import { useEffect } from "react";
import { useStudioPreferences } from "@/stores/studio-preferences";
import { watchIoTCrossTab } from "@/stores/iot-state";
import { localIoT } from "@/services/local-iot-transport";

export function SessionEffects() {
  const reduceMotion = useStudioPreferences((state) => state.reduceMotion);
  useEffect(() => {
    void useStudioPreferences.persist.rehydrate();
    void localIoT.stopRobot().catch(() => {});
    const close = () => { void localIoT.disconnect().catch(() => {}); };
    const stopWatching = watchIoTCrossTab();
    window.addEventListener("pagehide", close);
    return () => { stopWatching?.(); window.removeEventListener("pagehide", close); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("studio-reduce-motion", reduceMotion);
  }, [reduceMotion]);
  return null;
}
