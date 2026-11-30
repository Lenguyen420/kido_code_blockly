import type { Metadata } from "next";
import { DeviceList } from "@/components/devices/device-list";
export const metadata: Metadata = { title: "Thiết bị" };
export default function Page() { return <DeviceList />; }
