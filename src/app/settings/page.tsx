import type { Metadata } from "next";
import { LocalDataSettings } from "@/components/settings/local-data-settings";
import { ThemeSettings } from "@/components/settings/theme-settings";

export const metadata: Metadata = { title: "Cài đặt" };

export default function SettingsPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Cài đặt</h1>
      <section className="rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="appearance-title">
        <h2 id="appearance-title" className="text-xl font-semibold">Giao diện</h2>
        <p className="mt-2 text-muted-foreground">Lựa chọn giao diện được lưu trên trình duyệt này.</p>
        <ThemeSettings />
      </section>
      <LocalDataSettings />
    </div>
  );
}
