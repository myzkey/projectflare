import type { ComponentProps } from "react";

export type InlineInputProps = Omit<ComponentProps<"input">, "className" | "style" | "aria-label" | "size"> & {
  label: string;
};

/** A compact labelled text or date field for toolbars, matching InlineSelect. */
export function InlineInput({ label, ...props }: InlineInputProps) {
  return (
    <label className="flex h-9 min-w-0 items-center gap-1.5 rounded-md border border-zinc-200 bg-white ps-2.5 pe-1 shadow-xs focus-within:border-zinc-400">
      <span className="shrink-0 text-xs text-zinc-500">{label}</span>
      <input
        aria-label={label}
        className="h-full w-32 min-w-0 bg-transparent text-[13px] font-medium outline-none placeholder:font-normal placeholder:text-zinc-400"
        {...props}
      />
    </label>
  );
}
