import { Plus } from "lucide-react";
import { type DragEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";

/** The drag data type of a board item; its value is the item's id. */
const ITEM_TYPE = "application/x-board-item";

/**
 * Columns side by side. They share the width (down to a minimum) and scroll sideways when they do not fit;
 * the edges fade where more columns are hidden, and the scrollbar stays visible.
 */
export function Board({ children }: { children: ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    // scrollLeft is negative in right-to-left layouts; its size is the distance from the start.
    const scrolled = Math.abs(element.scrollLeft);
    const max = element.scrollWidth - element.clientWidth;
    const next = { start: scrolled > 1, end: max - scrolled > 1 };
    setHidden((current) => (current.start === next.start && current.end === next.end ? current : next));
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [measure, children]);

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        onScroll={measure}
        className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3 [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300 hover:[&::-webkit-scrollbar-thumb]:bg-zinc-400 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-zinc-100 supports-[not_selector(::-webkit-scrollbar)]:[scrollbar-color:var(--color-zinc-300)_var(--color-zinc-100)] supports-[not_selector(::-webkit-scrollbar)]:[scrollbar-width:thin]"
      >
        {children}
      </div>
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute start-0 top-0 bottom-3 w-10 bg-linear-to-r from-white to-transparent opacity-0 transition-opacity rtl:bg-linear-to-l",
          hidden.start && "opacity-100",
        )}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute end-0 top-0 bottom-3 w-10 bg-linear-to-l from-white to-transparent opacity-0 transition-opacity rtl:bg-linear-to-r",
          hidden.end && "opacity-100",
        )}
      />
    </div>
  );
}

export type BoardColumnProps = {
  title: string;
  color: string;
  count: number;
  /** Makes the column a drop target for <BoardItem>s: called with the dropped item's id. */
  onDropItem?(id: string): void;
  /** Shows an "add" button at the foot of the column, labelled `addLabel`. */
  onAdd?(): void;
  addLabel?: string;
  children: ReactNode;
};

/** A board column, exposed as a region named by its title. */
export function BoardColumn({ title, color, count, onDropItem, onAdd, addLabel, children }: BoardColumnProps) {
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) => Boolean(onDropItem) && event.dataTransfer.types.includes(ITEM_TYPE);

  return (
    // A drop target for dragged cards; changing the status is also possible from each card's own controls.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label={title}
      className={cn(
        "flex max-w-80 min-w-56 flex-1 basis-0 snap-start flex-col rounded-xl bg-zinc-100/80 ring-2 ring-transparent transition",
        over && "bg-zinc-200/70 ring-zinc-400",
      )}
      onDragOver={(event) => {
        if (!accepts(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={(event) => {
        // Leaving for a child of the column is not leaving the column.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (!accepts(event)) return;
        event.preventDefault();
        const id = event.dataTransfer.getData(ITEM_TYPE);
        if (id) onDropItem?.(id);
      }}
    >
      <header className="flex items-center gap-2 px-3 py-2.5 text-[13px] font-semibold">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        <strong className="truncate" title={title}>
          {title}
        </strong>
        <small className="ms-auto text-xs font-medium text-zinc-500">{count}</small>
      </header>
      <div className="grid min-h-16 content-start gap-2 px-2 pb-2">{children}</div>
      {onAdd && (
        <button
          type="button"
          className="mx-2 mb-2 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-zinc-500 transition hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:ring-3 focus-visible:ring-brand-500/40 focus-visible:outline-none"
          onClick={onAdd}
        >
          <Plus aria-hidden className="size-4" />
          {addLabel}
        </button>
      )}
    </section>
  );
}

/** Wraps a card so it can be dragged to another <BoardColumn>. */
/** A card on the board; it can be dragged to another column unless `draggable` is false (e.g. read-only users). */
export function BoardItem({
  id,
  children,
  draggable = true,
}: {
  id: string;
  children: ReactNode;
  draggable?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      draggable={draggable}
      className={cn("cursor-grab active:cursor-grabbing", dragging && "opacity-40")}
      onDragStart={(event) => {
        event.dataTransfer.setData(ITEM_TYPE, id);
        event.dataTransfer.effectAllowed = "move";
        setDragging(true);
      }}
      onDragEnd={() => setDragging(false)}
    >
      {children}
    </div>
  );
}
