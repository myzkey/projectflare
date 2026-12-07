import type { ReactNode } from "react";
import { cn } from "../lib/cn";

const columnsClass = {
  lg: "lg:grid-cols-[minmax(0,1fr)_340px]",
  xl: "xl:grid-cols-[minmax(0,1fr)_340px]",
  "2xl": "2xl:grid-cols-[minmax(0,1fr)_300px]",
} as const;

const stickyClass = {
  lg: "lg:sticky lg:top-6",
  xl: "xl:sticky xl:top-6",
  "2xl": "2xl:sticky 2xl:top-6",
} as const;

export type SplitLayoutProps = {
  children: ReactNode;
  aside: ReactNode;
  /** Screen size from which main and aside sit side by side. Below it the aside stacks under the main content. */
  sideBySideFrom?: keyof typeof columnsClass;
  stickyAside?: boolean;
};

export function SplitLayout({ children, aside, sideBySideFrom = "lg", stickyAside = false }: SplitLayoutProps) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-4", columnsClass[sideBySideFrom])}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
      <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4", stickyAside && stickyClass[sideBySideFrom])}>
        {aside}
      </div>
    </div>
  );
}
