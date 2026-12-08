import { X } from "lucide-react";
import { type ReactNode, useEffect, useId } from "react";

export type DrawerProps = {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  closeLabel: string;
  /** Buttons in the header, before the close button. */
  actions?: ReactNode;
  /** Stays at the bottom of the drawer while the content scrolls, e.g. a comment box. */
  footer?: ReactNode;
  children: ReactNode;
};

/** A panel that slides in from the end side (the right in LTR) over the page. */
export function Drawer({ open, onClose, title, closeLabel, actions, footer, children }: DrawerProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-label={closeLabel}
        className="absolute inset-0 cursor-default bg-zinc-950/25"
        onClick={onClose}
      />
      <div
        // A div rather than <dialog>: open state, focus and Escape are managed here.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-y-0 end-0 grid w-full max-w-2xl animate-[drawer-in_180ms_ease-out] grid-rows-[auto_minmax(0,1fr)_auto] border-s border-zinc-200 bg-white shadow-2xl rtl:animate-[drawer-in-rtl_180ms_ease-out]"
      >
        <header className="flex min-w-0 items-center gap-3 border-b border-zinc-200 bg-white px-5 py-3">
          <h2 id={titleId} className="min-w-0 flex-1 truncate text-[15px] font-semibold">
            {title}
          </h2>
          {actions}
          <button
            type="button"
            aria-label={closeLabel}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
        {footer && <div className="border-t border-zinc-200 bg-white px-4 py-3 sm:px-5">{footer}</div>}
      </div>
    </div>
  );
}
