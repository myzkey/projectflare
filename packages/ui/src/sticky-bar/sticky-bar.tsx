import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** A bar that stays at the bottom of the scrolling area, e.g. a comment box. */
export function StickyBar({ children, aboveBottomNav = false }: { children: ReactNode; aboveBottomNav?: boolean }) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-1 rounded-xl border border-zinc-200 bg-white/95 p-2.5 shadow-[0_-4px_16px_rgb(0_0_0/0.06)] backdrop-blur-md",
        // Small screens have a tab bar at the bottom of the app shell.
        aboveBottomNav && "max-lg:bottom-16",
      )}
    >
      {children}
    </div>
  );
}
