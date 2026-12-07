import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const toneClass = {
  success: "border-green-200 bg-green-50 text-green-800",
  error: "border-red-200 bg-red-50 text-red-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
} as const;

export type ToastProps = {
  tone?: keyof typeof toneClass;
  children: ReactNode;
  action?: { label: string; onClick(): void };
  /** Announce politely to assistive technology. */
  live?: boolean;
};

export function Toast({ tone = "success", children, action, live = false }: ToastProps) {
  return (
    <div
      role={live ? "status" : undefined}
      className={cn(
        "mb-4 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-sm",
        toneClass[tone],
      )}
    >
      {children}
      {action && (
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-[13px] font-semibold hover:bg-black/5"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
