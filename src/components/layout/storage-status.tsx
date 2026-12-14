"use client";

import { CircleAlert, HardDrive } from "lucide-react";
import { useLocalStorageStatus } from "@/hooks/use-local-storage-status";
import { studioApiEnabled } from "@/services/studio-api";

const storageLabels = studioApiEnabled ? {
  loading: "Đang kết nối API Kido Code",
  ready: "Đã kết nối API Kido Code",
  error: "API Kido Code không khả dụng",
} : {
  loading: "Đang mở bộ nhớ cục bộ",
  ready: "Lưu trữ cục bộ sẵn sàng",
  error: "Bộ nhớ cục bộ không khả dụng",
};

export function StorageStatus() {
  const storage = useLocalStorageStatus();
  const Icon = storage === "error" ? CircleAlert : HardDrive;
  return <aside aria-label="Bộ nhớ dự án" className="mx-auto max-w-7xl px-4 pb-6 text-xs text-muted-foreground sm:px-8">
    <p className="flex items-center gap-2" role="status"><Icon className="size-4" aria-hidden />{storageLabels[storage]}</p>
  </aside>;
}
