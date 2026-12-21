import type { ComponentProps } from "react";

export type RowCheckboxProps = Omit<ComponentProps<"input">, "className" | "style" | "type"> & {
  /** Read aloud: the checkbox has no visible label of its own (e.g. the row's title). */
  "aria-label": string;
};

/** A bare checkbox for the start of a table row, e.g. to mark a task done. */
export function RowCheckbox(props: RowCheckboxProps) {
  return (
    <input
      type="checkbox"
      className="m-0 size-[15px] shrink-0 cursor-pointer accent-ink disabled:cursor-not-allowed disabled:opacity-50"
      {...props}
    />
  );
}
