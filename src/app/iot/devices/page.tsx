import { DeviceList } from "@/components/devices/device-list";

export const metadata = { title: "Thiết bị Ichi IoT" };

export default function Page() {
  return <DeviceList inIoT />;
}
