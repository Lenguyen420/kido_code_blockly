"use client";

import { HardDrive, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { sidebarGroups, studioRoutes } from "@/core/navigation/routes";
import { useLocalStorageStatus } from "@/hooks/use-local-storage-status";
import { cn } from "@/lib/utils";
import { routeMatches } from "@/utils/route-matches";
import { Brand } from "./brand";

const storageLabels = {
  loading: "Đang mở bộ nhớ cục bộ",
  ready: "Lưu trữ cục bộ sẵn sàng",
  error: "Bộ nhớ cục bộ không khả dụng",
};

export function Sidebar({ onNavigate, onClose }: { onNavigate?: () => void; onClose?: () => void }) {
  const pathname = usePathname();
  const storage = useLocalStorageStatus();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between px-5 pt-6 pb-7">
        <Brand onNavigate={onNavigate} />
        {onClose && (
          <button type="button" aria-label="Đóng điều hướng" onClick={onClose} className="grid size-10 place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2">
            <X className="size-5" />
          </button>
        )}
      </div>
      <nav aria-label="Điều hướng chính" className="flex-1 space-y-6 overflow-y-auto px-3 pb-5">
        {sidebarGroups.map((group) => (
          <div key={group.label}>
            <h2 className="px-3 pb-2 text-xs font-semibold tracking-wide text-slate-400">{group.label}</h2>
            <ul className="space-y-1">
              {group.routes.map((key) => {
                const { href, label, icon: Icon } = studioRoutes[key];
                const active = routeMatches(pathname, href);
                return (
                  <li key={key}>
                    <Link href={href} aria-current={active ? "page" : undefined} onClick={onNavigate}
                      className={cn(
                        "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-sky-300",
                        active ? "bg-blue-500/22 text-blue-100" : "hover:bg-white/8 hover:text-white",
                      )}>
                      <Icon className={cn("size-[18px] shrink-0", active ? "text-blue-300" : "text-slate-400")} aria-hidden="true" />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex min-h-15 items-center gap-2.5 border-t border-white/10 px-5 py-3 text-xs text-slate-400" role="status">
        <HardDrive className={cn("size-4 shrink-0", storage === "ready" && "text-emerald-400", storage === "error" && "text-amber-400")} aria-hidden="true" />
        {storageLabels[storage]}
      </div>
    </div>
  );
}
