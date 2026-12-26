"use client";

import { Fragment, createContext, useContext, useEffect, useState } from "react";
import { Radio, Server } from "lucide-react";

import { Feedback } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { ichiHealth, onIchiSessionInvalidated, startIchiGuest } from "@/services/ichi-api";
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
    if (!real) return;
    return onIchiSessionInvalidated(() => {
      setGuestId("");
      setError("Phiên kết nối đã thay đổi. Tải lại trang để tiếp tục.");
    });
  }, [real]);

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
    startIchiGuest().then(
      (session) => { if (active) setGuestId(session.guestId); },
      (failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : "Không thể mở phiên IoT."); },
    );
    return () => { active = false; };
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
