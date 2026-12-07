import type { ReactNode } from "react";

const sizeClass = {
  /** Thumbnails and small tiles. */
  sm: "grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2.5",
  /** Number tiles. */
  stats: "grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5",
  /** Full panels. */
  lg: "grid items-start gap-4 lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2 2xl:grid-cols-3 2xl:[&>:last-child:nth-child(odd)]:col-span-1",
} as const;

export type CardGridProps = {
  children: ReactNode;
  size?: keyof typeof sizeClass;
};

export function CardGrid({ children, size = "lg" }: CardGridProps) {
  return <div className={sizeClass[size]}>{children}</div>;
}
