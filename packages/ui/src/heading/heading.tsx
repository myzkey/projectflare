import type { ReactNode } from "react";

const levelClass = {
  1: "text-xl font-semibold tracking-tight text-balance sm:text-2xl",
  2: "text-sm font-semibold",
  3: "text-[15px] font-semibold",
} as const;

export type HeadingProps = {
  children: ReactNode;
  level?: 1 | 2 | 3;
  /** Look of another level, when the document outline and the visual size differ. */
  size?: 1 | 2 | 3;
  id?: string;
};

export function Heading({ children, level = 2, size, id }: HeadingProps) {
  const Tag = `h${level}` as const;
  return (
    <Tag id={id} className={levelClass[size ?? level]}>
      {children}
    </Tag>
  );
}
