import { SmilePlus } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/cn";

export type Reaction = {
  /** What the app calls it, e.g. "+1". */
  key: string;
  emoji: string;
  count: number;
  /** Whether the viewer gave it: shown pressed, and pressing takes it back. */
  mine: boolean;
  /** Who gave it, for the hover title and screen readers, e.g. "Eve, Bo reacted with 👍". */
  label: string;
};

export type ReactionChoice = { key: string; emoji: string; label: string };

type ReactionBarProps = {
  /** The group's name, e.g. "Reactions". */
  label: string;
  reactions: Reaction[];
  /** What may be given, in order; without it the reactions are only shown (someone who may not react). */
  choices?: ReactionChoice[];
  /** The picker button's name, e.g. "Add reaction". */
  addLabel?: string;
  /** Gives (`give`) or takes back the reaction. */
  onToggle?(key: string, give: boolean): void;
  /** While a change is being saved. */
  busy?: boolean;
};

/**
 * The reactions under a comment: one pill per reaction given, its emoji and count, pressed when the viewer gave it,
 * and a button that opens the set to choose from. Arrow keys move through the set, Escape closes it. With nothing
 * given and nothing to give, nothing is shown.
 */
export function ReactionBar({ label, reactions, choices, addLabel, onToggle, busy }: ReactionBarProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerId = useId();
  const canReact = Boolean(choices?.length && onToggle);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    pickerRef.current?.querySelector<HTMLElement>("button")?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  if (!reactions.length && !canReact) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      // Closes the picker, not the panel around it.
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...(pickerRef.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const move = event.key === "ArrowLeft" || event.key === "ArrowRight" ? (rtl ? -step : step) : step;
    buttons[(index + move + buttons.length) % buttons.length]?.focus();
  };

  return (
    // Escape and the arrow keys move within the picker.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <fieldset aria-label={label} className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0">
        {reactions.map((reaction) =>
          canReact ? (
            <button
              key={reaction.key}
              type="button"
              aria-pressed={reaction.mine}
              aria-label={`${reaction.label} (${reaction.count})`}
              title={reaction.label}
              disabled={busy}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-sm tabular-nums transition disabled:cursor-default max-lg:h-tap",
                reaction.mine
                  ? "border-accent/50 bg-accent-bg text-accent hover:bg-accent-bg/70"
                  : "border-line bg-surface text-fg-muted hover:bg-hover hover:text-fg",
              )}
              onClick={() => onToggle?.(reaction.key, !reaction.mine)}
            >
              <span aria-hidden>{reaction.emoji}</span>
              <span aria-hidden>{reaction.count}</span>
            </button>
          ) : (
            <span
              key={reaction.key}
              title={reaction.label}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2 text-sm text-fg-muted tabular-nums"
            >
              <span aria-hidden>{reaction.emoji}</span>
              <span aria-hidden>{reaction.count}</span>
              <span className="sr-only">{`${reaction.label} (${reaction.count})`}</span>
            </span>
          ),
        )}
        {canReact && (
          <>
            <button
              ref={buttonRef}
              type="button"
              aria-label={addLabel}
              title={addLabel}
              aria-haspopup="true"
              aria-expanded={open}
              aria-controls={open ? pickerId : undefined}
              disabled={busy}
              className={cn(
                "inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-fg-subtle transition hover:bg-hover hover:text-fg disabled:cursor-default max-lg:size-tap [&_svg]:size-4",
                open && "bg-hover text-fg",
              )}
              onClick={() => setOpen(!open)}
            >
              <SmilePlus aria-hidden />
            </button>
            {open && (
              <div
                ref={pickerRef}
                id={pickerId}
                role="toolbar"
                aria-label={addLabel}
                className="absolute start-0 top-full z-40 mt-1 flex animate-reveal gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-panel motion-reduce:animate-none"
              >
                {choices?.map((choice) => {
                  const given = reactions.find((reaction) => reaction.key === choice.key)?.mine ?? false;
                  return (
                    <button
                      key={choice.key}
                      type="button"
                      aria-label={choice.label}
                      aria-pressed={given}
                      title={choice.label}
                      className={cn(
                        "inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-lg transition hover:bg-hover focus-visible:bg-hover focus-visible:outline-none max-md:size-tap",
                        given && "bg-accent-bg",
                      )}
                      onClick={() => {
                        setOpen(false);
                        buttonRef.current?.focus();
                        onToggle?.(choice.key, !given);
                      }}
                    >
                      <span aria-hidden>{choice.emoji}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
