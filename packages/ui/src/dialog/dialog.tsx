import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { cn } from "../lib/cn";

const sizes = {
  md: "max-w-lg",
  lg: "max-w-2xl",
} as const;

export function Dialog(props: {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  closeLabel: string;
  size?: keyof typeof sizes;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const { open, onClose } = props;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:items-center sm:p-6">
      <button
        type="button"
        tabIndex={-1}
        aria-label={props.closeLabel}
        className="fixed inset-0 cursor-default bg-zinc-950/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        // A div rather than <dialog>: open state, focus and Escape are managed here.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        // The header stays in view; long content scrolls inside the dialog.
        className={cn(
          "relative grid max-h-[calc(100dvh-2rem)] w-full grid-rows-[auto_minmax(0,1fr)] rounded-xl bg-white shadow-2xl ring-1 ring-zinc-200 sm:max-h-[calc(100dvh-3rem)]",
          sizes[props.size ?? "md"],
        )}
      >
        <header className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5">
          <h2 id={titleId} className="text-[15px] font-semibold">
            {props.title}
          </h2>
          <button
            type="button"
            aria-label={props.closeLabel}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 py-4">{props.children}</div>
      </div>
    </div>
  );
}
