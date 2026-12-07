import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** A chronological list of events, grouped by <FeedGroup>. */
export function Feed({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="feed" aria-label={label} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      {children}
    </div>
  );
}

export function FeedGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
      <h3 className="sticky top-0 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">{label}</h3>
      <ol className="grid min-w-0 grid-cols-[minmax(0,1fr)]">{children}</ol>
    </section>
  );
}

const toneClass = {
  neutral: "bg-zinc-100 text-zinc-500",
  brand: "bg-brand-50 text-brand-600",
  success: "bg-green-50 text-green-600",
  info: "bg-zinc-100 text-zinc-600",
  warning: "bg-amber-50 text-amber-600",
} as const;

export type FeedItemProps = {
  icon: ReactNode;
  title: string;
  /** Usually the time of the event. */
  meta?: string;
  children?: ReactNode;
  tone?: keyof typeof toneClass;
  /** Show the event as not yet seen. */
  unread?: boolean;
};

export function FeedItem({ icon, title, meta, children, tone = "neutral", unread = false }: FeedItemProps) {
  return (
    <li className="group relative grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2.5 py-2">
      <span aria-hidden className="absolute start-[0.8125rem] top-9 bottom-0 w-px bg-zinc-200 group-last:hidden" />
      <span
        className={cn(
          "relative flex size-7 items-center justify-center rounded-full [&_svg]:size-3.5",
          toneClass[tone],
        )}
      >
        {icon}
      </span>
      <article className="grid min-w-0 gap-0.5 pt-0.5">
        <header className="flex min-w-0 items-baseline gap-2">
          <strong className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-900">{title}</strong>
          {unread && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-brand-500" />}
          {meta && <small className="shrink-0 text-[11.5px] text-zinc-400 tabular-nums">{meta}</small>}
        </header>
        {children && <p className="line-clamp-2 text-[12.5px] leading-snug text-zinc-500">{children}</p>}
      </article>
    </li>
  );
}
