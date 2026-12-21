import { type ReactNode, useId } from "react";

export type DocumentPanelProps = {
  /** The document's title, shown once as its prominent heading. It also names the region. */
  title: string;
  /** A short line under the title, such as the path and the last edit. */
  meta?: ReactNode;
  /** Controls at the end of the header, such as History and Edit. */
  actions?: ReactNode;
  children: ReactNode;
};

/** A surface for reading a document, e.g. a wiki page: a large title, then the content. */
export function DocumentPanel({ title, meta, actions, children }: DocumentPanelProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-6"
    >
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 id={titleId} className="text-xl font-semibold tracking-tight text-balance text-zinc-950 sm:text-2xl">
            {title}
          </h2>
          {meta && <small className="truncate text-xs text-zinc-500">{meta}</small>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">{children}</div>
    </section>
  );
}
