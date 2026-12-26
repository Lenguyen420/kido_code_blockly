import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Feedback, fieldClass, labelClass } from "@/components/ui/studio-ui";
import { eraseIchiConfiguration, ichiEducationWarning, IchiProvisioningError, probeIchiStorage, provisionIchiDevice } from "@/core/connection/ichi-provisioning";
import type { LiveLink } from "@/core/connection/esp32-live";
import { iotDeviceHref, iotProjectHref } from "@/core/iot/routes";
import { ichiProjectLinks } from "@/services/ichi-repository";

export function IchiProvisioningDialog({ projectId, connected, disabled, connection, chooseConnection }: {
  projectId: string; connected: boolean; disabled: boolean;
  connection: () => LiveLink; chooseConnection: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const ssid = useRef<HTMLInputElement>(null);
  const wifi = useRef<HTMLInputElement>(null);
  const broker = useRef<HTMLInputElement>(null);
  const token = useRef<HTMLInputElement>(null);
  const operation = useRef(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [feedback, setFeedback] = useState({ message: "", error: false });

  async function open() {
    const element = dialog.current;
    if (!element || element.open) return;
    setFeedback({ message: "", error: false });
    setDeviceId("");
    setLoading(true);
    element.showModal();
    try { setDeviceId((await ichiProjectLinks.get(projectId))?.deviceId ?? ""); }
    catch { setFeedback({ message: "Không đọc được liên kết IoT của dự án.", error: true }); }
    finally { setLoading(false); }
  }

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (operation.current || !connected || (event && !deviceId)) return;
    const endpoint = broker.current?.value.trim() ?? "";
    if (!event && !window.confirm("Xóa cấu hình Ichi IoT trên bo và khởi động lại?")) return;
    if (event && /^mqtt:/i.test(endpoint) && !window.confirm("Broker mqtt:// gửi Device Token không mã hóa. Chỉ dùng trên mạng local tin cậy. Tiếp tục?")) return;
    operation.current = true;
    setBusy(true);
    setFeedback({ message: "", error: false });
    try {
      const link = connection();
      const mode = event ? await probeIchiStorage(link) : undefined;
      const warning = mode === "education" ? " " + ichiEducationWarning : "";
      if (event) {
        if (warning) setFeedback({ message: ichiEducationWarning, error: false });
        await provisionIchiDevice(link, {
          ssid: ssid.current?.value ?? "", password: wifi.current?.value ?? "", deviceId,
          token: token.current?.value.trim() ?? "", endpoint,
        });
      }
      else await eraseIchiConfiguration(link);
      setFeedback({ message: event ? "Đã lưu cấu hình. Bo sẽ khởi động lại." + warning : "Đã xóa cấu hình. Bo sẽ khởi động lại.", error: false });
    } catch (error) {
      setFeedback({ error: true, message: error instanceof IchiProvisioningError ? error.message :
        "Chưa nhận được xác nhận từ bo. Kiểm tra kết nối USB hoặc ghép đôi Bluetooth rồi thử lại." });
    } finally {
      form.current?.reset();
      operation.current = false;
      setBusy(false);
    }
  }

  return <>
    <Button variant="outline" className="rounded-xl" disabled={disabled || loading} onClick={() => void open()}>Cấu hình Ichi IoT</Button>
    <dialog ref={dialog} aria-labelledby="ichi-provisioning-title" className="m-auto w-[min(30rem,94vw)] rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-black/55"
      onCancel={(event) => { if (operation.current) event.preventDefault(); }} onClose={() => form.current?.reset()}>
      <h2 id="ichi-provisioning-title" className="mb-3 text-lg font-bold">Cấu hình Ichi IoT trên ESP32</h2>
      {!connected && <Button variant="outline" onClick={() => { dialog.current?.close(); chooseConnection(); }}>Kết nối USB ESP32 hoặc Bluetooth</Button>}
      {loading ? <p role="status">Đang đọc liên kết IoT…</p> : deviceId ?
        <p className="my-2 break-all text-sm">Thiết bị liên kết <a className="underline" href={iotDeviceHref(deviceId)} target="_blank" rel="noreferrer">{deviceId}</a></p> :
        <a className="my-2 block text-sm underline" href={iotProjectHref(projectId, true)} target="_blank" rel="noreferrer">Liên kết thiết bị với dự án Blockly</a>}
      <form ref={form} autoComplete="off" onSubmit={(event) => void submit(event)}>
        <fieldset className="grid gap-2" disabled={busy || loading || !connected || !deviceId}>
          <label className={labelClass}>Wi-Fi SSID<input ref={ssid} className={fieldClass} autoComplete="off" required /></label>
          <label className={labelClass}>Mật khẩu Wi-Fi<input ref={wifi} className={fieldClass} type="password" autoComplete="new-password" /></label>
          <label className={labelClass}>MQTT endpoint<input ref={broker} className={fieldClass} placeholder="mqtts://broker.example.com:8883" required /></label>
          <label className={labelClass}>Device Token<input ref={token} className={fieldClass} type="password" autoComplete="new-password" required /></label>
          <Button type="submit">{busy ? "Đang gửi…" : "Lưu vào bo"}</Button>
        </fieldset>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" disabled={!connected || busy} onClick={() => void submit()}>Xóa cấu hình trên bo</Button>
        <Button variant="ghost" disabled={busy} onClick={() => dialog.current?.close()}>Đóng</Button>
      </div>
      <Feedback {...feedback} />
    </dialog>
  </>;
}
