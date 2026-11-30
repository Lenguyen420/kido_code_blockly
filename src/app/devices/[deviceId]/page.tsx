import type { Metadata } from "next";
import { DeviceDetail } from "@/components/devices/device-detail";
export const metadata: Metadata = { title: "Thiết bị" };
export default async function Page({ params }: { params: Promise<{ deviceId: string }> }) {
  return <DeviceDetail id={(await params).deviceId} />;
}
