import Link from "next/link";
import { ArrowUpRight, Sparkle } from "lucide-react";
import { studioRoutes } from "@/core/navigation/routes";
import { routeMatches } from "@/utils/route-matches";

export const studioTiles = [
  { route: "projects", tone: "blue" },
  { route: "iot", tone: "coral" },
  { route: "robolab", tone: "purple" },
  { route: "templates", tone: "orange" },
  { route: "boards", tone: "sky" },
  { route: "extensions", tone: "navy" },
  { route: "settings", tone: "mint" },
] as const;

export function StudioTiles({ compact = false, pathname, onNavigate }: {
  compact?: boolean;
  pathname?: string;
  onNavigate?: () => void;
}) {
  const tiles = compact ? [{ route: "home", tone: "coral" } as const, ...studioTiles] : studioTiles;
  return <ul className={compact ? "grid grid-cols-2 gap-3 min-[380px]:grid-cols-3" : "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-7"}>
    {tiles.map(({ route, tone }) => {
      const { href, label, icon: Icon } = studioRoutes[route];
      return <li key={route} className="min-w-0">
        <Link href={href} onClick={onNavigate} aria-current={pathname && routeMatches(pathname, href) ? "page" : undefined}
          data-tone={tone} className={`stem-tile ${compact ? "stem-tile-compact" : ""}`}>
          <ArrowUpRight className="stem-tile-arrow" aria-hidden />
          <span className="stem-tile-art" aria-hidden>
            <Sparkle className="stem-tile-sparkle" />
            <span className="stem-tile-icon"><Icon /></span>
          </span>
          <span className="stem-tile-label">{route === "home" ? "Trang chủ" : label}</span>
        </Link>
      </li>;
    })}
  </ul>;
}
