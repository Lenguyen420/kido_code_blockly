"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h1 className="text-2xl font-bold">Không thể tải trang</h1>
      <p className="mt-2 text-muted-foreground">Đã xảy ra lỗi khi mở nội dung này.</p>
      <Button className="mt-4" type="button" onClick={reset}>Thử lại</Button>
    </section>
  );
}
