"use client";

import { Maximize, Minimize } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

function subscribe(listener: () => void) {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
}

function getFullscreen() { return Boolean(document.fullscreenElement); }
function serverSnapshot() { return false; }

export function FullscreenButton({ className }: { className?: string }) {
  const fullscreen = useSyncExternalStore(subscribe, getFullscreen, serverSnapshot);
  const supported = useSyncExternalStore(subscribe, () => document.fullscreenEnabled, serverSnapshot);
  const [error, setError] = useState("");
  useEffect(() => () => {
    if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
  }, []);
  if (!supported) return null;
  const label = fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình";

  return <>
    <Button type="button" variant={className ? "ghost" : "outline"} className={className} size="icon" aria-label={label} title={label} onClick={async () => {
      setError("");
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { setError("Không thể chuyển chế độ toàn màn hình."); }
    }}>
      {fullscreen ? <Minimize /> : <Maximize />}
    </Button>
    {error && <span className="sr-only" role="status">{error}</span>}
  </>;
}
