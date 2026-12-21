import type { ReactNode } from "react";
import { Avatar } from "../avatar/avatar";

/** A list of people, such as the members of an organization or project. */
export function PersonList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="grid min-w-0 divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {children}
    </ul>
  );
}

export type PersonRowProps = {
  name: string;
  /** A second line, e.g. the email address. */
  detail?: string;
  /** Short labels after the name, e.g. <Badge>. */
  badges?: ReactNode;
  /** Controls at the end of the row, e.g. a role select and a remove button. */
  actions?: ReactNode;
  /** Makes the name a link-like button, e.g. to the person's own page. */
  onOpen?(): void;
};

export function PersonRow({ name, detail, badges, actions, onOpen }: PersonRowProps) {
  return (
    <li aria-label={name} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:flex-nowrap">
      <Avatar name={name} />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {onOpen ? (
            <button
              type="button"
              className="cursor-pointer truncate text-start text-sm font-medium text-zinc-900 underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
              onClick={onOpen}
            >
              {name}
            </button>
          ) : (
            <strong className="truncate text-sm font-medium text-zinc-900">{name}</strong>
          )}
          {badges}
        </div>
        {detail && <span className="truncate text-xs text-zinc-500">{detail}</span>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 max-sm:ms-11">{actions}</div>}
    </li>
  );
}
