import type { FormEvent, ReactNode } from "react";

export type ComposerProps = {
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  /** Before the box, e.g. the writer's avatar. */
  avatar?: ReactNode;
  /** Controls above the message, e.g. values to change together with it. */
  fields?: ReactNode;
  /** The message field. */
  children: ReactNode;
  /** Under the message, at the start: e.g. an attach button. */
  start?: ReactNode;
  /** Under the message, before `end`: e.g. the keyboard shortcut that sends. */
  hint?: ReactNode;
  /** Under the message, at the end: the send button. */
  end?: ReactNode;
  "aria-label"?: string;
};

/** A message box, as used for comments. ⌘ Enter or Ctrl Enter submits it from anywhere inside. */
export function Composer({ onSubmit, avatar, fields, start, hint, children, end, ...rest }: ComposerProps) {
  return (
    // ⌘ Enter from any field inside submits; the form's own buttons stay the way to do it without a keyboard.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      aria-label={rest["aria-label"]}
      className="flex min-w-0 items-start gap-2.5"
      onSubmit={onSubmit}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }}
    >
      {avatar && <span className="mt-1 shrink-0">{avatar}</span>}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2">
        {fields && <div className="flex min-w-0 flex-wrap items-center gap-2">{fields}</div>}
        {children}
        <div className="flex min-w-0 items-center gap-1">
          {start}
          {hint && <span className="ms-auto me-1.5 text-xs whitespace-nowrap text-fg-subtle">{hint}</span>}
          <span className={hint ? "shrink-0" : "ms-auto shrink-0"}>{end}</span>
        </div>
      </div>
    </form>
  );
}
