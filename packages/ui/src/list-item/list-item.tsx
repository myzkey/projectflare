import type { ReactNode } from "react";

export type ListItemProps = {
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
};

export function ListItem({ title, meta, children }: ListItemProps) {
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 rounded-lg border border-zinc-200 bg-zinc-50/60 px-3 py-2.5">
      <p className="truncate text-sm font-medium text-zinc-900">{title}</p>
      {meta && <p className="text-xs break-all text-zinc-500">{meta}</p>}
      {children && <div className="mt-1 grid gap-1 text-sm text-zinc-700">{children}</div>}
    </article>
  );
}
