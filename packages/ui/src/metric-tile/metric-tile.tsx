import type { ReactNode } from "react";

export type MetricTileProps = {
  label: string;
  /** Already formatted, e.g. "3.2 days" or "—". */
  value: string;
  /** A short explanation under the value. */
  hint?: string;
  icon?: ReactNode;
};

/** A labelled figure that is not a plain count, such as a duration. */
export function MetricTile({ label, value, hint, icon }: MetricTileProps) {
  return (
    <div className="grid min-w-0 content-start gap-1 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-xs">
      <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 [&_svg]:size-3.5">
        {icon}
        {label}
      </span>
      <strong className="truncate text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums">{value}</strong>
      {hint && <span className="text-xs text-pretty text-zinc-400">{hint}</span>}
    </div>
  );
}
