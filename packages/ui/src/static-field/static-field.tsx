import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type StaticFieldProps = {
  label: string;
  /** The value, shown as text: it cannot be edited here. */
  value: ReactNode;
  /** A short note under the value, e.g. why it cannot be changed. */
  hint?: ReactNode;
  /** A control beside the value, such as a copy button. */
  action?: ReactNode;
  /** Monospace on a soft background, for URLs and identifiers. */
  mono?: boolean;
};

/** A labelled read-only value, so it does not look like a field to type in. */
export function StaticField({ label, value, hint, action, mono = false }: StaticFieldProps) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-xs font-medium text-zinc-600">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className={cn(
            "min-w-0 text-sm break-all text-zinc-900",
            mono && "rounded-md bg-zinc-100 px-2.5 py-1.5 font-mono text-xs text-zinc-800",
          )}
        >
          {value}
        </span>
        {action}
      </div>
      {hint && <small className="text-xs text-zinc-500">{hint}</small>}
    </div>
  );
}
