import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Columns can be hidden when the table's own container is narrow.
 * - "sm": hidden below ~36rem of container width
 * - "md": hidden below ~42rem of container width
 */
type HideWhenNarrow = "sm" | "md";

const hideClass: Record<HideWhenNarrow, string> = {
  sm: "hidden @xl:table-cell",
  md: "hidden @2xl:table-cell",
};

const widthClass = {
  xs: "w-20",
  sm: "w-24 @xl:w-32",
  md: "w-28",
} as const;

export function Table({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="@container">
      <div className="overflow-x-auto rounded-lg border border-zinc-200">
        <table aria-label={label} className="w-full border-collapse text-sm @xl:min-w-[560px]">
          {children}
        </table>
      </div>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-zinc-200 bg-zinc-50/80">
      <tr>{children}</tr>
    </thead>
  );
}

export function TableHeaderCell(props: {
  children: ReactNode;
  width?: keyof typeof widthClass;
  hideWhenNarrow?: HideWhenNarrow;
  primary?: boolean;
}) {
  return (
    <th
      className={cn(
        "px-3 py-2 text-start text-xs font-medium whitespace-nowrap text-zinc-500",
        props.primary && "ps-4",
        props.width && widthClass[props.width],
        props.hideWhenNarrow && hideClass[props.hideWhenNarrow],
      )}
    >
      {props.children}
    </th>
  );
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-zinc-100">{children}</tbody>;
}

export function TableRow(props: { children: ReactNode; selected?: boolean; accentColor?: string }) {
  return (
    <tr
      aria-selected={props.selected}
      className={cn(
        "bg-white align-middle transition-colors hover:bg-zinc-50",
        props.selected && "bg-brand-50/70 hover:bg-brand-50/70",
      )}
      style={props.accentColor ? ({ "--row-accent": props.accentColor } as CSSProperties) : undefined}
    >
      {props.children}
    </tr>
  );
}

export function TableCell(props: {
  children: ReactNode;
  /** The main column: takes the remaining width and shows the row's accent color. */
  primary?: boolean;
  hideWhenNarrow?: HideWhenNarrow;
  tight?: boolean;
  /** The full text, shown as a tooltip when the cell's content is cut short. */
  title?: string;
}) {
  if (props.primary) {
    return (
      <td className="relative w-full max-w-0 py-2.5 ps-4 pe-3">
        <span
          aria-hidden
          className="absolute inset-y-2 start-0 w-[3px] rounded-e bg-(--row-accent,var(--color-zinc-300))"
        />
        {props.children}
      </td>
    );
  }
  return (
    <td
      title={props.title}
      className={cn(
        "max-w-32 py-2.5 text-[13px] whitespace-nowrap text-zinc-600",
        props.tight ? "px-1.5" : "px-2 @xl:px-3",
        props.hideWhenNarrow && hideClass[props.hideWhenNarrow],
      )}
    >
      {props.children}
    </td>
  );
}

/** The clickable title of a row, with optional nesting depth and extra content (e.g. tags) below. */
export function RowTitle(props: {
  title: string;
  depth?: number;
  active?: boolean;
  onClick(): void;
  /** For a row with child rows: a button that shows or hides them. */
  toggle?: { expanded: boolean; count: number; label: string; onToggle(): void };
  children?: ReactNode;
}) {
  const depth = props.depth ?? 0;
  return (
    <div className="flex min-w-0 items-start gap-1" style={{ paddingInlineStart: depth * 20 }}>
      {props.toggle ? (
        <button
          type="button"
          aria-expanded={props.toggle.expanded}
          aria-label={props.toggle.label}
          title={props.toggle.label}
          className="-ms-1 inline-flex h-5 shrink-0 cursor-pointer items-center gap-0.5 rounded px-0.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
          onClick={props.toggle.onToggle}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "size-4 transition-transform rtl:-scale-x-100",
              props.toggle.expanded && "rotate-90 rtl:rotate-90",
            )}
          />
          <span className="min-w-3 text-[11px] font-medium tabular-nums">{props.toggle.count}</span>
        </button>
      ) : (
        depth > 0 && (
          <span aria-hidden className="h-5 shrink-0 text-zinc-300">
            └
          </span>
        )
      )}
      <button type="button" className="grid min-w-0 flex-1 cursor-pointer gap-1 text-start" onClick={props.onClick}>
        <span
          title={props.title}
          className={cn("truncate font-medium text-zinc-900 hover:text-brand-700", props.active && "text-brand-700")}
        >
          {props.title}
        </span>
        {props.children}
      </button>
    </div>
  );
}

export function TablePlaceholder() {
  return <span className="text-zinc-300">—</span>;
}
