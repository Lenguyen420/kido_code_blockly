"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import type { ThemeMode } from "@/types/theme";

const subscribe = () => () => {};

export function useStudioTheme() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const { theme, resolvedTheme, setTheme } = useTheme();

  return {
    mounted,
    theme: mounted ? theme : undefined,
    dark: mounted && resolvedTheme === "dark",
    setTheme: (mode: ThemeMode) => setTheme(mode),
  };
}
