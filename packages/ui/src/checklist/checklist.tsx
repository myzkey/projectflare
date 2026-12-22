import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { RowCheckbox } from "../row-checkbox/row-checkbox";
import { cn } from "../lib/cn";

/** Items that are ticked off one by one, such as subtasks. */
export function Checklist({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="m-0 grid list-none grid-cols-[minmax(0,1fr)] p-0">
      {children}
    </ul>
  );
}

export type ChecklistItemProps = {
  title: string;
  checked: boolean;
  /** The checkbox's accessible name. */
  checkLabel: string;
  onCheckedChange(checked: boolean): void;
  /** Opens the item: the rest of the row becomes one button, with a chevron at its end. */
  onOpen?(): void;
  disabled?: boolean;
  /** Before the title, e.g. the item's key. */
  eyebrow?: ReactNode;
  /** At the end of the row, e.g. its state, who and when. */
  trailing?: ReactNode;
};

export function ChecklistItem({
  title,
  checked,
  checkLabel,
  onCheckedChange,
  onOpen,
  disabled,
  eyebrow,
  trailing,
}: ChecklistItemProps) {
  const content = (
    <>
      {eyebrow && <span className="flex shrink-0 items-center">{eyebrow}</span>}
      <span
        title={title}
        className={cn("min-w-0 flex-1 truncate text-start", checked ? "text-fg-subtle line-through" : "text-fg")}
      >
        {title}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-2 text-sm text-fg-subtle">{trailing}</span>}
    </>
  );
  return (
    <li className="flex min-h-9 min-w-0 items-center gap-1.5 border-b border-line-soft last:border-b-0 max-md:min-h-12 max-md:text-md">
      <RowCheckbox
        aria-label={checkLabel}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.currentTarget.checked)}
      />
      {onOpen ? (
        <button
          type="button"
          className="group/open -me-1.5 flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-focus/40 focus-visible:outline-none max-md:min-h-11"
          onClick={onOpen}
        >
          {content}
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-fg-subtle transition-transform group-hover/open:translate-x-0.5 group-hover/open:text-fg rtl:-scale-x-100 rtl:group-hover/open:-translate-x-0.5"
          />
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2 px-1.5">{content}</span>
      )}
    </li>
  );
}
