import Link from "next/link";
import { ArrowLeft, Box } from "lucide-react";

export default function RoboLabPage() {
  return (
    <div className="space-y-6">
      <Link href="/" className="stem-text-link inline-flex items-center gap-2">
        <ArrowLeft className="size-4" aria-hidden /> Quay lại trang chủ
      </Link>
      <section className="rounded-3xl border border-border bg-card p-6 text-foreground sm:p-10" aria-labelledby="robolab-title">
        <Box className="mb-4 size-12 text-primary" aria-hidden />
        <h1 id="robolab-title" className="text-3xl font-black tracking-tight sm:text-4xl">Phòng RoboLab 3D</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">Không gian thiết kế, lắp ráp, lập trình và thực hành Robotics 3D.</p>
        <p className="mt-6 rounded-xl border border-border p-4 text-sm" role="status">Giai đoạn tích hợp: không gian thực hành và trình tạo bài học đang được phát triển.</p>
      </section>
    </div>
  );
}
