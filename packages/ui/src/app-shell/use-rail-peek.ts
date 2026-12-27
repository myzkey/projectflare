import { type FocusEvent, type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

/** The sidebar is this narrow or less when it shows icons only (the tablet rail, or shrunk on large screens). */
export const railWidth = 96;
/** How long the mouse rests on the rail before it opens: one passing over it to the page does not open it. */
export const peekOpenDelay = 200;
/** How long it stays open after the mouse leaves, so a pointer that slips out and back does not make it flicker. */
export const peekCloseDelay = 120;

/** A mouse or trackpad: touch screens keep the rail, whose icons are tapped. */
const canHover = () =>
  typeof window.matchMedia === "function" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

const focusVisible = (target: EventTarget) => {
  try {
    return target instanceof Element && target.matches(":focus-visible");
  } catch {
    return false;
  }
};

/**
 * Whether the rail peeks open: the whole sidebar over the page, without moving it. It opens when the mouse rests on
 * the rail or the keyboard focus moves into it, and closes when both have left, or with Escape. Spread `handlers` on
 * the sidebar.
 */
export function useRailPeek(sidebar: RefObject<HTMLElement | null>) {
  const [peek, setPeek] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hovered = useRef(false);
  const focused = useRef(false);
  /** Closed with Escape: it stays closed until the pointer and the focus have left the sidebar. */
  const dismissed = useRef(false);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const set = (open: boolean, delay = 0) => {
    clear();
    if (delay === 0) setPeek(open);
    else timer.current = setTimeout(() => setPeek(open), delay);
  };
  const isRail = () => {
    const element = sidebar.current;
    return element !== null && element.getBoundingClientRect().width <= railWidth;
  };
  const close = () => set(false);

  useEffect(() => clear, []);

  useEffect(() => {
    if (!peek) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      dismissed.current = true;
      set(false);
    };
    // Past a breakpoint the sidebar may no longer be a rail.
    const onResize = () => set(false);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [peek]);

  const handlers = {
    onPointerEnter(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== "mouse" || !canHover()) return;
      hovered.current = true;
      if (dismissed.current) return;
      // Back before it closed: it stays open.
      if (peek) return clear();
      if (isRail()) set(true, peekOpenDelay);
    },
    onPointerLeave(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== "mouse") return;
      hovered.current = false;
      if (focused.current) return clear();
      dismissed.current = false;
      set(false, peek ? peekCloseDelay : 0);
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      // Only the keyboard's focus: a click focuses what it presses, and a tap must not open it.
      if (!canHover() || !focusVisible(event.target)) return;
      focused.current = true;
      if (dismissed.current) return;
      if (peek || isRail()) set(true);
    },
    onBlur(event: FocusEvent<HTMLElement>) {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      focused.current = false;
      if (hovered.current) return;
      dismissed.current = false;
      set(false);
    },
  };

  return { peek, close, handlers };
}
