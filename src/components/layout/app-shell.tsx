"use client";

import { Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { studioRoutes } from "@/core/navigation/routes";
import { useStudioTheme } from "@/hooks/use-studio-theme";
import { routeMatches } from "@/utils/route-matches";
import { Button } from "@/components/ui/button";
import { EditorRail } from "./editor-rail";
import { FullscreenButton } from "./fullscreen-button";
import { Sidebar } from "./sidebar";

const railAction = "text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-sky-300";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const { dark, mounted, setTheme } = useStudioTheme();
  const editor = routeMatches(pathname, studioRoutes.editor.href);
  const themeLabel = dark ? "Bật giao diện sáng" : "Bật giao diện tối";
  const skipLink = <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3">Đến nội dung chính</a>;
  const themeToggle = (
    <Button type="button" variant={editor ? "ghost" : "outline"} className={editor ? railAction : undefined}
      size="icon" disabled={!mounted} aria-label={themeLabel} title={themeLabel}
      onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );

  if (editor) return (
    <div className="flex min-h-dvh flex-col bg-background pl-12 text-foreground sm:pl-14">
      {skipLink}
      <EditorRail>
        <FullscreenButton className={railAction} />
        {themeToggle}
      </EditorRail>
      <main id="main-content" tabIndex={-1} className="flex w-full min-w-0 flex-1 flex-col p-2 sm:p-3">
        {children}
      </main>
    </div>
  );

  const title = Object.values(studioRoutes).find(({ href }) => routeMatches(pathname, href))?.label ?? "Không gian làm việc";
  const closeDrawer = () => drawer.current?.close();
  return (
    <div className="min-h-dvh bg-background text-foreground">
      {skipLink}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 lg:block"><Sidebar /></aside>
      <dialog ref={drawer} aria-label="Menu điều hướng"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-sidebar p-0 backdrop:bg-slate-950/60"
        onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}>
        <Sidebar onClose={closeDrawer} onNavigate={closeDrawer} />
      </dialog>
      <div className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3 text-sm font-semibold">
            <Button type="button" variant="ghost" size="icon" className="lg:hidden" aria-label="Mở điều hướng" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
              <Menu />
            </Button>
            <span>{title}</span>
          </div>
          {themeToggle}
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
