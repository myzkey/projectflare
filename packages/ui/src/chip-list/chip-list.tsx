import { cn } from "../lib/cn";

export type ChipListProps = {
  items: string[];
  /** Show items as code identifiers. */
  mono?: boolean;
  label?: string;
};

export function ChipList({ items, mono = false, label }: ChipListProps) {
  if (!items.length) return null;
  return (
    <ul aria-label={label} className="flex min-w-0 flex-wrap gap-1">
      {items.map((item) => (
        <li
          key={item}
          className={cn(
            "inline-flex max-w-full items-center truncate bg-zinc-100 text-zinc-600",
            mono
              ? "rounded px-1.5 py-0.5 font-mono text-[11.5px] text-zinc-700"
              : "rounded-full px-2 text-[11.5px] leading-5",
          )}
        >
          {item}
        </li>
      ))}
    </ul>
  );
}
