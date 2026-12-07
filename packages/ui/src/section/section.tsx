import { type ReactNode, useId } from "react";

export type SectionProps = {
  title: string;
  icon?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
};

/** A titled block without its own surface, for use inside panels and dialogs. Exposed as a named region. */
export function Section({ title, icon, meta, children }: SectionProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <header className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0 text-zinc-400 [&_svg]:size-4">{icon}</span>}
        <h3 id={titleId} className="truncate text-[13px] font-semibold text-zinc-900">
          {title}
        </h3>
        {meta && <span className="ms-auto shrink-0 text-xs text-zinc-500">{meta}</span>}
      </header>
      {children}
    </section>
  );
}
