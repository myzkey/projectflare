import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type PageHeaderProps = {
  title: string;
  /** Shown before the title, e.g. an <Avatar>. */
  leading?: ReactNode;
  /** A short line above the title, such as today's date. */
  eyebrow?: ReactNode;
  /** A line under the title saying what the page shows. */
  description?: ReactNode;
  actions?: ReactNode;
};

/** The title of a page outside a project (my tasks, settings…): 24px, with its actions at the end. */
export function PageHeader({ title, leading, eyebrow, description, actions }: PageHeaderProps) {
  return (
    <header className="mb-5 flex flex-wrap items-end gap-4">
      <div className="flex min-w-0 flex-[1_1_320px] items-center gap-3">
        {leading}
        <div className="grid min-w-0">
          {eyebrow && <div className="text-sm text-fg-subtle tabular-nums">{eyebrow}</div>}
          <h1 className="truncate text-2xl font-semibold tracking-[-0.01em]">{title}</h1>
          {description && <p className="mt-1 text-base text-fg-muted">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * A project's bar across the top of the page: its colour, name and state, actions at the end, and its pages as
 * tabs (<HeaderTab>) underneath.
 */
export function ProjectHeader(props: {
  title: string;
  /** The project's colour. */
  color?: string;
  /** Beside the title, e.g. a state <Badge>. */
  badge?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  tabsLabel?: string;
}) {
  return (
    <header>
      <div className="flex flex-wrap items-center gap-3 pt-3.5 pb-1.5">
        {props.color && (
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-[7px]"
            style={{ background: `color-mix(in oklab, ${props.color} 14%, white)` }}
          >
            <span className="size-2.5 rounded-[3px]" style={{ background: props.color }} />
          </span>
        )}
        <h1 className="min-w-0 truncate text-lg font-semibold">{props.title}</h1>
        {props.badge}
        {props.actions && <div className="ms-auto flex flex-wrap items-center gap-2">{props.actions}</div>}
      </div>
      {props.tabs && (
        <nav aria-label={props.tabsLabel} className="-mb-px flex gap-0.5 overflow-x-auto">
          {props.tabs}
        </nav>
      )}
    </header>
  );
}

/** One page of a project in its header. */
export function HeaderTab(props: { label: string; icon?: ReactNode; active: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      className={cn(
        "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-2.5 text-base whitespace-nowrap transition [&_svg]:size-[15px]",
        props.active ? "border-ink font-medium text-fg" : "border-transparent text-fg-subtle hover:text-fg",
      )}
      onClick={props.onClick}
    >
      {props.icon}
      {props.label}
    </button>
  );
}
