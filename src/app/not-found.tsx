import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h1 className="text-2xl font-bold">Không tìm thấy trang</h1>
      <p className="mt-2 text-muted-foreground">Kiểm tra địa chỉ hoặc quay về trang tổng quan.</p>
      <Button asChild className="mt-4"><Link href="/">Về tổng quan</Link></Button>
    </section>
  );
}
