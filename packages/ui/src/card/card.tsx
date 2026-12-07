import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const toneClass = {
  default: "border-zinc-200 hover:border-zinc-300",
  selected: "border-brand-500 ring-3 ring-brand-500/15",
  success: "border-green-200 ring-3 ring-green-600/8",
} as const;

const densityClass = {
  compact: "gap-2 p-2.5 rounded-lg",
  regular: "gap-3 p-4 rounded-xl",
} as const;

export type CardProps = {
  children: ReactNode;
  tone?: keyof typeof toneClass;
  density?: keyof typeof densityClass;
};

export function Card({ children, tone = "default", density = "regular" }: CardProps) {
  return (
    <article
      className={cn(
        "grid min-w-0 grid-cols-[minmax(0,1fr)] border bg-white shadow-xs transition",
        toneClass[tone],
        densityClass[density],
      )}
    >
      {children}
    </article>
  );
}

/** A clickable title inside a card. */
export function CardTitleButton({ children, onClick }: { children: ReactNode; onClick(): void }) {
  return (
    <button
      type="button"
      className="cursor-pointer text-start font-medium text-zinc-900 hover:text-brand-700"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export type CardHeaderProps = {
  title: string;
  leading?: ReactNode;
  /** Make the title a button, e.g. to open the item. */
  onClick?(): void;
  /** A short identifier shown under the title, such as an ID and version. */
  subtitle?: string;
  trailing?: ReactNode;
};

export function CardHeader({ title, subtitle, trailing, leading, onClick }: CardHeaderProps) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">
            {onClick ? (
              <button
                type="button"
                className="max-w-full cursor-pointer truncate text-start hover:text-brand-700"
                onClick={onClick}
              >
                {title}
              </button>
            ) : (
              title
            )}
          </h3>
          {subtitle && <small className="block truncate font-mono text-xs text-zinc-500">{subtitle}</small>}
        </div>
      </div>
      {trailing}
    </header>
  );
}
