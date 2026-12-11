import { useEffect, useRef, useState } from "react";
import type { DeviceTransport, SerialStatus } from "@/core/boards/connection";
import { KidoUsbConnection } from "@/core/connection/kido-usb";
import { WebBluetoothTransport, type RoverBluetoothOptions } from "@/core/connection/web-bluetooth";
import { generateRoverProgram } from "@/core/extensions/rover/generator";
import type { BoardId, JsonObject } from "@/types/studio";
import { useUsbProgram } from "./use-usb-program";
import type { LogActivity } from "@/types/activity";

type RoverPhase = "idle" | "checking" | "ready" | "running" | "stopping" | "blocked" | "stop-unconfirmed";

export function useDeviceConnection(board: BoardId, baud: number, log: LogActivity) {
  const usb = useUsbProgram(board, baud, log);
  const rover = board === "yolobit-rover";
  const bluetooth = useRef<WebBluetoothTransport | null>(null);
  const kidoUsb = useRef<KidoUsbConnection | null>(null);
  const active = useRef<DeviceTransport | null>(null);
  const [transport, setTransport] = useState<DeviceTransport>("usb");
  const [status, setStatus] = useState<SerialStatus>("disconnected");
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [pinging, setPinging] = useState(false);
  const [bleSending, setBleSending] = useState(false);
  const [bleProgramAvailable, setBleProgramAvailable] = useState(false);
  const [bleDeviceName, setBleDeviceName] = useState("");
  const [roverPhase, setRoverPhase] = useState<RoverPhase>("idle");
  const roverOperation = useRef(0);

  useEffect(() => {
    const usbSession = new KidoUsbConnection(board, {
      status: (next, error) => {
        if (kidoUsb.current !== usbSession || active.current !== "usb-kido") return;
        setStatus(next);
        if (next === "disconnected") active.current = null;
        if (error) setFeedback({ text: error, error: true });
      },
      traffic: (direction, text) => {
        if (kidoUsb.current !== usbSession || active.current !== "usb-kido") return;
        log(`Serial · ${direction}  ${text.slice(-2048)}`);
      },
    });
    kidoUsb.current = usbSession;
    const appendTraffic = (line: string) => {
      if (bluetooth.current !== session) return;
      log(`BLE · ${line}`);
    };
    const session = new WebBluetoothTransport(board, {
      status: (next, error) => {
        if (bluetooth.current !== session) return;
        setStatus(next);
        if (next === "connected") {
          setBleDeviceName(session.deviceName);
          setBleProgramAvailable(session.programAvailable);
        }
        if (next === "disconnected") {
          active.current = null;
          roverOperation.current++;
          setRoverPhase("idle");
          setBleProgramAvailable(false);
          setBleDeviceName("");
        }
        if (error) setFeedback({ text: error, error: true });
      },
      traffic: (direction, text) => appendTraffic(`${direction}  ${text}`),
      debug: appendTraffic,
      programText: (text) => log(`BLE RX · ${JSON.stringify(text)}`, "Success"),
    });
    bluetooth.current = session;
    const close = () => {
      session.disconnect();
      void usbSession.disconnect();
    };
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      bluetooth.current = null;
      kidoUsb.current = null;
      active.current = null;
      close();
    };
  }, [board, log]);

  function connect(next: DeviceTransport, options?: RoverBluetoothOptions) {
    if (active.current || usb.status !== "disconnected" || usb.disconnecting || status !== "disconnected") return;
    setTransport(next);
    if (next === "usb") {
      usb.connect();
      return;
    }
    if (next === "usb-kido") {
      const session = kidoUsb.current;
      if (!session || rover) return;
      active.current = next;
      setFeedback({ text: "Chọn cổng USB của bo ESP32 để xác minh firmware KIDO-ESP32.", error: false });
      void session.connect().then((verified) => {
        if (verified && kidoUsb.current === session && active.current === next) {
          setFeedback({ text: "", error: false });
          log("Đã nhận PONG từ bo ESP32 qua USB.", "Success");
        }
      }).catch((error: unknown) => {
        if (kidoUsb.current !== session || (active.current && active.current !== next)) return;
        active.current = null;
        setStatus("disconnected");
        setFeedback({ text: error instanceof Error ? error.message : "Không thể xác minh bo qua USB.", error: true });
      });
      return;
    }
    const session = bluetooth.current;
    if (!session) return;
    active.current = "bluetooth";
    setFeedback({ text: rover ? "Chọn bo Yolo:Bit của Rover trong danh sách Bluetooth."
      : "Chọn bo KIDO-ESP32 trong danh sách Bluetooth.", error: false });
    void session.connect(options).then((name) => {
      if (name && bluetooth.current === session && active.current === "bluetooth") {
        if (rover) void prepareRover(session);
        else {
          setFeedback({ text: "", error: false });
          log(`Đã nhận PONG từ ${name}.`, "Success");
        }
      }
    });
  }

  async function ping() {
    if (transport === "usb-kido") {
      const session = kidoUsb.current;
      if (!session || status !== "connected" || pinging) return;
      setPinging(true);
      try {
        await session.ping();
        if (kidoUsb.current === session && active.current === "usb-kido") {
          setFeedback({ text: "", error: false });
          log("Đã nhận PONG từ bo ESP32 qua USB.", "Success");
        }
      } catch (error) {
        if (kidoUsb.current === session && active.current === "usb-kido") {
          setFeedback({ text: error instanceof Error ? error.message : "Lỗi PING qua USB.", error: true });
        }
      } finally {
        if (kidoUsb.current === session) setPinging(false);
      }
      return;
    }
    const session = bluetooth.current;
    if (!session || status !== "connected" || pinging || bleSending) return;
    setPinging(true);
    try {
      if (await session.ping() && bluetooth.current === session && active.current === "bluetooth") {
        setFeedback({ text: "", error: false });
        log("Đã nhận PONG từ bo ESP32.", "Success");
      }
    } finally {
      if (bluetooth.current === session) setPinging(false);
    }
  }

  async function sendBleText(text: string) {
    const session = bluetooth.current;
    if (active.current !== "bluetooth" || status !== "connected" || !session || bleSending || pinging) return false;
    setBleSending(true);
    try {
      await session.sendProgramText(text);
      if (bluetooth.current !== session || active.current !== "bluetooth") return false;
      log(`BLE TX · ${JSON.stringify(text)}`, "Success");
      return true;
    } catch (error) {
      if (bluetooth.current === session && active.current === "bluetooth") {
        log(error instanceof Error ? error.message : "Không gửi được văn bản BLE.", "Error");
      }
      return false;
    } finally {
      if (bluetooth.current === session) setBleSending(false);
    }
  }

  async function prepareRover(session: WebBluetoothTransport) {
    const operation = ++roverOperation.current;
    setRoverPhase("checking");
    try {
      const ready = await session.prepareRover((probe) => setFeedback({ text: `${probe} · Đang chuẩn bị Rover qua Bluetooth…`, error: false }));
      if (ready && roverOperation.current === operation) {
        setRoverPhase("ready");
        setFeedback({ text: "", error: false });
        log("Rover đã sẵn sàng chạy khối qua Bluetooth.", "Success");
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
        setFeedback({ text: "", error: false });
        log("Rover đã chạy xong và xác nhận lệnh dừng.", "Success");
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
        setFeedback({ text: "", error: false });
        log("Rover đã xác nhận thực thi lệnh dừng.", "Success");
      }
    } catch {
      if (roverOperation.current !== operation) return;
      setRoverPhase("stop-unconfirmed");
      setFeedback({ text: "Chưa xác nhận Rover đã dừng. Hãy kiểm tra bo trực tiếp.", error: true });
    }
  }

  function disconnect() {
    if (transport === "usb") void usb.disconnect();
    else if (transport === "usb-kido") {
      void kidoUsb.current?.disconnect();
      setFeedback({ text: "Đã ngắt kết nối USB.", error: false });
    }
    else {
      bluetooth.current?.disconnect();
      setFeedback({ text: "Đã ngắt kết nối Bluetooth.", error: false });
    }
  }

  return {
    usb, transport, connect, disconnect, ping, pinging, roverPhase, runRover, stopRover,
    bleProgramAvailable, sendBleText, bleSending,
    bleDeviceName, firmwareUploader: () => bluetooth.current?.firmwareUploader(),
    retryRover: () => { if (roverPhase === "blocked" && bluetooth.current) void prepareRover(bluetooth.current); },
    status: transport === "usb" ? usb.status : status,
    feedback: transport === "usb" ? usb.feedback : feedback,
  };
}
