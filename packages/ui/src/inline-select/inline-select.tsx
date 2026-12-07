import type { ComponentProps } from "react";

export type InlineSelectProps = Omit<ComponentProps<"select">, "className" | "style" | "aria-label"> & {
  label: string;
};

/** A compact labelled select for toolbars and headers. */
export function InlineSelect({ label, ...props }: InlineSelectProps) {
  return (
    <label className="flex h-9 items-center gap-1.5 rounded-md border border-zinc-200 bg-white ps-2.5 shadow-xs">
      <span className="text-xs text-zinc-500">{label}</span>
      <select
        aria-label={label}
        className="select-chevron h-full cursor-pointer rounded-md bg-transparent pe-8 text-[13px] font-medium outline-none"
        {...props}
      />
    </label>
  );
}
