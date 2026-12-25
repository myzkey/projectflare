import { cn } from "../lib/cn";
import { Swatch } from "../swatch/swatch";

const tagClass =
  "inline-flex h-5 max-w-40 shrink-0 items-center gap-1 truncate rounded border border-line bg-subtle px-1.5 text-xs leading-none font-normal whitespace-nowrap text-fg-muted";

/**
 * Short labels on an item, as small squared tags. A `category` comes first, marked with its colour. `oneLine` keeps
 * them on one line, cutting off what doesn't fit.
 */
export function TagList({
  items,
  category,
  label,
  oneLine = false,
}: {
  items: string[];
  category?: { name: string; color?: string | null } | null;
  label?: string;
  oneLine?: boolean;
}) {
  if (!items.length && !category) return null;
  return (
    <ul
      aria-label={label}
      className={cn("m-0 flex min-w-0 list-none gap-1 p-0", oneLine ? "flex-nowrap overflow-hidden" : "flex-wrap")}
    >
      {category && (
        <li title={category.name} className={tagClass}>
          {category.color && <Swatch color={category.color} size="sm" />}
          <span className="truncate">{category.name}</span>
        </li>
      )}
      {items.map((item) => (
        <li key={item} title={item} className={tagClass}>
          {item}
        </li>
      ))}
    </ul>
  );
}
