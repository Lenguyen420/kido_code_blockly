"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStudioTheme } from "@/hooks/use-studio-theme";

export function ThemeToggle() {
  const { dark, mounted, setTheme } = useStudioTheme();
  const label = dark ? "Bật giao diện sáng" : "Bật giao diện tối";
  return <Button type="button" variant="outline" size="icon" disabled={!mounted} aria-label={label} title={label}
    onClick={() => setTheme(dark ? "light" : "dark")}>
    {dark ? <Sun /> : <Moon />}
  </Button>;
}
