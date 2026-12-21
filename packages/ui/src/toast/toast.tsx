import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const toneClass = {
  success: "border-[#cfe6d5] bg-done-bg text-done",
  error: "border-[#f1c4be] bg-danger-bg text-danger",
  warning: "border-[#f0dcae] bg-hold-bg text-hold",
} as const;

const toneIcon = {
  success: CircleCheck,
  error: CircleAlert,
  warning: TriangleAlert,
} as const;

export type ToastProps = {
  tone?: keyof typeof toneClass;
  children: ReactNode;
  action?: { label: string; onClick(): void };
  /** Several controls at the end instead of one action, e.g. small <Button>s. */
  actions?: ReactNode;
  /** Announce politely to assistive technology. */
  live?: boolean;
};

/** A one-line message in a tinted band: the result of an action, a warning or an error. */
export function Toast({ tone = "success", children, action, actions, live = false }: ToastProps) {
  const Icon = toneIcon[tone];
  return (
    <div
      role={live ? "status" : undefined}
      className={cn(
        "mb-4 flex min-h-10 min-w-0 items-center gap-2.5 max-md:flex-wrap rounded-lg border py-1.5 ps-3 pe-1.5 text-base",
        toneClass[tone],
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <div className="min-w-0 flex-1 text-fg max-md:min-w-[12rem]">{children}</div>
      {action && (
        <button
          type="button"
          className="h-7 shrink-0 cursor-pointer rounded-md px-2.5 max-md:h-tap text-sm font-medium whitespace-nowrap text-fg hover:bg-black/5"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}
