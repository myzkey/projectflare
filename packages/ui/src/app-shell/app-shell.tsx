import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Avatar } from "../avatar/avatar";
import { cn } from "../lib/cn";

export type AppShellProps = {
  brand: ReactNode;
  /** An icon button beside the brand, such as the notifications bell. */
  brandAction?: ReactNode;
  /** Large screens: a bar across the top of the page, beside the sidebar (e.g. a project's title and tabs). */
  header?: ReactNode;
  /** Above the navigation: what the navigation is about, such as a <Switcher> of projects. */
  switcher?: ReactNode;
  nav: ReactNode;
  /** Extra sidebar content under the navigation, such as <NavSection>. */
  sections?: ReactNode;
  footer?: ReactNode;
  /** Small screens: the main pages as a tab bar at the bottom, made of <BottomNavItem>. A menu button is added at its end. */
  bottomNav?: ReactNode;
  /** Accessible names of the menu buttons on small screens. */
  menuLabel: string;
  closeMenuLabel: string;
  /** Large screens: names of the button that shrinks the sidebar to icons and widens it again. */
  collapseLabel?: string;
  expandLabel?: string;
  /** Identifies the current page (e.g. its path). The drawer closes when it changes. */
  location?: string;
  children: ReactNode;
};

/**
 * Large screens: a sidebar. Small screens: a top bar whose hamburger button opens the sidebar as a drawer,
 * and an optional tab bar at the bottom like a native app.
 */
export function AppShell({
  brand,
  brandAction,
  header,
  switcher,
  nav,
  sections,
  footer,
  bottomNav,
  menuLabel,
  closeMenuLabel,
  collapseLabel,
  expandLabel,
  location,
  children,
}: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(collapsedKey, collapsed ? "0" : "1");
    } catch {
      // Storage may be unavailable (private mode); the choice then lasts for this visit only.
    }
  };
  // Closing is the point of watching the location.
  // oxlint-disable-next-line react-hooks/exhaustive-deps, react/set-state-in-effect
  useEffect(() => setMenuOpen(false), [location]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <div
      data-sidebar={collapsed ? "collapsed" : "expanded"}
      // --sidebar is the sidebar's width; bars fixed beside it (BottomBar) start after it.
      className="group/shell min-h-screen lg:grid lg:grid-cols-[var(--sidebar)_minmax(0,1fr)] lg:[--sidebar:15.5rem] lg:data-[sidebar=collapsed]:[--sidebar:4rem]"
    >
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface/85 px-2 backdrop-blur-md lg:hidden">
        <button
          type="button"
          aria-label={menuLabel}
          aria-expanded={menuOpen}
          className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md text-zinc-700 transition hover:bg-zinc-100 [&_svg]:size-5"
          onClick={() => setMenuOpen(true)}
        >
          <Menu />
        </button>
        <div className="min-w-0">{brand}</div>
      </header>

      {menuOpen && (
        <button
          type="button"
          aria-label={closeMenuLabel}
          tabIndex={-1}
          className="fixed inset-0 z-30 cursor-default bg-zinc-950/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-40 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto border-e border-line bg-subtle px-2.5 pt-3 pb-3.5 shadow-xl transition-transform duration-200",
          "lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-auto lg:max-w-none lg:translate-x-0 lg:overflow-visible lg:shadow-none",
          "lg:group-data-[sidebar=collapsed]/shell:px-2",
          !menuOpen && "max-lg:invisible max-lg:-translate-x-full max-lg:rtl:translate-x-full",
        )}
      >
        <div className="flex items-center gap-1 ps-1.5 lg:group-data-[sidebar=collapsed]/shell:flex-col lg:group-data-[sidebar=collapsed]/shell:ps-0">
          <div className="min-w-0 flex-1">{brand}</div>
          {brandAction}
          {collapseLabel && expandLabel && (
            <button
              type="button"
              aria-label={collapsed ? expandLabel : collapseLabel}
              title={collapsed ? expandLabel : collapseLabel}
              aria-expanded={!collapsed}
              className="hidden size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-subtle transition hover:bg-todo-bg hover:text-fg lg:inline-flex [&_svg]:size-4"
              onClick={toggleCollapsed}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
          )}
          <button
            type="button"
            aria-label={closeMenuLabel}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/60 lg:hidden [&_svg]:size-4"
            onClick={() => setMenuOpen(false)}
          >
            <X />
          </button>
        </div>
        {switcher}
        {nav}
        {sections && <div className="flex min-h-0 flex-1 flex-col">{sections}</div>}
        {footer && <div className="mt-auto grid min-w-0 shrink-0 gap-px">{footer}</div>}
      </aside>

      <div className="flex min-w-0 flex-col">
        {header && <div className="border-b border-line bg-surface px-4 sm:px-6">{header}</div>}
        <main className={cn("mx-auto w-full max-w-[1440px] min-w-0 px-4 py-5 sm:px-6", bottomNav && "pb-24 lg:pb-6")}>
          {children}
        </main>
      </div>

      {bottomNav && (
        <nav
          aria-label={menuLabel}
          className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          {bottomNav}
          <BottomNavItem icon={<Menu />} label={menuLabel} active={menuOpen} onClick={() => setMenuOpen(true)} />
        </nav>
      )}
    </div>
  );
}

/** A tab of the bottom bar on small screens. */
export function BottomNavItem(props: { icon: ReactNode; label: string; active: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      className={cn(
        "flex h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-fg-subtle transition [&_svg]:size-5",
        props.active && "text-fg",
      )}
      onClick={props.onClick}
    >
      {props.icon}
      <span className="max-w-full truncate px-1">{props.label}</span>
    </button>
  );
}

