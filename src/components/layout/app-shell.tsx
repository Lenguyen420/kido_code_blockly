"use client";

import { LayoutGrid, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { studioRoutes } from "@/core/navigation/routes";
import { routeMatches } from "@/utils/route-matches";
import { Button } from "@/components/ui/button";
import { Brand } from "./brand";
import { StorageStatus } from "./storage-status";
import { StudioTiles } from "./studio-tiles";
import { ThemeToggle } from "./theme-toggle";

const shortcutRoutes = ["home", "projects", "iot", "templates"] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const editor = routeMatches(pathname, studioRoutes.editor.href);
  const robolab = routeMatches(pathname, studioRoutes.robolab.href);
  const skipLink = <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3">Đến nội dung chính</a>;

  if (robolab) return (
  <div className="stem-shell flex h-dvh min-w-0 flex-col overflow-hidden bg-background text-foreground">
    {skipLink}
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      {children}
    </main>
  </div>
  );
  if (editor) return (
    <div className="stem-shell flex min-h-dvh flex-col bg-background text-foreground lg:h-dvh">
      {skipLink}
      <main id="main-content" tabIndex={-1} className="flex w-full min-w-0 flex-1 flex-col p-2 sm:p-3 lg:min-h-0">
        {children}
      </main>
    </div>
  );

  const closeDrawer = () => drawer.current?.close();
  return (
    <div className="stem-shell min-h-dvh bg-background text-foreground">
      {skipLink}
      <dialog ref={drawer} aria-label="Menu điều hướng"
        className="fixed inset-0 m-auto w-[min(46rem,calc(100%-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-slate-950/60"
        onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
        <div className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-black tracking-tight">Khám phá Ichi Coder</h2>
            <Button type="button" variant="ghost" size="icon" aria-label="Đóng điều hướng" onClick={closeDrawer}><X /></Button>
          </div>
          <nav aria-label="Điều hướng chính"><StudioTiles compact pathname={pathname} onNavigate={closeDrawer} /></nav>
        </div>
      </dialog>
      <header className="stem-header sticky top-0 z-10 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <Brand />
          <nav aria-label="Lối tắt" className="hidden items-center gap-1 md:flex">
            {shortcutRoutes.map((key) => {
              const { href, label, icon: Icon } = studioRoutes[key];
              return <Link key={key} href={href} className="stem-shortcut" aria-current={routeMatches(pathname, href) ? "page" : undefined}>
                <Icon className="size-4" aria-hidden />{key === "home" ? "Trang chủ" : label}
              </Link>;
            })}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Button type="button" className="h-10 rounded-xl px-3 font-bold" aria-label="Mở điều hướng" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
              <LayoutGrid /><span className="hidden sm:inline">Menu</span>
            </Button>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-8 sm:py-7">
        {children}
      </main>
      <StorageStatus />
    </div>
  );
}
