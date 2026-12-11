import { useRef, type RefObject } from "react";
import { Bluetooth, Cable, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoverBluetoothOptions } from "@/core/connection/web-bluetooth";
import type { DeviceTransport } from "@/core/boards/connection";

export function DeviceConnectionDialog({ dialog, onConnect, onChooseFlashPort, rover }: {
  dialog: RefObject<HTMLDialogElement | null>;
  onConnect: (transport: DeviceTransport, options?: RoverBluetoothOptions) => void;
  onChooseFlashPort: () => void;
  rover: boolean;
}) {
  const scanAll = useRef<HTMLInputElement>(null);
  function select(transport: DeviceTransport, interruptRover = false) {
    const options = rover && transport === "bluetooth" ? { interruptRover, scanAll: scanAll.current?.checked } : undefined;
    dialog.current?.close();
    onConnect(transport, options);
  }

  return <dialog ref={dialog} aria-labelledby="device-connection-title"
    className="fixed inset-0 m-auto w-[min(28rem,calc(100%-1.5rem))] rounded-2xl border border-border bg-card p-5 text-foreground shadow-xl backdrop:bg-black/55">
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 id="device-connection-title" className="text-xl font-black">Kết nối thiết bị</h2>
      <Button variant="ghost" size="icon" aria-label="Đóng hộp thoại kết nối" onClick={() => dialog.current?.close()}><X /></Button>
    </div>
    <div className="grid gap-2">
      {!rover && <Button variant="outline" className="justify-start" onClick={() => {
        dialog.current?.close();
        onChooseFlashPort();
      }}><Upload /> Chọn cổng USB để nạp</Button>}
      <Button variant="outline" className="justify-start" onClick={() => select("usb")}><Cable /> USB MicroPython</Button>
      {!rover && <Button variant="outline" className="justify-start" onClick={() => select("usb-kido")}><Cable /> USB KIDO-ESP32</Button>}
      <Button variant="outline" className="justify-start" onClick={() => select("bluetooth")}><Bluetooth /> Bluetooth</Button>
    </div>
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{rover
      ? "Chọn đúng bo Yolo:Bit của Rover. Nếu đang dùng OhStem App, hãy ngắt Bluetooth ở đó trước."
      : "Bạn có thể chọn cổng USB ngay tại đây hoặc khi bấm Nạp chương trình. Với bo đã cài firmware Kido hỗ trợ OTA, chọn Bluetooth để nạp không dây. USB MicroPython chạy khối trên bo đã cài MicroPython. USB KIDO-ESP32 kiểm tra firmware KIDO qua PING/PONG."}</p>
    {rover && <div className="mt-3 space-y-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" ref={scanAll} /> Tìm cả bo đã đổi tên</label>
      <Button type="button" variant="outline" className="h-auto whitespace-normal text-left"
        onClick={() => select("bluetooth", true)}>Dừng chương trình trên bo và kết nối lại</Button>
    </div>}
  </dialog>;
}
