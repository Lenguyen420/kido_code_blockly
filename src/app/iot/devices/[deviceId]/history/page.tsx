import { DeviceDetail } from "@/components/devices/device-detail";

export const metadata = { title: "Lịch sử dữ liệu Ichi IoT" };

export default async function Page({ params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  return <DeviceDetail key={deviceId} id={deviceId} section="history" />;
}
