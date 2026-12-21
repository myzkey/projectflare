import { Search } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * A white bar of view controls (search, filters, sorting) right under the page header, spanning the page's width.
 * `end` sits at the far end.
 */
export function Toolbar({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="-mx-4 -mt-5 mb-5 flex min-w-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-3 sm:-mx-6 sm:px-6">
      {children}
      {end && <div className="ms-auto flex flex-wrap items-center gap-1.5">{end}</div>}
    </div>
  );
}

export type SearchFieldProps = Omit<ComponentProps<"input">, "className" | "style" | "type" | "aria-label"> & {
  /** The accessible name; also the placeholder unless one is given. */
  label: string;
};

/** A search box with a magnifier, for toolbars. */
export function SearchField({ label, placeholder, ...props }: SearchFieldProps) {
  return (
    <span className="relative inline-flex min-w-[180px] flex-[0_1_280px] items-center">
      <Search aria-hidden className="pointer-events-none absolute start-2.5 size-4 text-fg-subtle" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        className="h-8 w-full min-w-0 rounded-md border border-control bg-surface ps-8 pe-2.5 text-base text-fg outline-none transition placeholder:text-zinc-400 hover:border-line-strong focus:border-focus focus:outline-2 focus:-outline-offset-1 focus:outline-focus"
        {...props}
      />
    </span>
  );
}

const filterVariantClass = {
  /** A bordered chip, for filters. */
  chip: "h-7 rounded-full border border-control bg-surface ps-2.5 text-[#33332f] hover:bg-hover",
  /** A quiet button look, for sorting and grouping. */
  ghost: "h-7 rounded-md border border-transparent ps-2.5 text-fg-muted hover:bg-todo-bg hover:text-fg",
} as const;

export type FilterSelectProps = Omit<ComponentProps<"select">, "className" | "style" | "aria-label"> & {
  /** Shown before the value (担当 全員) and used as the accessible name. */
  label: string;
  icon?: ReactNode;
  variant?: keyof typeof filterVariantClass;
};

/** A compact select that reads as "label value", for toolbars. */
export function FilterSelect({ label, icon, variant = "chip", ...props }: FilterSelectProps) {
  return (
    <label
      className={cn(
        "inline-flex max-w-full min-w-0 shrink-0 cursor-pointer items-center gap-1.5 text-sm whitespace-nowrap transition [&_svg]:size-3.5 [&_svg]:shrink-0",
        filterVariantClass[variant],
      )}
    >
      {icon}
      <span className="text-fg-subtle">{label}</span>
      <select
        aria-label={label}
        className="select-chevron field-sizing-content h-full max-w-48 min-w-0 cursor-pointer truncate bg-transparent pe-6 font-medium text-fg outline-none"
        {...props}
      />
    </label>
  );
}
