import { SquareCode } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { sidebarGroups, studioRoutes } from "@/core/navigation/routes";

const railLink = "grid size-10 place-items-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-sky-300";

export function EditorRail({ children }: { children: ReactNode }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-20 flex w-12 flex-col items-center bg-sidebar py-2 text-sidebar-foreground sm:w-14">
      <Link href="/" aria-label="Kido Code trang chủ" title="Kido Code trang chủ"
        className={railLink + " shrink-0 bg-blue-600 text-white hover:bg-blue-500"}>
        <SquareCode className="size-5" aria-hidden />
      </Link>
      <nav aria-label="Điều hướng chính" className="mt-3 flex-1 overflow-y-auto [scrollbar-width:none]">
        {sidebarGroups.map(({ label, routes }) => (
          <ul key={label} aria-label={label} className="space-y-1 border-t border-white/10 py-2">
            {routes.map((key) => {
              const { href, label, icon: Icon } = studioRoutes[key];
              return <li key={key}><Link aria-label={label} title={label} href={href} className={railLink}>
                <Icon className="size-5" aria-hidden />
              </Link></li>;
            })}
          </ul>
        ))}
      </nav>
      <div className="flex shrink-0 flex-col gap-1 border-t border-white/10 pt-2">{children}</div>
    </aside>
  );
}
