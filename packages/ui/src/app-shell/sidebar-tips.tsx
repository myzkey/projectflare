import { type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** The sidebar is this narrow or less when it shows icons only (the tablet rail, or shrunk on large screens). */
const railWidth = 96;
/** How long the pointer rests on the first item before its name shows; moving on to the next one shows it at once. */
const openDelay = 300;
const gap = 8;

type Tip = { text: string; top: number; left: number };

/** Whether the element shows its name in part only (cut with an ellipsis). */
const truncated = (element: Element) =>
  [element, ...element.querySelectorAll(".truncate")].some((node) => node.scrollWidth > node.clientWidth + 1);

/**
 * The names of the sidebar's items, in a tooltip beside them: in place of the browser's own (which comes late and
 * looks foreign). An item gives its name with `data-tip`. It shows where the sidebar shows icons only, or where the
 * name is cut short; `data-tip-always` shows it in any case (icon-only buttons). It also shows for the keyboard focus,
 * since the icons there have no visible name. One tooltip serves the whole sidebar, drawn over the page so that the
 * sidebar's own scrolling lists do not cut it off.
 */
export function SidebarTips(props: { sidebar: RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = useRef(false);

  useEffect(() => {
    const sidebar = props.sidebar.current;
    if (!sidebar) return;
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const hide = () => {
      clear();
      shown.current = false;
      setTip(null);
    };
    const show = (target: EventTarget | null, delay: number) => {
      const item = target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;
      const text = item?.dataset.tip;
      if (!item || !text || !sidebar.contains(item)) return hide();
      const wanted =
        item.dataset.tipAlways !== undefined || sidebar.getBoundingClientRect().width <= railWidth || truncated(item);
      if (!wanted) return hide();
      const place = () => {
        const box = item.getBoundingClientRect();
        shown.current = true;
        setTip({
          text,
          top: box.top + box.height / 2,
          left: Math.max(box.right, sidebar.getBoundingClientRect().right) + gap,
        });
      };
      clear();
      if (shown.current || delay === 0) place();
      else timer.current = setTimeout(place, delay);
    };

    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "mouse") show(event.target, openDelay);
    };
    const onOut = (event: PointerEvent) => {
      const next = event.relatedTarget instanceof Element ? event.relatedTarget.closest("[data-tip]") : null;
      const from = event.target instanceof Element ? event.target.closest("[data-tip]") : null;
      if (next === from) return;
      if (!next || !sidebar.contains(next)) hide();
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) show(event.target, 0);
    };
    sidebar.addEventListener("pointerover", onOver);
    sidebar.addEventListener("pointerout", onOut);
    sidebar.addEventListener("pointerdown", hide);
    sidebar.addEventListener("focusin", onFocus);
    sidebar.addEventListener("focusout", hide);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      clear();
      sidebar.removeEventListener("pointerover", onOver);
      sidebar.removeEventListener("pointerout", onOut);
      sidebar.removeEventListener("pointerdown", hide);
      sidebar.removeEventListener("focusin", onFocus);
      sidebar.removeEventListener("focusout", hide);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [props.sidebar]);

  if (!tip) return null;
  return createPortal(
    // The item's accessible name already says this: the tooltip is for the eye only.
    <div
      aria-hidden
      style={{ top: tip.top, left: tip.left }}
      className="pointer-events-none fixed z-50 max-w-64 -translate-y-1/2 rounded-md bg-fg px-2 py-1 text-sm font-medium whitespace-nowrap text-surface shadow-md motion-safe:animate-fade-in"
    >
      {tip.text}
    </div>,
    document.body,
  );
}
