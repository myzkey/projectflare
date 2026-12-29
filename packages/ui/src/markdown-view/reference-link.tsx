import type { ReactNode } from "react";

export type ReferenceLinkProps = {
  /** The page of what is referred to (a task's page). */
  href: string;
  /** Shown while the pointer rests on it: e.g. the task's title and status. */
  title?: string;
  /** What is referred to is finished (a task in a done status): struck through, as GitHub shows closed issues. */
  done?: boolean;
  /** A plain click calls this instead of loading the page (moving there in the app); a modified click opens a tab. */
  onNavigate?(): void;
  children: ReactNode;
};

/** A reference in rendered Markdown (#12, PF-3) made a link: give it to MarkdownView's `references.render`. */
export function ReferenceLink(props: ReferenceLinkProps) {
  return (
    <a
      href={props.href}
      title={props.title}
      // MarkdownView's link styles apply; these add to them (its `a` rules are more specific than a class here).
      data-reference-done={props.done ? "" : undefined}
      className="font-medium whitespace-nowrap"
      onClick={(event) => {
        if (!props.onNavigate) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        props.onNavigate();
      }}
    >
      {props.children}
    </a>
  );
}
