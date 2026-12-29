"use client";

import { Fragment, createContext, useContext, useEffect, useState } from "react";
import { Radio, Server } from "lucide-react";

import { Feedback } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { getIchiGuest, ichiHealth, IchiError, onIchiSessionInvalidated, startIchiGuest } from "@/services/ichi-api";
import { startIchiRealtime } from "@/services/ichi-realtime";
import { useIchiRealtime } from "@/hooks/use-ichi-realtime";
import { IoTNavigation } from "./iot-navigation";

const RealIoT = createContext(false);
export const useRealIoT = () => useContext(RealIoT);

const socketLabels = {
  idle: "Chờ", connecting: "Đang kết nối", online: "Đã kết nối",
  reconnecting: "Đang kết nối lại", unauthorized: "Phiên hết hạn",
};

export function GuestIoT({ enabled, realtimePath, children }: { enabled: boolean; realtimePath: string; children: React.ReactNode }) {
  const real = enabled;
  const [guestId, setGuestId] = useState("");
  const [error, setError] = useState("");
  const [api, setApi] = useState<"checking" | "online" | "unavailable">("checking");
  const { connection, subscriptionError } = useIchiRealtime(real);

  useEffect(() => {
    if (real && guestId) return startIchiRealtime(guestId, realtimePath);
  }, [real, guestId, realtimePath]);

  useEffect(() => {
    if (!real) return;
    let active = true;
    const check = async () => {
      try {
        const health = await ichiHealth();
        if (active) setApi(health.status === "ok" ? "online" : "unavailable");
      } catch {
        if (active) setApi("unavailable");
      }
    };
    void check();
    const timer = setInterval(check, connection === "online" ? 30_000 : 8000);
    return () => { active = false; clearInterval(timer); };
  }, [real, connection]);

  useEffect(() => {
    if (!real) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;
    async function connect() {
      if (!active || stopped) return;
      clearTimeout(retry);
      try {
        const session = await startIchiGuest();
        if (!active || stopped) return;
        attempts = 0;
        setError("");
        setGuestId(session.guestId);
      } catch (failure) {
        if (!active || stopped) return;
        if (failure instanceof IchiError && [0, 408, 429, 502, 503, 504].includes(failure.status)) {
          setError("Đang kết nối lại Ichi IoT…");
          const delay = failure.status === 429 ? 60_000 : Math.min(30_000, 1000 * 2 ** attempts++);
          retry = setTimeout(connect, delay);
        } else {
          setError(failure instanceof Error ? failure.message : "Không thể mở phiên IoT.");
        }
      }
    }
    const unsubscribe = onIchiSessionInvalidated((resume) => {
      clearTimeout(retry);
      setGuestId("");
      stopped = !resume;
      setError(resume ? "" : "Phiên khách đã kết thúc.");
      if (resume) void connect();
    });
    const wake = () => {
      if (document.visibilityState === "visible" && !getIchiGuest()) void connect();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    void connect();
    return () => {
      active = false;
      clearTimeout(retry);
      unsubscribe();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [real]);

  return <RealIoT.Provider value={real}>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-2 sm:px-3">
      <IoTNavigation />
      {enabled && <div role="status" aria-label="Trạng thái Ichi IoT" className="flex flex-wrap gap-2 px-2 text-xs font-medium">
        <span className="iot-connection" data-ready={api === "online"}><Server aria-hidden />API · {api === "online" ? "Hoạt động" : api === "checking" ? "Đang kiểm tra" : "Gián đoạn"}</span>
        <span className="iot-connection" data-ready={connection === "online" && !subscriptionError}><Radio aria-hidden />Realtime · {subscriptionError && connection === "online" ? "Đang đồng bộ lại" : socketLabels[connection]}</span>
      </div>}
    </div>
    {!enabled ? <Feedback error message="Dịch vụ Ichi IoT chưa được cấu hình." /> :
      error ? <Feedback error message={error} /> : guestId ? <Fragment key={guestId}>{children}</Fragment> : <LoadingState />}
  </RealIoT.Provider>;
}
