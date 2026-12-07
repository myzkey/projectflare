import type { FormEvent, ReactNode } from "react";

export type ComposerProps = {
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  /** Controls above the message, e.g. status or due date to change together with it. */
  fields?: ReactNode;
  /** Before the message, e.g. an attach button. */
  start?: ReactNode;
  /** The message field. It takes the remaining width. */
  children: ReactNode;
  /** After the message, e.g. the send button. */
  end?: ReactNode;
  "aria-label"?: string;
};

/** A message box with optional fields above it, as used for comments. */
export function Composer({ onSubmit, fields, start, children, end, ...rest }: ComposerProps) {
  return (
    <form aria-label={rest["aria-label"]} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" onSubmit={onSubmit}>
      {fields && <div className="flex min-w-0 flex-wrap items-center gap-2">{fields}</div>}
      <div className="flex min-w-0 items-start gap-2">
        {start}
        <div className="min-w-0 flex-1">{children}</div>
        {end}
      </div>
    </form>
  );
}
