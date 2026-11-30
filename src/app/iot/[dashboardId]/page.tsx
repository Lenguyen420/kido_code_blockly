import type { Metadata } from "next";
import { DashboardBuilder } from "@/components/iot/dashboard-builder";
export const metadata: Metadata = { title: "Bảng điều khiển IoT" };
export default async function Page({ params }: { params: Promise<{ dashboardId: string }> }) {
  return <DashboardBuilder id={(await params).dashboardId} />;
}
