"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { ExtensionId } from "@/core/extensions/catalog";
import { setExtensionInstalled, type CatalogId } from "@/core/extensions/manager";
import type { BoardId } from "@/types/studio";

interface Preferences {
  extensions: ExtensionId[];
  reduceMotion: boolean;
  setExtension: (id: CatalogId, installed: boolean, board?: BoardId) => void;
  setReduceMotion: (reduceMotion: boolean) => void;
}

export const useStudioPreferences = create<Preferences>()(persist(
  (set) => ({
    extensions: [], reduceMotion: false,
    setExtension: (id, installed, board) => set(({ extensions }) => ({
      extensions: setExtensionInstalled(extensions, id, installed, board),
    })),
    setReduceMotion: (reduceMotion) => set({ reduceMotion }),
  }),
  { name: "kido-studio-preferences", skipHydration: true },
));
