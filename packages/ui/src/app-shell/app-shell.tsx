import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export type AppShellProps = {
  brand: ReactNode;
  nav: ReactNode;
  /** Extra sidebar content under the navigation, such as <NavSection>. Large screens only. */
  sections?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/** Sidebar on large screens, a sticky top bar with scrollable navigation on small ones. */
export function AppShell({ brand, nav, sections, footer, children }: AppShellProps) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-20 flex flex-col border-b border-zinc-200 bg-white/85 px-3 pt-3 backdrop-blur-md lg:h-screen lg:border-e lg:border-b-0 lg:bg-zinc-50/80 lg:py-5">
        <div className="px-2 lg:mb-6">{brand}</div>
        {nav}
        {sections && <div className="hidden min-h-0 flex-1 flex-col lg:flex">{sections}</div>}
        {footer && (
          <div className="mt-auto hidden min-w-0 shrink-0 border-t border-zinc-200 px-2 pt-4 lg:block">{footer}</div>
        )}
      </aside>
      <main className="mx-auto w-full max-w-[1440px] min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">{children}</main>
    </div>
  );
}

export function Brand({ name, tagline }: { name: string; tagline?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className="relative size-7 shrink-0 rounded-lg bg-linear-to-br from-zinc-700 to-zinc-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_2px_6px_rgb(0_0_0/0.2)] after:absolute after:inset-2 after:rounded-full after:bg-white/90"
      />
      <div className="min-w-0">
        <strong className="block text-[15px] leading-tight font-semibold tracking-tight">{name}</strong>
        {tagline && <small className="block text-xs leading-snug text-zinc-500">{tagline}</small>}
      </div>
    </div>
  );
}

export function NavMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav
      aria-label={label}
      className="-mx-3 mt-2 flex gap-1 overflow-x-auto px-3 pb-2 lg:mx-0 lg:mt-0 lg:grid lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0"
    >
      {children}
    </nav>
  );
}

export function NavItem(props: { icon: ReactNode; label: string; active: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      className={cn(
        "flex h-9 min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium whitespace-nowrap text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 [&_svg]:size-4 [&_svg]:text-zinc-400",
        props.active && "bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200 hover:bg-white [&_svg]:text-brand-600",
      )}
      onClick={props.onClick}
    >
      {props.icon}
      <span className="truncate">{props.label}</span>
    </button>
  );
}

export function UserCard(props: { caption: string; name?: string; detail?: string }) {
  return (
    <section className="grid min-w-0 gap-px text-[13px]">
      <small className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase">{props.caption}</small>
      <strong className="truncate font-medium">{props.name}</strong>
      <span className="truncate text-zinc-500">{props.detail}</span>
    </section>
  );
}

/** A titled group of navigation items, shown on large screens only. */
export function NavSection(props: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
      <header className="flex h-7 items-center justify-between ps-2.5 pe-1">
        <h2 className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">{props.title}</h2>
        {props.action}
      </header>
      <div className="-mx-1 grid content-start gap-0.5 overflow-y-auto px-1 pb-1">{props.children}</div>
    </section>
  );
}

/** A small icon-only action for section headers. */
export function NavSectionAction(props: { label: string; icon: ReactNode; onClick(): void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-zinc-400 transition hover:bg-zinc-200/60 hover:text-zinc-900 [&_svg]:size-3.5"
      onClick={props.onClick}
    >
      {props.icon}
    </button>
  );
}
