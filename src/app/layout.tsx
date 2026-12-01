import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SessionEffects } from "@/components/layout/session-effects";
import { AppShell } from "@/components/layout/app-shell";
import { ThemeProvider } from "@/stores/theme-provider";
import brandLogo from "@/assets/logo.jpg";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kido Code Platform", template: "%s | Kido Code" },
  description: "Không gian lập trình STEM, Robotics và IoT bằng tiếng Việt.",
  icons: { icon: { url: brandLogo.src, type: "image/jpeg" } },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <SessionEffects />
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
