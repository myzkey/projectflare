import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";

const variantClass = {
  primary: "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800",
  secondary: "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50",
  ghost: "border-transparent bg-transparent text-zinc-600 shadow-none hover:bg-zinc-100 hover:text-zinc-900",
  danger: "border-red-200 bg-white text-red-600 hover:bg-red-50",
} as const;

const sizeClass = {
  sm: "h-8 gap-1.5 px-2.5 text-[13px] [&_svg]:size-3.5",
  md: "h-9 gap-2 px-3.5 text-sm [&_svg]:size-4",
} as const;

export type ButtonVariant = keyof typeof variantClass;
export type ButtonSize = keyof typeof sizeClass;

export type ButtonProps = Omit<ComponentProps<"button">, "className" | "style" | "children"> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  fullWidth?: boolean;
  /** Hide the label on small screens and show only the icon. */
  compactLabel?: boolean;
};

export const buttonBaseClass =
  "inline-flex max-w-full min-w-0 shrink-0 cursor-pointer items-center justify-center rounded-md border font-medium whitespace-nowrap shadow-xs outline-none transition focus-visible:ring-3 focus-visible:ring-brand-500/25 disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0";

export function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  fullWidth = false,
  compactLabel = false,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonBaseClass, variantClass[variant], sizeClass[size], fullWidth && "w-full")}
      {...props}
    >
      {icon}
      <span className={cn("truncate", compactLabel && "hidden sm:inline")}>{children}</span>
    </button>
  );
}

export { variantClass as buttonVariantClass };
