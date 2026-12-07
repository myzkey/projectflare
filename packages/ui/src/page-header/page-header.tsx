import type { ReactNode } from "react";

export type PageHeaderProps = {
  title: string;
  /** Shown before the title, e.g. an <Avatar>. */
  leading?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, leading, actions }: PageHeaderProps) {
  return (
    <header className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
