import { useEffect, useId, useState } from "react";
import { cn } from "../lib/cn";

export type DocumentOutlineItem = { id: string; text: string; level: number };

export type DocumentOutlineProps = {
  /** Names the navigation and is shown as its small heading, e.g. "On this page". */
  label: string;
  /** The document's headings in order; each id is an element on the page. */
  items: DocumentOutlineItem[];
};

/** Links to a document's headings; the one being read is marked as the reader scrolls. */
export function DocumentOutline({ label, items }: DocumentOutlineProps) {
  const headingId = useId();
  const [current, setCurrent] = useState<string | null>(null);
  const top = Math.min(...items.map((item) => item.level));

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !items.length) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = items.find((item) => visible.has(item.id));
        if (first) setCurrent(first.id);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const item of items) {
      const element = document.getElementById(item.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [items]);

  if (!items.length) return null;
  const active = current && items.some((item) => item.id === current) ? current : items[0]?.id;

  return (
    <nav aria-labelledby={headingId} className="sticky top-0 flex min-w-0 flex-col gap-2 px-5 py-7 text-sm">
      <h2 id={headingId} className="text-xs font-semibold text-fg-subtle">
        {label}
      </h2>
      <ul className="grid min-w-0 gap-2">
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <a
              href={`#${item.id}`}
              aria-current={item.id === active ? "location" : undefined}
              className={cn(
                "block truncate border-s-2 ps-2.5 no-underline transition",
                item.level > top && "ps-5",
                item.id === active
                  ? "border-ink text-fg"
                  : "border-transparent text-fg-subtle hover:border-line-strong hover:text-fg",
              )}
              title={item.text}
              onClick={(event) => {
                const element = document.getElementById(item.id);
                if (!element) return;
                // Scroll without touching the URL: the app's router owns it.
                event.preventDefault();
                const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
                element.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
                setCurrent(item.id);
              }}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
