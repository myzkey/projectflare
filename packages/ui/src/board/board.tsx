import { type DragEvent, type ReactNode, useState } from "react";
import { cn } from "../lib/cn";

/** The drag data type of a board item; its value is the item's id. */
const ITEM_TYPE = "application/x-board-item";

export function Board({ children }: { children: ReactNode }) {
  return <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">{children}</div>;
}

export type BoardColumnProps = {
  title: string;
  color: string;
  count: number;
  /** Makes the column a drop target for <BoardItem>s: called with the dropped item's id. */
  onDropItem?(id: string): void;
  children: ReactNode;
};

/** A board column, exposed as a region named by its title. */
export function BoardColumn({ title, color, count, onDropItem, children }: BoardColumnProps) {
  const [over, setOver] = useState(false);
  const accepts = (event: DragEvent) => Boolean(onDropItem) && event.dataTransfer.types.includes(ITEM_TYPE);

  return (
    // A drop target for dragged cards; changing the status is also possible from each card's own controls.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label={title}
      className={cn(
        "flex w-64 shrink-0 snap-start flex-col rounded-xl bg-zinc-100/80 ring-2 ring-transparent transition",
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
        <strong className="truncate">{title}</strong>
        <small className="ms-auto text-xs font-medium text-zinc-500">{count}</small>
      </header>
      <div className="grid min-h-16 content-start gap-2 px-2 pb-2">{children}</div>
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
