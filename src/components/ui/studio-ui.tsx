import type { ReactNode } from "react";

export const panelClass = "rounded-2xl border border-border bg-card p-5";
export const fieldClass = "min-h-10 max-w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring";
export const labelClass = "grid gap-1.5 text-sm font-medium";

export function PageTitle({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <header className="flex flex-wrap items-start justify-between gap-4">
    <div><h1 className="text-3xl font-bold tracking-tight">{title}</h1>
    {description && <p className="mt-2 text-muted-foreground">{description}</p>}</div>
    {children}
  </header>;
}

export function Feedback({ message, error = false }: { message?: string; error?: boolean }) {
  return message ? <p role={error ? "alert" : "status"} className={error ? "text-sm text-red-700 dark:text-red-300" : "text-sm text-muted-foreground"}>{message}</p> : null;
}
