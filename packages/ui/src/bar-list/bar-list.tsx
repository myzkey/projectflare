export type BarListItem = {
  label: string;
  value: number;
  /** Any CSS color. */
  color: string;
};

/** Horizontal bars comparing a few counts, e.g. tasks per status. */
export function BarList({ items, label }: { items: BarListItem[]; label?: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul aria-label={label} className="grid gap-2.5">
      {items.map((item) => (
        <li key={item.label} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2rem] items-center gap-3">
          <span className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-700">
            <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
            <span className="truncate">{item.label}</span>
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-zinc-100">
            <span
              className="block h-full rounded-full transition-[width]"
              style={{ width: `${(item.value / max) * 100}%`, background: item.color }}
            />
          </span>
          <span className="text-end text-[13px] font-medium text-zinc-700 tabular-nums">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}
