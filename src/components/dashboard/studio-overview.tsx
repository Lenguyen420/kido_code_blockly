import { CodeXml } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { QuickCreate } from "./quick-create";
import { RecentProjects } from "./recent-projects";
import { studioRoutes } from "@/core/navigation/routes";
import { studioPreview } from "@/mocks/studio-preview";
import { cn } from "@/lib/utils";

export function StudioOverview() {
  return (
    <div className="space-y-7">
      <section className="studio-hero relative isolate overflow-hidden rounded-3xl border border-white/10 px-6 py-9 text-white sm:px-10 sm:py-12">
        <Image src="/studio-board.svg" alt="" width={510} height={340} priority
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden h-full w-[51%] object-cover object-left md:block" />
        <div className="max-w-full md:max-w-[53%]">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-blue-100">
            <CodeXml className="size-5" aria-hidden="true" /> STEM · Robotics · IoT
          </p>
          <h1 className="text-4xl leading-tight font-bold tracking-tight text-balance sm:text-5xl">Bắt đầu với<br className="hidden sm:block" /> Kido Code Studio</h1>
          <p className="mt-4 max-w-sm text-base leading-7 text-blue-50">Một không gian để học lập trình, khám phá bo mạch và thử nghiệm ý tưởng Robotics, IoT.</p>
          <QuickCreate />
        </div>
      </section>

      <section aria-labelledby="explore-title">
        <h2 id="explore-title" className="mb-3 text-xl font-bold tracking-tight">Khám phá Studio</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {studioPreview.map(({ route, description, tone }) => {
            const { href, label, icon: Icon } = studioRoutes[route];
            return (
              <Link key={route} href={href} className="group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">
                <span className={cn("mb-3 grid size-10 place-items-center rounded-lg", tone)}><Icon className="size-5" aria-hidden="true" /></span>
                <h3 className="font-semibold group-hover:text-primary">{label}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <RecentProjects />
    </div>
  );
}
