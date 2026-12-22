import type { ReactNode } from "react";

/**
 * One item's controls on a line, e.g. a milestone's name, date, note and delete button: text fields share the room,
 * dates, notes and buttons keep their size, and the line wraps when it is narrow.
 */
export function ControlRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 [&>*]:shrink-0 [&>input:not([type=date])]:min-w-0 [&>input:not([type=date])]:flex-1 [&>input:not([type=date])]:shrink [&>input:not([type=date])]:basis-48">
      {children}
    </div>
  );
}
