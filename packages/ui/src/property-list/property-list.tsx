import type { ComponentProps, ReactNode } from "react";

export type PropertyListProps = {
  /** Names the list as a region. */
  label: string;
  items: Array<{ label: string; value: ReactNode }>;
};

/** An item's properties as label/value rows: a narrow label column, values that can be edited in place. */
export function PropertyList({ label, items }: PropertyListProps) {
  return (
    <section aria-label={label}>
      <dl className="m-0 grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-0.5">
        {items.map((item) => (
          <div key={item.label} className="contents">
            <dt className="flex h-[30px] items-center text-sm text-fg-subtle">{item.label}</dt>
            <dd className="m-0 flex min-h-[30px] min-w-0 flex-wrap items-center gap-1.5 text-base">{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export type PropertyInputProps = Omit<ComponentProps<"input">, "className" | "style" | "aria-label" | "size"> & {
  label: string;
};

/** A field that looks like plain text until hovered or focused, for editing a value in a <PropertyList>. */
export function PropertyInput({ label, ...props }: PropertyInputProps) {
  return (
    <input
      aria-label={label}
      className="h-7 max-w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-base text-fg tabular-nums outline-none transition hover:bg-hover focus:border-focus focus:outline-2 focus:-outline-offset-1 focus:outline-focus disabled:hover:bg-transparent"
      {...props}
    />
  );
}
