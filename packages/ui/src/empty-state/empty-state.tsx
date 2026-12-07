import type { ReactNode } from "react";

export type EmptyStateProps = {
  children: ReactNode;
};

export function EmptyState({ children }: EmptyStateProps) {
  return (
    <p className="rounded-lg border border-dashed border-zinc-300 bg-white/50 px-3 py-5 text-center text-[13px] text-zinc-400">
      {children}
    </p>
  );
}
