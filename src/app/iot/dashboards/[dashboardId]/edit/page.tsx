import { DashboardBuilder } from "@/components/iot/dashboard-builder";

export const metadata = { title: "Chỉnh sửa Ichi IoT Dashboard" };

export default async function Page({ params }: { params: Promise<{ dashboardId: string }> }) {
  const { dashboardId } = await params;
  return <DashboardBuilder key={dashboardId} id={dashboardId} mode="edit" />;
}
