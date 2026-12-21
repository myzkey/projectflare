import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Avatar } from "../avatar/avatar";
import { cn } from "../lib/cn";

export type AppShellProps = {
  brand: ReactNode;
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
      className="group/shell min-h-screen lg:grid lg:grid-cols-[var(--sidebar)_minmax(0,1fr)] lg:[--sidebar:15rem] lg:data-[sidebar=collapsed]:[--sidebar:4rem]"
    >
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-zinc-200 bg-white/85 px-2 backdrop-blur-md lg:hidden">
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
          "fixed inset-y-0 start-0 z-40 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-e border-zinc-200 bg-white px-3 py-5 shadow-xl transition-transform duration-200",
          "lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-auto lg:max-w-none lg:translate-x-0 lg:overflow-visible lg:bg-white lg:shadow-none",
          "lg:group-data-[sidebar=collapsed]/shell:px-2",
          !menuOpen && "max-lg:invisible max-lg:-translate-x-full max-lg:rtl:translate-x-full",
        )}
      >
        <div className="mb-6 flex items-center justify-between gap-2 px-2 lg:group-data-[sidebar=collapsed]/shell:flex-col lg:group-data-[sidebar=collapsed]/shell:px-0">
          {brand}
          {collapseLabel && expandLabel && (
            <button
              type="button"
              aria-label={collapsed ? expandLabel : collapseLabel}
              title={collapsed ? expandLabel : collapseLabel}
              aria-expanded={!collapsed}
              className="hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 lg:inline-flex [&_svg]:size-4"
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
        {footer && <div className="mt-auto min-w-0 shrink-0 border-t border-zinc-200 pt-3">{footer}</div>}
      </aside>

      <main
        className={cn(
          "mx-auto w-full max-w-[1440px] min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-6",
          bottomNav && "pb-24 lg:pb-6",
        )}
      >
        {children}
      </main>

      {bottomNav && (
        <nav
          aria-label={menuLabel}
          className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-zinc-200 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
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
        "flex h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium text-zinc-500 transition [&_svg]:size-5",
        props.active && "text-zinc-950",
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
      <span
        aria-hidden
        className="relative size-7 shrink-0 rounded-lg bg-linear-to-br from-zinc-700 to-zinc-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_2px_6px_rgb(0_0_0/0.2)] after:absolute after:inset-2 after:rounded-full after:bg-white/90"
      />
      <div className="min-w-0 lg:group-data-[sidebar=collapsed]/shell:hidden">
        <strong className="block text-[15px] leading-tight font-semibold tracking-tight">{name}</strong>
        {tagline && <small className="block text-xs leading-snug text-zinc-500">{tagline}</small>}
      </div>
    </div>
  );
}

export function NavMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="grid gap-0.5">
      {children}
    </nav>
  );
}

export function NavItem(props: { icon: ReactNode; label: string; active: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      aria-current={props.active ? "page" : undefined}
      title={props.label}
      className={cn(
        "lg:group-data-[sidebar=collapsed]/shell:justify-center lg:group-data-[sidebar=collapsed]/shell:px-0",
        "flex h-9 min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-md px-2.5 font-medium whitespace-nowrap text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 [&_svg]:size-4 [&_svg]:text-zinc-400",
        props.active && "bg-zinc-100 text-zinc-950 hover:bg-zinc-100 [&_svg]:text-zinc-900",
      )}
      onClick={props.onClick}
    >
      {props.icon}
      {/* Kept for screen readers when the sidebar shows icons only. */}
      <span className="truncate lg:group-data-[sidebar=collapsed]/shell:sr-only">{props.label}</span>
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
      <span className="grid min-w-0 gap-px lg:group-data-[sidebar=collapsed]/shell:sr-only">
        <small className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase">{props.caption}</small>
        <strong className="truncate font-medium">{props.name}</strong>
        <span className="truncate text-zinc-500">{props.detail}</span>
      </span>
    </>
  );
  const className =
    "flex w-full min-w-0 items-center gap-2.5 rounded-md p-1.5 text-start text-[13px] lg:group-data-[sidebar=collapsed]/shell:justify-center";
  if (!props.onClick) return <section className={className}>{body}</section>;
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-current={props.active ? "page" : undefined}
      className={cn(className, "cursor-pointer transition hover:bg-zinc-100", props.active && "bg-zinc-100")}
      onClick={props.onClick}
    >
      {body}
    </button>
  );
}

/** A titled group of navigation items in the sidebar. */
export function NavSection(props: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
      <header className="flex h-7 items-center justify-between ps-2.5 pe-1 lg:group-data-[sidebar=collapsed]/shell:hidden">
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

const collapsedKey = "projectflare.sidebar-collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(collapsedKey) === "1";
  } catch {
    return false;
  }
}
