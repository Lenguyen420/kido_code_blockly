"use client";

import { Button } from "@/components/ui/button";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { useSimulator } from "@/hooks/use-simulator";
import { boardProfiles } from "@/core/boards/profiles";
import type { BoardId } from "@/types/studio";

type Simulator = ReturnType<typeof useSimulator>;

export function SimulationControls({ simulator, onRun }: { simulator: Simulator; onRun: () => void }) {
  return <div className="flex flex-wrap gap-2">
    <Button onClick={onRun} disabled={simulator.running}><Play /> Chạy khối</Button>
    <Button variant="outline" onClick={simulator.stop} disabled={!simulator.running}><Pause /> Dừng</Button>
    <Button variant="outline" onClick={simulator.reset}><RotateCcw /> Đặt lại</Button>
  </div>;
}

export function SimulatorPanel({ simulator, board }: { simulator: Simulator; board: BoardId }) {
  if (board === "yolobit-rover") return <section className="space-y-2 p-4" aria-label="Mạch mô phỏng">
    <h2 className="font-bold">Mô phỏng Rover</h2>
    <p className="text-sm text-muted-foreground">Thao tác điều khiển hiển thị trong nhật ký. Đọc cảm biến cần Rover thật.</p>
  </section>;
  const lit = Boolean(simulator.pins[2]);
  return <section className="space-y-4 px-4 py-5" aria-label="Mạch mô phỏng">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="font-bold">Mô phỏng</h2>
      <span className="text-sm text-muted-foreground">{simulator.running ? "Đang chạy" : "Đã dừng"}</span>
    </div>
    <svg role="img" aria-label={boardProfiles[board].label + " và LED ngoài ảo"} viewBox="0 0 280 180" className="w-full rounded-xl bg-[#0b1831]">
      <rect x="29" y="35" width="121" height="110" rx="12" fill="#142b57" stroke="#7198e6" strokeWidth="2"/>
      <rect x="67" y="63" width="48" height="47" rx="5" fill="#0c1935" stroke="#4b72c9"/>
      <path d="M39 59h14m-14 13h14m-14 13h14m-14 13h14m-14 13h14m-14 13h14m70-65h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16m-16 13h16" stroke="#9db8e5" strokeWidth="3"/>
      <path d="M140 85h60v-19m-60 58h87V66" fill="none" stroke="#89aef4" strokeWidth="2"/>
      <path d="M193 62h41v-8a20.5 20.5 0 0 0-41 0z" fill={lit ? "#70ffaf" : "#2a5361"} stroke={lit ? "#c5ffdf" : "#5d92a1"} strokeWidth="2"/>
      <rect x="21" y="73" width="13" height="30" rx="3" fill="#8fa9cc"/>
      <text fill="#eff6ff" x="78" y="91" fontSize="10" fontWeight="bold">ESP32</text>
      <text fill="#bccee9" x="193" y="147" fontSize="13">GPIO2</text>
    </svg>
    <p className="text-sm font-semibold" data-testid="virtual-led" data-state={lit ? "on" : "off"}>LED ngoài ảo GPIO2 · {lit ? "Bật" : "Tắt"}</p>
    <label className="grid gap-2 text-sm">Ánh sáng ảo · {simulator.light}%
      <input className="w-full accent-primary" type="range" min={0} max={100} value={simulator.light} onChange={(event) => simulator.setVirtualLight(event.currentTarget.valueAsNumber)}/>
    </label>
    <p className="text-xs leading-5 text-muted-foreground">Tín hiệu mô phỏng chỉ dùng cho mạch ảo. Chưa hỗ trợ kết nối thiết bị thật.</p>
  </section>;
}

export function SimulationConsole({ logs }: { logs: string[] }) {
  return <section className="border-t border-border p-4" aria-labelledby="console-title">
    <h2 id="console-title" className="mb-2 text-sm font-semibold">Nhật ký mô phỏng</h2>
    <div className="max-h-40 min-h-20 overflow-auto rounded-lg bg-[#0b1831] p-3 font-mono text-sm text-slate-200">
      {logs.length ? logs.slice().reverse().map((line, index) => <p className="break-words" key={index}>{line}</p>) : <p>Chưa có nhật ký.</p>}
    </div>
  </section>;
}