export function Brand({ name, tagline }: { name: string; tagline?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {/* An ink tile with a small flame: the one place, with focus and today, where orange shows. */}
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-ink">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3c1.5 3.2 5.5 5.4 5.5 10a5.5 5.5 0 0 1-11 0c0-2.4 1.2-3.7 2.3-4.8.3 1.6 1 2.6 2.2 3.1C10.6 8.5 11.2 5.6 12 3z"
            fill="var(--color-focus)"
          />
        </svg>
      </span>
      <div className="min-w-0 lg:group-data-[sidebar=collapsed]/shell:hidden">
        <strong className="block truncate text-base leading-tight font-semibold text-fg">{name}</strong>
        {tagline && <small className="block truncate text-xs leading-snug text-fg-subtle">{tagline}</small>}
      </div>
    </div>
  );
}

/** The search box of the sidebar: a button that opens the command palette, with its shortcut. */
export function SearchButton(props: { label: string; shortcut?: string; onClick(): void }) {
  return (
    <button
      type="button"
      title={props.label}
      className="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border border-control bg-surface ps-2.5 pe-2 text-base text-fg-subtle transition hover:border-line-strong lg:group-data-[sidebar=collapsed]/shell:justify-center lg:group-data-[sidebar=collapsed]/shell:px-0 [&_svg]:size-[15px] [&_svg]:shrink-0"
      onClick={props.onClick}
    >
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <span className="flex-1 truncate text-start lg:group-data-[sidebar=collapsed]/shell:sr-only">{props.label}</span>
      {props.shortcut && (
        <kbd className="rounded-sm border border-b-2 border-line bg-surface px-1.5 font-sans text-xs font-medium text-fg-muted lg:group-data-[sidebar=collapsed]/shell:hidden">
          {props.shortcut}
        </kbd>
      )}
    </button>
  );
}

export function NavMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="grid gap-px">
      {children}
    </nav>
  );
}

export function NavItem(props: {
  label: string;
  active: boolean;
  onClick(): void;
  icon?: ReactNode;
  /** A colour square in place of an icon, e.g. a project's colour. */
  swatch?: string;
  /** A number at the end, such as open tasks or unread notifications. */
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      title={props.label}
      className={cn(
        "lg:group-data-[sidebar=collapsed]/shell:justify-center lg:group-data-[sidebar=collapsed]/shell:px-0",
        "flex h-8 min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-base whitespace-nowrap text-fg-muted transition hover:bg-todo-bg hover:text-fg [&_svg]:size-4 [&_svg]:shrink-0",
        props.active && "bg-muted font-medium text-fg hover:bg-muted",
      )}
      onClick={props.onClick}
    >
      {props.swatch ? (
        <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: props.swatch }} />
      ) : (
        props.icon
      )}
      {/* Kept for screen readers when the sidebar shows icons only. */}
      <span className="flex-1 truncate text-start lg:group-data-[sidebar=collapsed]/shell:sr-only">{props.label}</span>
      {props.count !== undefined && props.count > 0 && (
        <span className="text-xs font-semibold text-fg-subtle tabular-nums lg:group-data-[sidebar=collapsed]/shell:hidden">
          {props.count}
        </span>
      )}
    </button>
  );
}

/**
 * The signed-in person at the foot of the sidebar. With onClick it opens their own settings;
 * in the collapsed sidebar only the avatar shows.
 */
export function UserCard(props: {
  caption: string;
  name?: string;
  detail?: string;
  label?: string;
  active?: boolean;
  onClick?(): void;
}) {
  const body = (
    <>
      <Avatar name={props.name || props.detail || "?"} size="sm" />
      <span className="grid min-w-0 lg:group-data-[sidebar=collapsed]/shell:sr-only">
        <span className="sr-only">{props.caption}</span>
        <strong className="truncate text-sm font-medium">{props.name}</strong>
        <span className="truncate text-xs text-fg-subtle">{props.detail}</span>
      </span>
    </>
  );
  const className =
    "mt-1.5 flex w-full min-w-0 items-center gap-2.5 rounded-md border-t border-line px-2.5 pt-2.5 pb-1 text-start lg:group-data-[sidebar=collapsed]/shell:justify-center lg:group-data-[sidebar=collapsed]/shell:px-0";
  if (!props.onClick) return <section className={className}>{body}</section>;
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-current={props.active ? "page" : undefined}
      className={cn(className, "cursor-pointer transition hover:bg-todo-bg", props.active && "bg-muted")}
      onClick={props.onClick}
    >
      {body}
    </button>
  );
}

/** A titled group of navigation items in the sidebar. */
export function NavSection(props: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-0.5">
      <header className="flex h-6 items-center justify-between ps-2.5 pe-1 lg:group-data-[sidebar=collapsed]/shell:hidden">
        <h2 className="text-xs font-semibold tracking-[0.02em] text-fg-subtle">{props.title}</h2>
        {props.action}
      </header>
      <div className="-mx-1 grid content-start gap-px overflow-y-auto px-1 pb-1">{props.children}</div>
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
      className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-fg-subtle transition hover:bg-todo-bg hover:text-fg [&_svg]:size-3.5"
      onClick={props.onClick}
    >
      {props.icon}
    </button>
  );
}

const collapsedKey = "projectflare.sidebar-collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(collapsedKey) === "1";
  } catch {
    return false;
  }
}
