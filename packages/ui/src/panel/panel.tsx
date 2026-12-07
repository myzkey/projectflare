import { type ReactNode, useId } from "react";
import { cn } from "../lib/cn";

const densityClass = {
  regular: "p-4 sm:p-5",
  compact: "p-3",
} as const;

export type PanelProps = {
  title: ReactNode;
  icon?: ReactNode;
  meta?: ReactNode;
  /** Controls shown at the end of the header, such as view toggles. */
  actions?: ReactNode;
  children: ReactNode;
  density?: keyof typeof densityClass;
};

/** A titled surface. It is exposed as a landmark region named by its title. */
export function Panel({ title, icon, meta, actions, children, density = "regular" }: PanelProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-xl border border-zinc-200 bg-white shadow-xs",
        densityClass[density],
      )}
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-zinc-900">
          {icon && <span className="shrink-0 text-zinc-400 [&_svg]:size-4">{icon}</span>}
          <h2 id={titleId} className="truncate text-sm font-semibold">
            {title}
          </h2>
          {meta && actions && <span className="truncate text-xs text-zinc-500">{meta}</span>}
        </div>
        {actions ? (
          <div className="flex items-center gap-2">{actions}</div>
        ) : (
          meta && <span className="max-w-[50%] truncate text-xs text-zinc-500">{meta}</span>
        )}
      </header>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">{children}</div>
    </section>
  );
}
