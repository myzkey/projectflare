import { Search } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * A white bar of view controls (search, filters, sorting) right under the page header, spanning the page's width.
 * `end` sits at the far end. `compact`, when given, replaces both on phones: a row of <ToolbarButton>s that open
 * the controls in sheets (docs/design.md, "Responsive").
 */
export function Toolbar({ children, end, compact }: { children: ReactNode; end?: ReactNode; compact?: ReactNode }) {
  return (
    // Its background and line reach the edges of the content area, also where a wide screen leaves room beside the
    // page's maximum width (the app shell clips it there, from md).
    <div className="@container relative isolate -mx-4 -mt-5 mb-5 flex min-w-0 flex-wrap items-center gap-2 md:flex-nowrap border-b border-line bg-surface px-4 py-3 max-md:py-1 sm:-mx-6 sm:px-6 md:before:absolute md:before:-inset-x-[100vw] md:before:inset-y-0 md:before:-bottom-px md:before:-z-10 md:before:border-b md:before:border-line md:before:bg-surface">
      {compact && <div className="-mx-2 flex min-w-0 flex-1 items-center gap-1 md:hidden">{compact}</div>}
      {/* One row from md: the controls scroll sideways when they do not fit, the end stays in view. (Filters are
          native selects, whose lists are not clipped by the scrolling.) */}
      <div
        className={cn("flex min-w-0 flex-1 flex-wrap items-center gap-2 md:flex-nowrap", compact && "max-md:hidden")}
      >
        <div className="-m-0.5 flex min-w-0 flex-1 flex-wrap items-center gap-2 p-0.5 [scrollbar-width:thin] md:flex-nowrap md:overflow-x-auto">
          {children}
        </div>
        {end && <div className="ms-auto flex shrink-0 items-center gap-1.5">{end}</div>}
      </div>
    </div>
  );
}

/**
 * A button of a phone toolbar: an icon, optionally a short text after it, and a count badge (e.g. how many filters
 * are on). At least 44px square. A text that may go (`shrink`) wraps onto a second line, out of sight, when the
 * button is too narrow for it: a word cut down to its first letter tells nothing, the icon alone does.
 */
export function ToolbarButton(props: {
  /** The accessible name and tooltip. */
  label: string;
  icon: ReactNode;
  text?: string;
  /** Lets the text go first when the buttons do not fit (e.g. the current sort order): it is shown whole or not at all. */
  shrink?: boolean;
  count?: number;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      aria-label={props.count ? `${props.label} (${props.count})` : props.label}
      title={props.label}
      aria-haspopup="dialog"
      className={cn(
        "inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-center gap-x-1.5 rounded-md text-base font-medium whitespace-nowrap text-fg-muted transition hover:bg-todo-bg hover:text-fg [&_svg]:size-[18px] [&_svg]:shrink-0",
        (props.text || props.count) && (props.shrink ? "px-2.5" : "min-w-0 px-2.5"),
        props.shrink ? "h-tap shrink flex-wrap overflow-hidden" : "shrink-0",
      )}
      onClick={props.onClick}
    >
      {props.shrink ? <span className="inline-flex h-tap items-center">{props.icon}</span> : props.icon}
      {props.text &&
        (props.shrink ? (
          // A line of the button's full height: when it wraps, it is wholly below the button, which clips it.
          <span aria-hidden className="inline-flex h-tap items-center">
            {props.text}
          </span>
        ) : (
          <span aria-hidden className="min-w-0 truncate">
            {props.text}
          </span>
        ))}
      {props.count ? (
        <span
          aria-hidden
          className="inline-grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-xs leading-none font-semibold text-white tabular-nums"
        >
          {props.count}
        </span>
      ) : null}
    </button>
  );
}

export type SearchFieldProps = Omit<ComponentProps<"input">, "className" | "style" | "type" | "aria-label"> & {
  /** The accessible name; also the placeholder unless one is given. */
  label: string;
};

/** A search box with a magnifier, for toolbars. */
export function SearchField({ label, placeholder, ...props }: SearchFieldProps) {
  return (
    <span className="relative inline-flex min-w-[160px] flex-[0_1_280px] items-center">
      <Search aria-hidden className="pointer-events-none absolute start-2.5 size-4 text-fg-subtle" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        className="h-8 w-full min-w-0 rounded-md border border-control bg-surface ps-8 pe-2.5 text-base max-md:h-tap max-md:text-lg text-fg outline-none transition placeholder:text-zinc-400 hover:border-line-strong focus:border-focus focus:outline-2 focus:-outline-offset-1 focus:outline-focus"
        {...props}
      />
    </span>
  );
}

/**
 * Shown where the toolbar is wide enough for its filters side by side (72rem): the filters themselves. Where it is
 * not, <ToolbarNarrow> takes their place (e.g. a <FilterButton> that opens them in a dialog). By the toolbar's own
 * width, so an open or closed sidebar counts.
 */
export function ToolbarWide({ children }: { children: ReactNode }) {
  return <div className="hidden @6xl:contents motion-safe:[&>*]:animate-fade-in">{children}</div>;
}

/**
 * Shown in place of <ToolbarWide> where the toolbar is narrower. Either side fades in as it takes over (an animation
 * starts again when its element is shown), so resizing the window does not snap from one to the other.
 */
export function ToolbarNarrow({ children }: { children: ReactNode }) {
  return <div className="contents @6xl:hidden motion-safe:[&>*]:animate-fade-in">{children}</div>;
}

/** A chip that opens filters (in a dialog), with how many are on. */
export function FilterButton(props: { label: string; icon: ReactNode; count?: number; onClick(): void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={props.count ? `${props.label} (${props.count})` : props.label}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 pe-2.5 text-sm font-medium whitespace-nowrap transition [&_svg]:size-3.5 [&_svg]:shrink-0",
        filterVariantClass.chip,
      )}
      onClick={props.onClick}
    >
      {props.icon}
      <span aria-hidden>{props.label}</span>
      {props.count ? (
        <span
          aria-hidden
          className="inline-grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-xs leading-none font-semibold text-white tabular-nums"
        >
          {props.count}
        </span>
      ) : null}
    </button>
  );
}

const filterVariantClass = {
  /** A bordered chip, for filters. */
  chip: "h-7 rounded-full border border-control bg-surface ps-2.5 text-[#33332f] hover:bg-hover",
  /** A full-width field with the label at the start and the value at the end, for filters in a dialog. */
  field: "h-9 w-full justify-between rounded-md border border-control bg-surface ps-3 text-[#33332f] hover:bg-hover",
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
        className={cn(
          "select-chevron h-full min-w-0 cursor-pointer truncate bg-transparent pe-6 font-medium text-fg outline-none",
          variant === "field" ? "flex-1 text-end" : "field-sizing-content max-w-48",
        )}
        {...props}
      />
    </label>
  );
}
