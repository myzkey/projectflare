import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** How long the pointer rests on the item before the card shows, and how long it stays after the pointer leaves. */
const openDelay = 450;
const closeDelay = 80;
const gap = 6;
const margin = 8;

/**
 * More about an item, shown in a card while a mouse rests on it (a summary, not actions: the card takes no clicks).
 * Touch and keyboard users open the item itself instead, so the card never stands in the way there. It shows below
 * the item, or above it when there is no room, and goes away when the page scrolls.
 */
export function HoverCard(props: { content: ReactNode; children: ReactNode }) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const later = (next: boolean, delay: number) => {
    clear();
    timer.current = setTimeout(() => {
      // A card that opens is placed again (the item may have moved since the last time).
      if (next) setPlace(null);
      setOpen(next);
    }, delay);
  };

  useEffect(() => clear, []);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  // Placed once its size is known: below the item, flipped above it, kept inside the window.
  useLayoutEffect(() => {
    if (!open || !anchor.current || !card.current) return;
    const item = anchor.current.getBoundingClientRect();
    const { width, height } = card.current.getBoundingClientRect();
    const below = item.bottom + gap;
    const top = below + height + margin > window.innerHeight ? Math.max(margin, item.top - gap - height) : below;
    const left = Math.min(Math.max(margin, item.left), window.innerWidth - width - margin);
    setPlace({ top, left });
  }, [open]);

  return (
    <span
      ref={anchor}
      className="inline-flex min-w-0"
      aria-describedby={open ? id : undefined}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") later(true, openDelay);
      }}
      onPointerLeave={() => later(false, closeDelay)}
      onPointerDown={() => {
        clear();
        setOpen(false);
      }}
    >
      {props.children}
      {open &&
        createPortal(
          <div
            ref={card}
            id={id}
            role="tooltip"
            style={place ?? { top: 0, left: 0, visibility: "hidden" }}
            className="pointer-events-none fixed z-50 w-80 max-w-[calc(100vw-16px)] rounded-lg border border-line bg-surface p-3 text-start shadow-lg motion-safe:animate-fade-in"
          >
            {props.content}
          </div>,
          document.body,
        )}
    </span>
  );
}
