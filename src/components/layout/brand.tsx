import Link from "next/link";
import { SquareCode } from "lucide-react";

export function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/" onClick={onNavigate} aria-label="Kido Code trang chủ" className="flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300">
      <span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-950/40">
        <SquareCode className="size-5" aria-hidden="true" />
      </span>
      <span>
        <span className="block text-lg leading-tight font-bold tracking-tight text-white">Kido Code</span>
        <span className="block text-xs text-slate-400">Không gian STEM</span>
      </span>
    </Link>
  );
}
