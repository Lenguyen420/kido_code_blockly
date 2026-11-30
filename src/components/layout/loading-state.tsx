import { LoaderCircle } from "lucide-react";

export function LoadingState({ message = "Đang tải nội dung…" }: { message?: string }) {
  return (
    <div className="flex min-h-36 items-center gap-3 rounded-2xl border border-border bg-card p-6 text-muted-foreground" role="status">
      <LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden="true" /> {message}
    </div>
  );
}
