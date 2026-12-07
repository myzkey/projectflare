import type { FormEvent, ReactNode } from "react";
import { cn } from "../lib/cn";
import { gapClass, type Space } from "../lib/tokens";

export type FormProps = {
  children: ReactNode;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  /** stack: fields one per line. row: fields side by side; text fields grow, buttons keep their size. */
  layout?: "stack" | "row";
  gap?: Space;
  "aria-label"?: string;
};

export function Form({ children, onSubmit, layout = "stack", gap = "sm", ...rest }: FormProps) {
  return (
    <form
      aria-label={rest["aria-label"]}
      className={cn(
        layout === "row" ? "flex min-w-0 items-start" : "grid min-w-0 grid-cols-[minmax(0,1fr)]",
        gapClass[gap],
      )}
      onSubmit={onSubmit}
    >
      {children}
    </form>
  );
}
