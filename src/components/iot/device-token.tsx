"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Feedback } from "@/components/ui/studio-ui";
import { useIoTQuery } from "@/hooks/use-iot-query";
import { IchiError } from "@/services/ichi-api";
import type { IchiDeviceToken } from "@/core/iot/ichi-types";
import { ichiDeviceToken } from "@/services/ichi-repository";

export function DeviceToken({ id }: { id: string }) {
  const [credential, setCredential] = useState<IchiDeviceToken>();
  const [feedback, setFeedback] = useState({ message: "", error: false });
  const [busy, setBusy] = useState(false);
  const changing = useRef(false);
  const load = useCallback(() => ichiDeviceToken.status(id), [id]);
  const { value, error, reload } = useIoTQuery(load, true);
  const state = value?.state;
  const ready = !busy && value?.brokerReady;
  const status = state === "issued" ? "Đã cấp token" : state === "pending" ? "Đang đồng bộ thu hồi" : "Chưa cấp token";

  async function change(action: "issue" | "rotate" | "revoke") {
    if (changing.current || !value?.brokerReady) return;
    if (action !== "issue" && !window.confirm(action === "rotate" ? "Đổi token sẽ ngắt kết nối dùng token cũ. Tiếp tục?" : "Thu hồi quyền kết nối MQTT của thiết bị này?")) return;
    changing.current = true;
    setBusy(true); setFeedback({ message: "", error: false }); setCredential(undefined);
    try {
      if (action === "revoke") {
        await ichiDeviceToken.revoke(id);
        setFeedback({ message: "Đã thu hồi Device Token.", error: false });
      } else {
        setCredential(await ichiDeviceToken[action](id));
      }
    } catch (failure) {
      const uncertain = failure instanceof IchiError && [0, 408, 502, 503, 504].includes(failure.status);
      setFeedback({ error: true, message: uncertain
        ? "Chưa xác nhận được kết quả. Kiểm tra trạng thái token trước khi thao tác lại."
        : failure instanceof Error ? failure.message : "Không thể cập nhật Device Token." });
    } finally { changing.current = false; setBusy(false); reload(); }
  }

  return <section className="space-y-2 rounded-xl border border-border bg-card p-3">
    <h2 className="font-bold">Device Token</h2>
    {value && <p className="text-sm text-muted-foreground" role="status">
      {status}{!value.brokerReady && " · MQTT tạm thời không khả dụng"}
    </p>}
    <div className="flex flex-wrap gap-2">
      <Button className="h-8 px-2.5" variant="outline" disabled={!ready || state !== "unissued"} onClick={() => void change("issue")}>Cấp token</Button>
      <Button className="h-8 px-2.5" variant="outline" disabled={!ready || state !== "issued"} onClick={() => void change("rotate")}>Đổi token</Button>
      <Button className="h-8 px-2.5" variant="outline" disabled={!ready || state === "unissued"} onClick={() => void change("revoke")}>Thu hồi token</Button>
    </div>
    {credential && (state === "issued" || !value) && <div className="space-y-1 break-all rounded-lg bg-muted p-2 text-sm">
      <p>Sao chép token để cấu hình MQTT. Token chỉ hiển thị tại đây sau khi cấp.</p>
      <p>MQTT username <code>{credential.username}</code></p>
      <p>Token <code>{credential.token}</code></p>
      <Button className="h-8 px-2.5" variant="ghost" onClick={() => setCredential(undefined)}>Ẩn token</Button>
    </div>}
    <Feedback error message={error} />
    <Feedback {...feedback} />
  </section>;
}
