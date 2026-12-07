import type { ReactNode } from "react";

export type DescriptionListProps = {
  items: Array<{ label: string; value: ReactNode }>;
};

/** Label/value pairs on a soft card, e.g. "before → task". */
export function DescriptionList({ items }: DescriptionListProps) {
  return (
    <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 rounded-lg border border-zinc-200 bg-zinc-50/60 px-3 py-2.5">
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase">{item.label}</dt>
          <dd className="truncate text-sm font-medium">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
