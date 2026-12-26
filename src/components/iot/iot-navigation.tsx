"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { studioRoutes } from "@/core/navigation/routes";
import { iotDashboardsPath, iotDevicesPath } from "@/core/iot/routes";
import { routeMatches } from "@/utils/route-matches";

export function IoTNavigation() {
  const pathname = usePathname();
  const overview = studioRoutes.iot.href;
  const devices = routeMatches(pathname, iotDevicesPath);
  const tabs = [
    { label: "Tổng quan", href: overview, active: pathname === overview, Icon: studioRoutes.home.icon },
    { label: "Thiết bị", href: iotDevicesPath, active: devices, Icon: studioRoutes.devices.icon },
    { label: "Dashboard", href: iotDashboardsPath, active: pathname !== overview && !devices, Icon: studioRoutes.iot.icon },
  ];
  return <nav aria-label="Điều hướng Ichi IoT" className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/55 p-1">
    {tabs.map(({ label, href, active, Icon }) => (
      <Link key={href} href={href} className="iot-tab inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-bold sm:px-3" aria-current={active ? "page" : undefined}>
        <Icon aria-hidden className="size-4 shrink-0" />{label}
      </Link>
    ))}
  </nav>;
}
