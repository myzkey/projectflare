import type { ReactNode } from "react";

export type PropertyGridProps = {
  items: Array<{ label: string; value: ReactNode }>;
};

/** Label/value rows in two columns on wide screens, ruled like a form sheet. */
export function PropertyGrid({ items }: PropertyGridProps) {
  return (
    <dl className="grid min-w-0 grid-cols-1 gap-x-8 border-t border-zinc-200 @container sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.label}
          className="grid min-h-11 min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 border-b border-zinc-200 py-1.5"
        >
          <dt className="text-xs font-medium text-zinc-500">{item.label}</dt>
          <dd className="min-w-0 truncate text-sm">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
