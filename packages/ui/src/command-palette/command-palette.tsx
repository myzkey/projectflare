import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "../lib/cn";

export type CommandItem = {
  id: string;
  /** The heading it is listed under, e.g. "Projects". */
  group: string;
  label: string;
  /** Shown before the label: an icon or a colour swatch. */
  leading?: ReactNode;
  /** Shown after the label, e.g. a task's key or project. */
  hint?: string;
  /** Extra words it is found by. */
  keywords?: string;
  onSelect(): void;
};

export type CommandPaletteProps = {
  open: boolean;
  onClose(): void;
  items: CommandItem[];
  label: string;
  placeholder: string;
  emptyLabel: string;
  /** At most this many per group. */
  limit?: number;
};

const normalize = (value: string) => value.normalize("NFKC").toLowerCase();

/**
 * A search box over everything one can jump to (⌘K): type to filter, ↑↓ to move, Enter to open, Esc to close.
 * Empty, it lists the first items of each group.
 */
export function CommandPalette(props: CommandPaletteProps) {
  // Mounted afresh each time it opens, so the search starts empty.
  return props.open ? <OpenPalette {...props} /> : null;
}

function OpenPalette({ onClose, items, label, placeholder, emptyLabel, limit = 6 }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const shown = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const perGroup = new Map<string, number>();
    return items.filter((item) => {
      const text = normalize(`${item.label} ${item.hint ?? ""} ${item.keywords ?? ""}`);
      if (!words.every((word) => text.includes(word))) return false;
      const count = perGroup.get(item.group) ?? 0;
      if (count >= limit) return false;
      perGroup.set(item.group, count + 1);
      return true;
    });
  }, [items, query, limit]);

  const choose = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.onSelect();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") onClose();
    else if (event.key === "ArrowDown") setActive((index) => Math.min(index + 1, shown.length - 1));
    else if (event.key === "ArrowUp") setActive((index) => Math.max(index - 1, 0));
    else if (event.key === "Enter") choose(shown[active]);
    else return;
    event.preventDefault();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        className="absolute inset-0 cursor-default bg-zinc-950/25"
        onClick={onClose}
      />
      {/* A <dialog> element would need showModal(); this one is laid out by hand like Dialog. */}
      <div
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative grid w-full max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-panel"
      >
        <input
          ref={inputRef}
          role="combobox"
          aria-label={label}
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
          placeholder={placeholder}
          value={query}
          className="h-12 border-b border-line bg-transparent px-4 text-md text-fg outline-none placeholder:text-zinc-400"
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        {/* The ARIA combobox pattern: the input keeps the focus and points at the active option. */}
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role */}
        <ul id={listId} role="listbox" aria-label={label} className="max-h-[50vh] overflow-y-auto p-1.5">
          {shown.length === 0 && <li className="px-3 py-6 text-center text-base text-fg-subtle">{emptyLabel}</li>}
          {shown.map((item, index) => (
            <li key={`${item.group}:${item.id}`} role="presentation">
              {(index === 0 || shown[index - 1]?.group !== item.group) && (
                <div role="presentation" className="px-2.5 pt-2 pb-1 text-xs font-semibold text-fg-subtle">
                  {item.group}
                </div>
              )}
              <div
                id={`${listId}-${index}`}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                className={cn(
                  "flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-base text-fg [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-subtle",
                  index === active && "bg-muted",
                )}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(item)}
                onKeyDown={onKeyDown}
              >
                {item.leading}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint && <span className="shrink-0 truncate text-sm text-fg-subtle">{item.hint}</span>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
