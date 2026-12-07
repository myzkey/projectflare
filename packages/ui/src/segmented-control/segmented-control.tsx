import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type SegmentedControlProps = {
  label: string;
  children: ReactNode;
};

export function SegmentedControl({ label, children }: SegmentedControlProps) {
  return (
    <fieldset className="inline-flex w-fit gap-0.5 rounded-lg border border-zinc-200 bg-zinc-100 p-0.5">
      <legend className="sr-only">{label}</legend>
      {children}
    </fieldset>
  );
}

export type SegmentedItemProps = {
  children: ReactNode;
  icon?: ReactNode;
  active: boolean;
  onClick(): void;
};

export function SegmentedItem({ children, icon, active, onClick }: SegmentedItemProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-zinc-500 transition hover:text-zinc-900 [&_svg]:size-3.5",
        active && "bg-white text-zinc-900 shadow-sm",
      )}
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  );
}
