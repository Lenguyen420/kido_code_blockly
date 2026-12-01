import { useEffect, useRef, useState } from "react";
import type { SerialStatus } from "@/core/boards/connection";
import { WebBluetoothTransport, type RoverBluetoothOptions } from "@/core/connection/web-bluetooth";
import { generateRoverProgram } from "@/core/extensions/rover/generator";
import type { BoardId, JsonObject } from "@/types/studio";
import { useUsbProgram } from "./use-usb-program";

export type DeviceTransport = "usb" | "bluetooth";
type RoverPhase = "idle" | "checking" | "ready" | "running" | "stopping" | "blocked" | "stop-unconfirmed";

export function useDeviceConnection(board: BoardId, baud: number) {
  const usb = useUsbProgram(board, baud);
  const rover = board === "yolobit-rover";
  const bluetooth = useRef<WebBluetoothTransport | null>(null);
  const active = useRef<DeviceTransport | null>(null);
  const [transport, setTransport] = useState<DeviceTransport>("usb");
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [traffic, setTraffic] = useState<string[]>([]);
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [pinging, setPinging] = useState(false);
  const [roverPhase, setRoverPhase] = useState<RoverPhase>("idle");
  const roverOperation = useRef(0);

  useEffect(() => {
    const appendTraffic = (line: string) => {
      if (bluetooth.current !== session) return;
      const entry = rover ? `${new Date().toISOString()} ${line}` : line;
      setTraffic((lines) => [...lines.slice(-199), entry]);
    };
    const session = new WebBluetoothTransport(board, {
      status: (next, error) => {
        if (bluetooth.current !== session) return;
        setStatus(next);
        if (next === "disconnected") {
          active.current = null;
          roverOperation.current++;
          setRoverPhase("idle");
        }
        if (error) setFeedback({ text: error, error: true });
      },
      traffic: (direction, text) => appendTraffic(`${direction}  ${text}`),
      debug: appendTraffic,
    });
    bluetooth.current = session;
    const close = () => session.disconnect();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      bluetooth.current = null;
      active.current = null;
      close();
    };
  }, [board, rover]);

  function connect(next: DeviceTransport, options?: RoverBluetoothOptions) {
    if (active.current || usb.status !== "disconnected" || usb.disconnecting || status !== "disconnected") return;
    setTransport(next);
    if (next === "usb") {
      usb.connect();
      return;
    }
    const session = bluetooth.current;
    if (!session) return;
    active.current = "bluetooth";
    setTraffic([]);
    setFeedback({ text: rover ? "Chọn bo Yolo:Bit của Rover trong danh sách Bluetooth."
      : "Chọn bo KIDO-ESP32. Nếu được hỏi mã ghép đôi, nhập mã từ console của bo.", error: false });
    void session.connect(options).then((name) => {
      if (name && bluetooth.current === session && active.current === "bluetooth") {
        if (rover) void prepareRover(session);
        else setFeedback({ text: `Đã nhận PONG từ ${name}.`, error: false });
      }
    });
  }

  async function ping() {
    const session = bluetooth.current;
    if (!session || status !== "connected" || pinging) return;
    setPinging(true);
    try {
      if (await session.ping() && bluetooth.current === session && active.current === "bluetooth") {
        setFeedback({ text: "Đã nhận PONG từ bo ESP32.", error: false });
      }
    } finally {
      if (bluetooth.current === session) setPinging(false);
    }
  }

  async function prepareRover(session: WebBluetoothTransport) {
    const operation = ++roverOperation.current;
    setRoverPhase("checking");
    try {
      const ready = await session.prepareRover((probe) => setFeedback({ text: `${probe} · Đang chuẩn bị Rover qua Bluetooth…`, error: false }));
      if (ready && roverOperation.current === operation) {
        setRoverPhase("ready");
        setFeedback({ text: "Rover đã sẵn sàng chạy khối qua Bluetooth.", error: false });
      }
    } catch (error) {
      if (roverOperation.current !== operation) return;
      setRoverPhase("blocked");
      setFeedback({ text: error instanceof Error ? error.message : "Chưa xác minh được Rover qua Bluetooth.", error: true });
    }
  }

  async function runRover(workspace?: JsonObject) {
    const session = bluetooth.current;
    if (!session || roverPhase !== "ready") return;
    let plan: ReturnType<typeof generateRoverProgram>;
    try {
      if (!workspace) throw new Error("Không đọc được chương trình Blockly.");
      plan = generateRoverProgram(workspace);
      if (plan.empty) throw new Error("Hãy thêm ít nhất một lệnh vào chương trình.");
      if (plan.savesRatio && !window.confirm("Chương trình sẽ lưu tỉ lệ tốc độ vào bộ nhớ của Rover. Bạn có muốn tiếp tục?")) return;
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Không tạo được chương trình Rover.", error: true });
      return;
    }
    const operation = ++roverOperation.current;
    setRoverPhase("running");
    setFeedback({ text: "Đang gửi và chạy chương trình trên Rover qua Bluetooth…", error: false });
    try {
      if (await session.runRover(plan.source, plan.cleanup) && roverOperation.current === operation) {
        setRoverPhase("ready");
        setFeedback({ text: "Rover đã chạy xong và xác nhận lệnh dừng.", error: false });
      }
    } catch (error) {
      if (roverOperation.current !== operation) return;
      setRoverPhase("stop-unconfirmed");
      setFeedback({ text: error instanceof Error ? error.message : "Lỗi chạy chương trình Rover.", error: true });
    }
  }

  async function stopRover() {
    const session = bluetooth.current;
    if (!session || !["ready", "running", "stop-unconfirmed"].includes(roverPhase)) return;
    const operation = ++roverOperation.current;
    setRoverPhase("stopping");
    setFeedback({ text: "Đang chờ Rover xác nhận lệnh dừng…", error: false });
    try {
      if (await session.stopRover() && roverOperation.current === operation) {
        setRoverPhase("ready");
        setFeedback({ text: "Rover đã xác nhận thực thi lệnh dừng.", error: false });
      }
    } catch {
      if (roverOperation.current !== operation) return;
      setRoverPhase("stop-unconfirmed");
      setFeedback({ text: "Chưa xác nhận Rover đã dừng. Hãy kiểm tra bo trực tiếp.", error: true });
    }
  }

  function disconnect() {
    if (transport === "usb") void usb.disconnect();
    else {
      bluetooth.current?.disconnect();
      setFeedback({ text: "Đã ngắt kết nối Bluetooth.", error: false });
    }
  }

  return {
    usb, transport, connect, disconnect, ping, pinging, roverPhase, runRover, stopRover,
    retryRover: () => { if (roverPhase === "blocked" && bluetooth.current) void prepareRover(bluetooth.current); },
    status: transport === "usb" ? usb.status : status,
    feedback: transport === "usb" ? usb.feedback : feedback,
    traffic: transport === "usb" ? usb.traffic : traffic,
    clearTraffic: transport === "usb" ? usb.clearTraffic : () => setTraffic([]),
  };
}
