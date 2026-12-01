import Link from "next/link";
import { Bot } from "lucide-react";

export function Brand() {
  return (
    <Link href="/" aria-label="Kido Code trang chủ" className="flex w-fit shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <span className="grid size-10 -rotate-6 place-items-center rounded-[0.85rem] bg-[#6237d2] text-white shadow-[0_3px_0_#422193]">
        <Bot className="size-6" aria-hidden />
      </span>
      <span>
        <span className="block text-lg leading-tight font-black tracking-tight">Kido Code</span>
        <span className="block text-xs font-semibold text-muted-foreground">STEM & Robotics</span>
      </span>
    </Link>
  );
}
