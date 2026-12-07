import type { ReactNode } from "react";

export function Timeline({ children }: { children: ReactNode }) {
  return <div className="grid gap-2.5">{children}</div>;
}

export type TimelineRowProps = {
  label: string;
  /** Start position, 0–100 (%). */
  start: number;
  /** Length, 0–100 (%). */
  span: number;
};

export function TimelineRow({ label, start, span }: TimelineRowProps) {
  const left = Math.max(0, Math.min(100, start));
  const width = Math.max(0, Math.min(span, 100 - left));
  return (
    <div className="grid items-center gap-1.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-3">
      <span className="truncate text-[13px] text-zinc-700">{label}</span>
      <div className="relative h-7 overflow-hidden rounded-md bg-zinc-100 bg-[repeating-linear-gradient(90deg,transparent_0_calc(10%-1px),var(--color-zinc-200)_calc(10%-1px)_10%)]">
        <i
          className="absolute inset-y-1.5 rounded bg-linear-to-r from-brand-400 to-brand-600 shadow-sm"
          style={{ insetInlineStart: `${left}%`, width: `${width}%` }}
        />
      </div>
    </div>
  );
}
