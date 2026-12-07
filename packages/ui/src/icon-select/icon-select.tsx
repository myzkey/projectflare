import type { ComponentProps, ReactNode } from "react";

export type IconSelectProps = Omit<ComponentProps<"select">, "className" | "style"> & {
  icon: ReactNode;
};

/** A borderless select led by an icon, for dense rows. */
export function IconSelect({ icon, ...props }: IconSelectProps) {
  return (
    <span className="relative inline-flex h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-xs text-zinc-700 transition hover:bg-zinc-100">
      {icon}
      <select className="min-w-0 cursor-pointer appearance-none bg-transparent outline-none" {...props} />
    </span>
  );
}
