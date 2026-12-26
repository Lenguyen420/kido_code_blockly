import { Droplets, Power, Thermometer } from "lucide-react";
import type { Channel } from "@/types/studio";

export function DeviceIllustration({ name, value, defaultLamp = false }: { name: string; value?: boolean; defaultLamp?: boolean }) {
  const weather = /dht|nhiệt|độ ẩm|weather|temperature|humidity/i.test(name);
  const lamp = /đèn|\bled\b|lamp|light/i.test(name) || (defaultLamp && !weather);
  if (!lamp && !weather) return null;
  return <span className="iot-illustration" data-lit={value === true} aria-hidden>
    {lamp ? <span className="iot-bulb"><span className="iot-filament" /></span> : <><Thermometer /><Droplets /></>}
  </span>;
}

export function ToggleControl({ channel, title, busy, online, onChange }: {
  channel: Extract<Channel, { type: "boolean" }>;
  title: string; busy: boolean; online: boolean; onChange: (value: boolean) => void;
}) {
  const value = channel.reported ? channel.value : undefined;
  return <div className="iot-toggle-panel">
    <DeviceIllustration name={title + " " + channel.name} value={value} defaultLamp />
    <div className="min-w-0 flex-1">
      <p className="mb-2 text-sm font-bold" aria-live="polite">
        {busy ? "Đang chờ xác nhận…" : value === undefined ? "Chưa có dữ liệu" : value ? "Đang bật" : "Đang tắt"}
      </p>
      <button type="button" role="switch" aria-label={title} aria-checked={value ?? "mixed"} disabled={busy || !online}
        className="iot-toggle" onClick={() => onChange(!value)}>
        <Power aria-hidden />{value ? "Tắt" : "Bật"}<span aria-hidden className="iot-track" />
      </button>
    </div>
  </div>;
}
