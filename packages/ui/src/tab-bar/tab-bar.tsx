import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function TabBar({ children, trailing }: { children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-zinc-200">
      {children}
      {trailing}
    </div>
  );
}

export function TabItem(props: { children: ReactNode; active: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-current={props.active ? "true" : undefined}
      className={cn(
        "-mb-px h-9 shrink-0 cursor-pointer border-b-2 px-3 font-medium whitespace-nowrap transition",
        props.active ? "border-brand-500 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-900",
      )}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

/** An icon-only button that sits at the end of a tab bar. */
export function TabAction(props: { label: string; icon: ReactNode; onClick(): void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      className="-mb-px inline-flex h-9 shrink-0 cursor-pointer items-center border-b-2 border-transparent px-2.5 text-zinc-400 transition hover:text-zinc-900 [&_svg]:size-4"
      onClick={props.onClick}
    >
      {props.icon}
    </button>
  );
}
