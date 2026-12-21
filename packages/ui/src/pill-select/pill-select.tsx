import type { ComponentProps, CSSProperties, ReactNode } from "react";

export type PillSelectProps = Omit<ComponentProps<"select">, "className" | "style"> & {
  /** Any CSS color. The chip is tinted from it. */
  color: string;
};

const chipColors = "bg-[color-mix(in_oklab,var(--pill)_11%,white)] text-[color-mix(in_oklab,var(--pill)_78%,black)]";

/** A select that looks like a status chip: a dot, the name, on a tint of its colour. */
export function PillSelect({ color, ...props }: PillSelectProps) {
  return (
    <span style={{ "--pill": color } as CSSProperties} className="relative inline-flex max-w-full min-w-0">
      <span
        aria-hidden
        className="pointer-events-none absolute start-2 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-(--pill)"
      />
      <select
        className={`select-chevron h-[22px] max-w-full min-w-0 cursor-pointer truncate rounded-full border-0 ps-[18px] pe-6 text-sm leading-none font-medium outline-none transition hover:brightness-[0.97] [background-position:right_0.4rem_center] ${chipColors}`}
        {...props}
      />
    </span>
  );
}

/** The same chip, not editable: for showing a value that is changed elsewhere. */
export function Pill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      style={{ "--pill": color } as CSSProperties}
      className={`inline-flex h-[22px] max-w-full min-w-0 items-center gap-1.5 truncate rounded-full px-2 text-sm leading-none font-medium whitespace-nowrap ${chipColors}`}
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--pill)" />
      {children}
    </span>
  );
}
