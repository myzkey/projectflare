import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type DocumentLayoutProps = {
  /** The list of documents, at the start (e.g. a <TreeNav>). */
  nav: ReactNode;
  /** Beside the document at the end on wide screens, e.g. its outline. Hidden below xl. */
  aside?: ReactNode;
  /** The document itself, or its editor. */
  children: ReactNode;
  /** Pads the document column, for content without its own padding such as an empty state. */
  padded?: boolean;
};

/**
 * A white work area for documents that spans the page under its header: the list of documents, the document,
 * and an optional outline. On small screens the list stacks above the document.
 */
export function DocumentLayout({ nav, aside, children, padded = false }: DocumentLayoutProps) {
  return (
    <div
      className={cn(
        "-mx-4 -mt-5 grid min-h-[calc(100dvh-6.75rem)] min-w-0 grid-cols-[minmax(0,1fr)] border-b border-line bg-surface sm:-mx-6",
        "lg:grid-cols-[240px_minmax(0,1fr)]",
        aside && "xl:grid-cols-[240px_minmax(0,1fr)_200px]",
      )}
    >
      <div className="min-w-0 border-b border-line lg:border-e lg:border-b-0">{nav}</div>
      <div className={cn("min-w-0", padded && "p-6")}>{children}</div>
      {aside && <div className="hidden min-w-0 border-s border-line-soft xl:block">{aside}</div>}
    </div>
  );
}
