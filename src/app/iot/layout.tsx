import type { ReactNode } from "react";
import { GuestIoT } from "@/components/iot/guest-iot";
import "./iot.css";

export default function IoTLayout({ children }: { children: ReactNode }) {
  return <div className="iot-shell min-w-0 space-y-5 sm:space-y-6">
    <GuestIoT enabled={Boolean(process.env.ICHI_IOT_BACKEND_URL)}
      realtimePath={process.env.ICHI_IOT_REALTIME_PATH || "/api/ichi-iot/socket.io"}>{children}</GuestIoT>
  </div>;
}
