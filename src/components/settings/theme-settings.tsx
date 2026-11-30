"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useStudioTheme } from "@/hooks/use-studio-theme";
import { themeModes } from "@/types/theme";

const themeOptions = {
  light: { label: "Sáng", icon: Sun },
  dark: { label: "Tối", icon: Moon },
  system: { label: "Theo hệ thống", icon: Monitor },
};

export function ThemeSettings() {
  const { theme, mounted, setTheme } = useStudioTheme();

  return (
    <fieldset disabled={!mounted} className="mt-6 flex flex-wrap gap-3">
      <legend className="sr-only">Chọn giao diện</legend>
      {themeModes.map((mode) => {
        const { label, icon: Icon } = themeOptions[mode];
        return (
          <label key={mode} className="relative cursor-pointer">
            <input className="peer sr-only" type="radio" name="appearance" value={mode}
              checked={theme === mode} onChange={() => setTheme(mode)} />
            <span className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold peer-checked:border-primary peer-checked:bg-primary/12 peer-checked:text-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-ring">
              <Icon className="size-4" aria-hidden="true" /> {label}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
