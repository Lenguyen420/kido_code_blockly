"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Feedback, PageTitle, panelClass } from "@/components/ui/studio-ui";
import { LoadingState } from "@/components/layout/loading-state";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { useRobotDrive } from "@/hooks/use-robot-drive";
import { robotId, type RobotDirection } from "@/mocks/devices";
import { deviceRepository } from "@/services/device-repository";
import { sendDemoCommand } from "@/services/local-iot-transport";

const load = () => deviceRepository.get(robotId).then((device) => device ?? null);
const directions = {
  forward: { label: "Tiến", icon: ArrowUp, angle: 0, position: "col-start-2 row-start-1" },
  left: { label: "Rẽ trái", icon: ArrowLeft, angle: -90, position: "col-start-1 row-start-2" },
  right: { label: "Rẽ phải", icon: ArrowRight, angle: 90, position: "col-start-3 row-start-2" },
  backward: { label: "Lùi", icon: ArrowDown, angle: 180, position: "col-start-2 row-start-3" },
};
const movement = Object.keys(directions) as (keyof typeof directions)[];

export function RobotPanel() {
  const query = useIoTQuery(load);
  const robot = query.value;
  const online = robot?.status === "online";
  const motionChannel = robot?.channels.find((item) => item.id === "direction");
  const ready = online && motionChannel?.type === "string" && motionChannel.access !== "read";
  const controller = useRobotDrive(ready);
  const [speed, setSpeed] = useState<number>();
  const [speedStatus, setSpeedStatus] = useState("");
  const [speedBusy, setSpeedBusy] = useState(false);
  if (query.error) return <Feedback message={query.error} error />;
  if (robot === undefined) return <LoadingState />;
  if (!robot) return <PageTitle title="Điều khiển robot" description="Chưa có thiết bị Robot Car mẫu.">
    <Button asChild><Link href="/devices">Mở danh sách thiết bị</Link></Button>
  </PageTitle>;
  const channel = (id: string) => robot.channels.find((item) => item.id === id);
  const raw = channel("direction")?.value;
  const direction: RobotDirection = movement.find((value) => value === raw) ?? "stop";
  const reported = Number(channel("speed")?.value ?? 0);

  return <div className="space-y-5">
    <PageTitle title="Điều khiển robot" description="Robot Car · Thiết bị mô phỏng." />
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={panelClass + " space-y-4"}>
        <h2 className="font-bold">Robot Car · {online ? "Trực tuyến" : "Ngoại tuyến"}</h2>
        <svg viewBox="0 0 300 220" role="img" aria-label="Hướng di chuyển của robot" className="w-full rounded-xl bg-[var(--console)]">
          <path d="M0 55h300M0 110h300M0 165h300M75 0v220M150 0v220M225 0v220" stroke="var(--diagram-board)"/>
          <g transform={"rotate(" + (direction === "stop" ? 0 : directions[direction].angle) + " 150 110)"}>
            <rect x="108" y="56" width="84" height="108" rx="16" fill="var(--brand-blue)" stroke="var(--diagram-line)" strokeWidth="2"/>
            <path d="M110 82h-12v20h12m80-20h12v20h-12m-80 29H98v20h12m80-20h12v20h-12" stroke="var(--diagram-line)" strokeWidth="6"/>
            <path d="m133 114 17-20 17 20M150 94v38" stroke={direction === "stop" ? "var(--console-foreground)" : "var(--brand-orange)"} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
          </g>
        </svg>
        <p data-testid="robot-direction" data-direction={direction} className="font-semibold">{direction === "stop" ? "Đã dừng" : directions[direction].label}</p>
        <p className="text-sm text-muted-foreground">Pin {channel("battery")?.value ?? "—"}% · Vật cản {channel("distance")?.value ?? "—"} cm</p>
      </section>
      <section className={panelClass + " space-y-4"}>
        <h2 className="font-bold">Bộ điều khiển</h2>
        <p className="text-sm text-muted-foreground">Giữ nút hoặc phím mũi tên để di chuyển. Thả để dừng.</p>
        <div className="mx-auto grid w-fit grid-cols-3 gap-2" aria-label="Điều hướng robot">
          {movement.map((id) => {
            const { label, icon: Icon, position } = directions[id];
            return <Button key={id} disabled={!ready} aria-label={label} variant="outline" size="icon" className={position + " size-14 touch-none"}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                controller.start(id, "pointer-" + event.pointerId);
              }}
              onPointerUp={(event) => controller.stop("pointer-" + event.pointerId)}
              onPointerCancel={(event) => controller.stop("pointer-" + event.pointerId)}
              onLostPointerCapture={(event) => controller.stop("pointer-" + event.pointerId)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                if (!event.repeat) controller.start(id, "button-" + id);
              }}
              onKeyUp={(event) => { if (event.key === "Enter" || event.key === " ") controller.stop("button-" + id); }}
              onBlur={() => controller.stop("button-" + id)}><Icon /></Button>;
          })}
          <Button variant="default" size="icon" aria-label="Dừng robot" disabled={!online} className="col-start-2 row-start-2 size-14" onClick={() => controller.stop(undefined, true)}><Square /></Button>
        </div>
        <Feedback {...controller.feedback}/>
        <form className="space-y-2" onSubmit={async (event) => {
          event.preventDefault(); setSpeedStatus("Đang chờ xác nhận…"); setSpeedBusy(true);
          try {
            const ack = await sendDemoCommand(robotId, "speed", speed ?? reported);
            setSpeedStatus(ack.status === "ack" ? "Đã nhận ACK tốc độ." : ack.error);
            if (ack.status === "ack") setSpeed(undefined);
          } catch (error) { setSpeedStatus(error instanceof Error ? error.message : "Không thể gửi tốc độ."); }
          finally { setSpeedBusy(false); }
        }}>
          <label className="grid gap-2 text-sm font-medium">Tốc độ · Đã báo cáo {reported}%
            <input className="accent-primary" type="range" min={0} max={100} value={speed ?? reported} onChange={(event) => setSpeed(event.target.valueAsNumber)} disabled={!online}/>
          </label>
          <Button type="submit" variant="outline" disabled={!online || speedBusy || speed === undefined}>Đặt tốc độ {speed === undefined ? "" : speed + "%"}</Button>
          <Feedback message={speedStatus}/>
        </form>
      </section>
    </div>
  </div>;
}
