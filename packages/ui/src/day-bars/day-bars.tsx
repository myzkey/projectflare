import { cn } from "../lib/cn";

export type DayBarsItem = {
  key: string;
  /** Under the bar, e.g. "Tue". */
  label: string;
  value: number;
  /** Read aloud and shown as a tooltip, e.g. "Tue 12/22: 4 tasks". */
  title: string;
  /** Today: drawn in ink. */
  current?: boolean;
};

/** A few days side by side as columns with their count on top, e.g. tasks due each day of this week. */
export function DayBars({ items, label }: { items: DayBarsItem[]; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ul aria-label={label} className="m-0 flex h-28 list-none items-end gap-2.5 p-0">
      {items.map((item) => (
        <li
          key={item.key}
          aria-label={item.title}
          title={item.title}
          className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
        >
          <span aria-hidden className={cn("text-xs tabular-nums", item.current ? "text-fg" : "text-fg-subtle")}>
            {item.value}
          </span>
          <span
            aria-hidden
            className={cn("block w-full max-w-7 rounded", item.current ? "bg-ink" : "bg-line-strong")}
            style={{ height: item.value ? Math.max(4, (item.value / max) * 64) : 2 }}
          />
          <span
            aria-hidden
            className={cn("text-xs whitespace-nowrap", item.current ? "font-semibold text-fg" : "text-fg-subtle")}
          >
            {item.label}
          </span>
        </li>
      ))}
    </ul>
  );
}
