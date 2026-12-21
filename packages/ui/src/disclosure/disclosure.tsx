import type { ReactNode } from "react";

export type DisclosureProps = {
  /** The always visible line that opens and closes the content. */
  summary: string;
  children: ReactNode;
  defaultOpen?: boolean;
};

/**
 * Rarely needed settings behind a small toggle (a native <details>).
 * Form controls inside are still part of the form while it is closed.
 */
export function Disclosure({ summary, children, defaultOpen = false }: DisclosureProps) {
  return (
    <details open={defaultOpen} className="min-w-0 text-sm">
      <summary className="w-fit cursor-pointer rounded text-xs font-medium text-zinc-600 select-none hover:text-zinc-900 focus-visible:ring-3 focus-visible:ring-brand-500/25 focus-visible:outline-none">
        {summary}
      </summary>
      <div className="mt-2 grid min-w-0 gap-1.5">{children}</div>
    </details>
  );
}
