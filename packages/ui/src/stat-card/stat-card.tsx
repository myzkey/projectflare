import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const toneClass = {
  default: "text-zinc-900",
  danger: "text-red-600",
  warning: "text-amber-600",
  success: "text-green-600",
  brand: "text-brand-600",
} as const;

export type StatCardProps = {
  label: string;
  value: number;
  icon?: ReactNode;
  tone?: keyof typeof toneClass;
  /** Makes the card a button, e.g. to open a filtered list. */
  onClick?(): void;
};

export function StatCard({ label, value, icon, tone = "default", onClick }: StatCardProps) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 [&_svg]:size-3.5">
        {icon}
        {label}
      </span>
      <strong className={cn("text-2xl font-semibold tracking-tight tabular-nums", value > 0 && toneClass[tone])}>
        {value}
      </strong>
    </>
  );
  const className = "grid min-w-0 gap-1 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-start shadow-xs";
  if (!onClick) return <div className={className}>{body}</div>;
  return (
    <button
      type="button"
      className={cn(
        className,
        "cursor-pointer transition hover:border-zinc-300 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-brand-500/25 focus-visible:outline-none",
      )}
      onClick={onClick}
    >
      {body}
    </button>
  );
}
