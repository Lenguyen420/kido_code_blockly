import Link from "next/link";
import Image from "next/image";
import brandLogo from "@/assets/logo.jpg";

export function Brand() {
  return (
    <Link href="/" aria-label="Kido Code · SkillTripX · Trang chủ" className="flex w-fit shrink-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <Image src={brandLogo} alt="SkillTripX" width={56} height={56} className="stem-brand-logo size-14 rounded-xl border bg-white object-contain" />
      <span>
        <span className="block text-lg leading-tight font-black tracking-tight">Ichi Edu Coder</span>
        <span className="block text-xs font-semibold text-muted-foreground">STEM & Robotics</span>
      </span>
    </Link>
  );
}
