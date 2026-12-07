import type { ReactNode } from "react";

/** A small icon + text pair for secondary facts (counts, sizes, dates). */
export function MetaItem({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-[12.5px] text-zinc-500 [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}
