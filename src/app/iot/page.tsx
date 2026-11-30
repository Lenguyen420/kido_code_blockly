import type { Metadata } from "next";
import { DashboardList } from "@/components/iot/dashboard-list";
export const metadata: Metadata = { title: "Bảng điều khiển IoT" };
export default function Page() { return <DashboardList />; }
