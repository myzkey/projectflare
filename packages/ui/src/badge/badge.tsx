import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const toneClass = {
  neutral: "border-zinc-200 bg-zinc-50 text-zinc-600",
  success: "border-green-200 bg-green-50 text-green-700",
  brand: "border-brand-200 bg-brand-50 text-brand-700",
  danger: "border-red-200 bg-red-50 text-red-700",
} as const;

const sizeClass = {
  sm: "rounded-full px-2 py-0.5 text-xs [&_svg]:size-3",
  /** Matches the height of medium buttons, for headers and toolbars. */
  md: "h-9 rounded-md bg-white px-2.5 text-[13px] text-zinc-700 shadow-xs [&_svg]:size-4 [&_svg]:text-brand-500",
} as const;

export type BadgeProps = {
  children: ReactNode;
  tone?: keyof typeof toneClass;
  size?: keyof typeof sizeClass;
  icon?: ReactNode;
};

export function Badge({ children, tone = "neutral", size = "sm", icon }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 border font-medium whitespace-nowrap",
        toneClass[tone],
        sizeClass[size],
      )}
    >
      {icon}
      {children}
    </span>
  );
}
