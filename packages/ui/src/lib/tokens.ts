export type Space = "none" | "xs" | "sm" | "md" | "lg" | "xl";

export const gapClass: Record<Space, string> = {
  none: "gap-0",
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-3",
  lg: "gap-4",
  xl: "gap-6",
};

export type Tone = "default" | "muted" | "subtle" | "brand" | "success" | "warning" | "danger" | "info";

export const toneTextClass: Record<Tone, string> = {
  default: "text-zinc-900",
  muted: "text-zinc-500",
  subtle: "text-zinc-400",
  brand: "text-brand-600",
  success: "text-green-600",
  warning: "text-amber-600",
  danger: "text-red-600",
  info: "text-zinc-500",
};

export const fieldClass =
  "block w-full min-w-0 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-900 shadow-xs outline-none transition placeholder:text-zinc-400 hover:border-zinc-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 disabled:cursor-not-allowed disabled:opacity-60";
