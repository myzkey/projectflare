import type { ComponentProps, CSSProperties, ReactNode } from "react";

export type PillSelectProps = Omit<ComponentProps<"select">, "className" | "style"> & {
  /** Any CSS color. The pill is tinted from it. */
  color: string;
};

/** A select that looks like a colored status label. */
export function PillSelect({ color, ...props }: PillSelectProps) {
  return (
    <select
      style={{ "--pill": color } as CSSProperties}
      className="select-chevron h-7 max-w-full min-w-0 cursor-pointer truncate rounded-full border border-[color-mix(in_oklab,var(--pill)_35%,white)] bg-[color-mix(in_oklab,var(--pill)_12%,white)] ps-2.5 pe-7 text-xs font-medium text-[color-mix(in_oklab,var(--pill)_75%,black)] outline-none transition hover:border-[color-mix(in_oklab,var(--pill)_60%,white)] focus-visible:ring-3 focus-visible:ring-brand-500/20"
      {...props}
    />
  );
}

/** The same colored label, not editable: for showing a value that is changed elsewhere. */
export function Pill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      style={{ "--pill": color } as CSSProperties}
      className="inline-flex h-7 max-w-full min-w-0 items-center truncate rounded-full border border-[color-mix(in_oklab,var(--pill)_35%,white)] bg-[color-mix(in_oklab,var(--pill)_12%,white)] px-2.5 text-xs font-medium text-[color-mix(in_oklab,var(--pill)_75%,black)]"
    >
      {children}
    </span>
  );
}
