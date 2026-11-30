"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { ExtensionId } from "@/core/extensions/catalog";

interface Preferences {
  extensions: ExtensionId[];
  reduceMotion: boolean;
  toggleExtension: (id: ExtensionId) => void;
  setReduceMotion: (reduceMotion: boolean) => void;
}

export const useStudioPreferences = create<Preferences>()(persist(
  (set) => ({
    extensions: [], reduceMotion: false,
    toggleExtension: (id) => set(({ extensions }) => ({ extensions: extensions.includes(id) ? extensions.filter((item) => item !== id) : [...extensions, id] })),
    setReduceMotion: (reduceMotion) => set({ reduceMotion }),
  }),
  { name: "kido-studio-preferences", skipHydration: true },
));
