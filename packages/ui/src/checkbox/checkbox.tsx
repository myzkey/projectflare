import type { ComponentProps } from "react";

export type CheckboxFieldProps = Omit<ComponentProps<"input">, "className" | "style" | "type"> & {
  label: string;
};

export function CheckboxField({ label, ...props }: CheckboxFieldProps) {
  return (
    <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap text-zinc-500">
      <input type="checkbox" className="size-4 cursor-pointer accent-brand-600" {...props} />
      {label}
    </label>
  );
}
