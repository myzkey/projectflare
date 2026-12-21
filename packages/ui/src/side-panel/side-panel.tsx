import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../lib/cn";

/**
 * The page's content with a panel docked at its end (e.g. the open item's details). On large screens the two sit
 * side by side and the panel stays in view while the content scrolls; on small screens the panel covers the page.
 */
export function SidePanelLayout({ children, panel }: { children: ReactNode; panel?: ReactNode }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] items-start gap-5",
        panel && "lg:grid-cols-[minmax(0,1fr)_minmax(380px,440px)] 2xl:grid-cols-[minmax(0,1fr)_520px]",
      )}
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">{children}</div>
      {panel}
    </div>
  );
}

export type SidePanelProps = {
  /** The accessible name, e.g. the open item's title. */
  label: string;
  /** Small text at the start of the header, e.g. the item's key and where it belongs. */
  eyebrow?: ReactNode;
  /** Icon buttons in the header, before the close button. */
  actions?: ReactNode;
  closeLabel: string;
  onClose(): void;
  /** Stays at the bottom while the content scrolls, e.g. a comment box. */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * A non-modal panel for <SidePanelLayout>: the page beside it stays usable, and Escape closes it. Below lg it is a
 * sheet over the page (docs/design.md, "Responsive"): the whole screen on phones, 520px wide over a dimmed page on
 * tablets (a tap on the page closes it), with 44px buttons and the footer above the safe area.
 */
export function SidePanel({ label, eyebrow, actions, closeLabel, onClose, footer, children }: SidePanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape inside a menu, dialog or field that handles it itself is not meant for the panel.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("[aria-modal='true']")) return;
      close.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // A scroll back to the top for each item, so a new one does not open half-way down.
  useEffect(() => {
    ref.current?.querySelector("[data-side-panel-body]")?.scrollTo?.({ top: 0 });
  }, [label]);

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-50 bg-ink/40 max-md:hidden lg:hidden" onClick={onClose} />
      <div
        ref={ref}
        // A docked panel, not a modal dialog: the list beside it stays usable.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="dialog"
        aria-label={label}
        className="fixed inset-y-0 end-0 z-50 flex w-full min-w-0 flex-col bg-surface md:w-[520px] md:border-s md:border-line md:shadow-panel lg:sticky lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] lg:w-auto lg:rounded-[10px] lg:border"
      >
        <header className="flex h-12 shrink-0 items-center gap-1.5 border-b border-line-soft ps-5 pe-3 max-lg:h-14 max-lg:ps-4 max-lg:pe-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-fg-subtle">{eyebrow}</div>
          <div className="flex shrink-0 items-center gap-0.5 max-lg:[&_button]:size-tap">
            {actions}
            <button
              type="button"
              aria-label={closeLabel}
              title={closeLabel}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-muted transition hover:bg-todo-bg hover:text-fg"
              onClick={onClose}
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        </header>
        <div
          data-side-panel-body=""
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 max-md:px-4 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-line-soft bg-[#fcfcfb] px-4 py-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:rounded-b-[10px]">
            {footer}
          </div>
        )}
      </div>
    </>
  );
}
