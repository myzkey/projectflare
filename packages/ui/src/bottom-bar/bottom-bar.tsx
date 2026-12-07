import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * A bar fixed to the bottom of the page's main area (beside the sidebar), e.g. a comment box.
 * It leaves room under the page content so nothing is hidden behind it.
 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-44 sm:h-36" />
      <div
        className={cn(
          "fixed inset-x-0 z-20 border-t border-zinc-200 bg-white/95 shadow-[0_-4px_16px_rgb(0_0_0/0.05)] backdrop-blur-md lg:start-(--sidebar)",
          // Small screens have a tab bar at the bottom of the app shell.
          "bottom-[calc(3.5rem+env(safe-area-inset-bottom))] lg:bottom-0",
        )}
      >
        <div className="mx-auto w-full max-w-[1440px] px-4 py-2.5 sm:px-6 lg:px-8">{children}</div>
      </div>
    </>
  );
}
