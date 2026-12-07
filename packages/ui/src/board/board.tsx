import type { ReactNode } from "react";

export function Board({ children }: { children: ReactNode }) {
  return <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">{children}</div>;
}

export type BoardColumnProps = {
  title: string;
  color: string;
  count: number;
  children: ReactNode;
};

/** A board column, exposed as a region named by its title. */
export function BoardColumn({ title, color, count, children }: BoardColumnProps) {
  return (
    <section aria-label={title} className="flex w-64 shrink-0 snap-start flex-col rounded-xl bg-zinc-100/80">
      <header className="flex items-center gap-2 px-3 py-2.5 text-[13px] font-semibold">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        <strong className="truncate">{title}</strong>
        <small className="ms-auto text-xs font-medium text-zinc-500">{count}</small>
      </header>
      <div className="grid gap-2 px-2 pb-2">{children}</div>
    </section>
  );
}
