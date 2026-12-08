import type { ReactNode } from "react";

export type FieldProps = {
  /** Visible label; it also names the control inside. */
  label: string;
  children: ReactNode;
};

export function Field({ label, children }: FieldProps) {
  return (
    <label className="grid min-w-0 gap-1.5">
      <span className="text-xs font-medium text-zinc-600">{label}</span>
      {children}
    </label>
  );
}
