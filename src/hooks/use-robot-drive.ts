"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { robotId, type RobotDirection } from "@/mocks/devices";
import { sendDemoCommand } from "@/services/local-iot-transport";

const directions: Record<string, RobotDirection> = { ArrowUp: "forward", ArrowDown: "backward", ArrowLeft: "left", ArrowRight: "right" };
type Input = { direction: Exclude<RobotDirection, "stop">; source: string; timer: ReturnType<typeof setInterval> };

export function useRobotDrive(online: boolean) {
  const active = useRef<Input | null>(null);
  const response = useRef(0);
  const mounted = useRef(true);
  const [feedback, setFeedback] = useState({ message: "", error: false });

  const transmit = useCallback((direction: RobotDirection, update: boolean) => {
    const token = update ? ++response.current : response.current;
    if (update && mounted.current) setFeedback({ message: "Đang chờ xác nhận…", error: false });
    void sendDemoCommand(robotId, "direction", direction, 1100).then((ack) => {
      if (update && mounted.current && token === response.current) setFeedback(
        ack.status === "ack" ? { message: direction === "stop" ? "Đã nhận ACK dừng." : "Đã nhận ACK di chuyển.", error: false } :
          { message: ack.error, error: true },
      );
    }, (error: unknown) => {
      if (update && mounted.current && token === response.current) setFeedback({
        message: error instanceof Error ? error.message : "Không thể gửi lệnh.", error: true,
      });
    });
  }, []);

  const stop = useCallback((source?: string, force = false) => {
    if (source && active.current?.source !== source) return;
    if (!active.current && !force) return;
    clearInterval(active.current?.timer);
    active.current = null;
    transmit("stop", true);
  }, [transmit]);

  const start = useCallback((direction: Exclude<RobotDirection, "stop">, source: string) => {
    if (!online || active.current?.source === source) return;
    clearInterval(active.current?.timer);
    transmit(direction, true);
    active.current = { direction, source, timer: setInterval(() => transmit(direction, false), 450) };
  }, [online, transmit]);

  useEffect(() => {
    if (!online && active.current) stop();
  }, [online, stop]);

  useEffect(() => {
    mounted.current = true;
    function keyDown(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, select, textarea"))) return;
      const direction = directions[event.key];
      if (direction && direction !== "stop" && online) {
        event.preventDefault();
        if (!event.repeat) start(direction, event.key);
      }
    }
    function keyUp(event: KeyboardEvent) { if (directions[event.key]) stop(event.key); }
    function blur() { stop(); }
    function visibility() { if (document.visibilityState === "hidden") stop(); }
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [online, start, stop]);

  useEffect(() => () => { mounted.current = false; stop(); }, [stop]);
  return { start, stop, feedback };
}
