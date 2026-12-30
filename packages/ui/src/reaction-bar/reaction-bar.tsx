import { SmilePlus } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/cn";

export type Reaction = {
  /** What the app calls it, e.g. "+1". */
  key: string;
  /** The emoji, or for an image (`imageUrl`) its name, e.g. ":ship-it:". */
  emoji: string;
  /** An organization's own emoji: shown as this image. */
  imageUrl?: string;
  count: number;
  /** Whether the viewer gave it: shown pressed, and pressing takes it back. */
  mine: boolean;
  /** Who gave it, for the hover title and screen readers, e.g. "Eve, Bo reacted with 👍". */
  label: string;
};

export type ReactionChoice = { key: string; emoji: string; label: string; imageUrl?: string };

/**
 * An emoji that is an image (an organization's own), at the size of the text around it. With `label` (`:ship-it:`)
 * it stands for itself in text, its name read out and shown on hover; without, its label is given beside it.
 */
export function EmojiImage({ src, size = "md", label }: { src: string; size?: "md" | "lg"; label?: string }) {
  return (
    <img
      src={src}
      alt={label ?? ""}
      title={label}
      loading="lazy"
      decoding="async"
      draggable={false}
      // Not one of a text's images (MarkdownView frames those).
      data-emoji=""
      className={cn(
        "inline-block shrink-0 object-contain align-text-bottom",
        size === "lg" ? "size-8" : "size-[1.25em]",
      )}
    />
  );
}

/** A reaction's face: its image, or its emoji. */
function Face({ emoji, imageUrl }: { emoji: string; imageUrl?: string }) {
  return imageUrl ? <EmojiImage src={imageUrl} /> : <span aria-hidden>{emoji}</span>;
}

/** A search over more than the quick set, in the picker: what is typed, and what it found. */
export type ReactionSearch = {
  /** The box's name and placeholder, e.g. "Search emoji". */
  label: string;
  query: string;
  onQueryChange(query: string): void;
  /** What the query found, shown in place of the quick set while there is a query. */
  results: ReactionChoice[];
  /** Said in place of the results: while they load, or when there are none. */
  status?: string;
};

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
  /** A search box in the picker; without it the picker holds only `choices`. */
  search?: ReactionSearch;
};

/**
 * The reactions under a comment: one pill per reaction given, its emoji and count, pressed when the viewer gave it,
 * and a button that opens the set to choose from, with a search box when `search` is given. Arrow keys move through
 * the set (Down from the box to the first one), Escape closes it. With nothing given and nothing to give, nothing is
 * shown.
 */
export function ReactionBar({ label, reactions, choices, addLabel, onToggle, busy, search }: ReactionBarProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const pickerId = useId();
  const statusId = useId();
  const searching = Boolean(search?.query.trim());
  const shown = searching ? (search?.results ?? []) : (choices ?? []);
  const canReact = Boolean(choices?.length && onToggle);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    pickerRef.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  if (!reactions.length && !canReact) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      // Closes the picker, not the panel around it.
      event.preventDefault();
      closePicker();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const buttons = [...(pickerRef.current?.querySelectorAll<HTMLElement>("[data-choice]") ?? [])];
    // In the search box the arrows move the caret; Down goes to the first emoji.
    if (event.target instanceof HTMLInputElement) {
      if (event.key !== "ArrowDown") return;
      event.preventDefault();
      buttons[0]?.focus();
      return;
    }
    event.preventDefault();
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const move = event.key === "ArrowLeft" || event.key === "ArrowRight" ? (rtl ? -step : step) : step;
    buttons[(index + move + buttons.length) % buttons.length]?.focus();
  };

  function closePicker() {
    setOpen(false);
    search?.onQueryChange("");
    buttonRef.current?.focus();
  }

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
              <Face emoji={reaction.emoji} imageUrl={reaction.imageUrl} />
              <span aria-hidden>{reaction.count}</span>
            </button>
          ) : (
            <span
              key={reaction.key}
              title={reaction.label}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2 text-sm text-fg-muted tabular-nums"
            >
              <Face emoji={reaction.emoji} imageUrl={reaction.imageUrl} />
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
              onClick={() => (open ? closePicker() : setOpen(true))}
            >
              <SmilePlus aria-hidden />
            </button>
            {open && (
              <div
                ref={pickerRef}
                id={pickerId}
                role={search ? "dialog" : "toolbar"}
                aria-label={addLabel}
                className={cn(
                  "absolute start-0 top-full z-40 mt-1 animate-reveal rounded-lg border border-line bg-surface p-1 shadow-panel motion-reduce:animate-none",
                  search ? "w-72 max-w-[calc(100vw-2rem)]" : "flex gap-0.5",
                )}
              >
                {search && (
                  <input
                    type="search"
                    value={search.query}
                    aria-label={search.label}
                    placeholder={search.label}
                    aria-describedby={search.status ? statusId : undefined}
                    className="mb-1 h-8 w-full rounded-md border border-line bg-surface px-2 text-sm text-fg outline-none placeholder:text-fg-subtle focus:border-accent max-md:h-tap"
                    onChange={(event) => search.onQueryChange(event.target.value)}
                  />
                )}
                {search && searching && search.status && (
                  <output id={statusId} className="block px-1 py-2 text-sm text-fg-muted">
                    {search.status}
                  </output>
                )}
                <div
                  role={search ? "toolbar" : undefined}
                  aria-label={search ? addLabel : undefined}
                  className={cn(search ? "grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto" : "contents")}
                >
                  {shown.map((choice) => {
                    const given = reactions.find((reaction) => reaction.key === choice.key)?.mine ?? false;
                    return (
                      <button
                        key={choice.key}
                        type="button"
                        data-choice
                        aria-label={choice.label}
                        aria-pressed={given}
                        title={choice.label}
                        className={cn(
                          "inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-lg transition hover:bg-hover focus-visible:bg-hover focus-visible:outline-none max-md:size-tap",
                          given && "bg-accent-bg",
                        )}
                        onClick={() => {
                          closePicker();
                          onToggle?.(choice.key, !given);
                        }}
                      >
                        <Face emoji={choice.emoji} imageUrl={choice.imageUrl} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
