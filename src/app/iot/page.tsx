import type { Metadata } from "next";
import { DashboardList } from "@/components/iot/dashboard-list";
export const metadata: Metadata = { title: "Ichi IoT Dashboard" };
export default function Page() { return <DashboardList overview />; }
