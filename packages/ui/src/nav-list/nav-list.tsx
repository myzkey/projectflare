import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function NavList({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <nav aria-label={label} className="-mx-1 grid gap-0.5">
      {children}
    </nav>
  );
}

export type NavListItemProps = {
  title: string;
  description?: string;
  active?: boolean;
  onClick(): void;
};

export function NavListItem({ title, description, active = false, onClick }: NavListItemProps) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      className={cn(
        "grid min-w-0 cursor-pointer gap-px rounded-md px-2.5 py-2 text-start transition hover:bg-zinc-100",
        active && "bg-brand-50 hover:bg-brand-50",
      )}
      onClick={onClick}
    >
      <strong className={cn("truncate text-sm font-medium", active && "text-brand-700")}>{title}</strong>
      {description && <span className="truncate text-xs text-zinc-500">{description}</span>}
    </button>
  );
}
