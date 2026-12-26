import { DeviceDetail } from "@/components/devices/device-detail";

export const metadata = { title: "Thiết bị Ichi IoT" };

export default async function Page({ params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  return <DeviceDetail key={deviceId} id={deviceId} section="overview" />;
}
