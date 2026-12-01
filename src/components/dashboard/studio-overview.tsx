import { ArrowRight, Blocks, Play, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { QuickCreate } from "./quick-create";
import { RecentProjects } from "./recent-projects";
import { StudioTiles } from "@/components/layout/studio-tiles";
import { TemplateGallery } from "@/components/projects/template-catalog";

export function StudioOverview() {
  return <div className="space-y-10 sm:space-y-12">
    <section className="studio-hero relative isolate overflow-hidden rounded-[1.75rem] text-white">
      <div className="relative z-10 px-6 pt-8 pb-3 sm:px-10 sm:pt-10 md:max-w-[57%] md:py-12 lg:px-12">
        <p className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--hero-copy)]"><Sparkles className="size-4 text-[var(--hero-accent)]" aria-hidden /> Lập trình khối · STEM & Robotics</p>
        <h1 className="text-[clamp(2rem,5.5vw,4.5rem)] leading-[1.06] font-black tracking-[-0.04em] text-balance">
          Xưởng sáng tạo <span className="block text-[var(--hero-accent)]">robot của em</span>
        </h1>
        <p className="mt-4 max-w-[30rem] text-sm leading-relaxed text-[var(--hero-copy)] sm:text-base">Kéo thả khối lệnh, bật sáng đèn và lập trình cho robot chạy.</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <QuickCreate />
          <Link href="/templates" className="stem-hero-secondary"><Play className="size-4" aria-hidden /> Thử dự án mẫu</Link>
        </div>
      </div>
      <div className="studio-hero-art relative h-[12rem] sm:h-64 md:absolute md:inset-y-0 md:right-0 md:h-full md:w-[57%]">
        <Image src="/stem-rover.webp" alt="" fill priority sizes="(min-width: 1280px) 700px, (min-width: 768px) 57vw, 100vw" className="object-cover object-[center_55%] md:object-[center_47%]" />
      </div>
    </section>

    <section aria-labelledby="explore-title" className="space-y-4">
      <h2 id="explore-title" className="stem-section-title"><Blocks aria-hidden /> Em muốn làm gì?</h2>
      <nav aria-label="Hoạt động STEM"><StudioTiles /></nav>
    </section>

    <RecentProjects />

    <section aria-labelledby="starter-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="starter-title" className="stem-section-title"><Sparkles aria-hidden /> Thử thách đầu tiên</h2>
        <Link href="/templates" className="stem-text-link">Tất cả mẫu <ArrowRight className="size-4" aria-hidden /></Link>
      </div>
      <TemplateGallery starterOnly />
    </section>
  </div>;
}
