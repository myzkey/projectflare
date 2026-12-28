# Design

ProjectFlare's look: ink and cool greys carry the interface, colour only tells states and projects apart, and
orange is kept for the brand mark, focus, "today" and "due soon". Dense by default: 13px body text, 36px table rows, 32px
controls.

The tokens live in `packages/ui/src/styles.css` (`@theme`), so every Tailwind class in `packages/ui` can use them.
Pages in `apps/web` never style anything themselves: they compose `@projectflare/ui` components
(`test/ui-boundary.test.ts` forbids `className` there).

## Colours

| Token (Tailwind name)                            | Value                                 | Use                                            |
| ------------------------------------------------ | ------------------------------------- | ---------------------------------------------- |
| `bg`                                             | #F6F7F9                               | page background, table headers                 |
| `surface`                                        | #FFFFFF                               | panels, tables, cards, inputs                  |
| `sidebar`                                        | #FFFFFF                               | the sidebar (white, like the header)           |
| `subtle`                                         | #F1F3F5                               | tags                                           |
| `muted`                                          | #E9ECEF                               | active navigation item, progress tracks        |
| `hover` / `selected`                             | #F3F5F7 / #EEF1F6                     | hovered button / selected row                  |
| `line` / `line-soft` / `line-strong` / `control` | #E2E5E9 / #ECEFF2 / #CED2D8 / #D8DCE1 | borders; row dividers; strong; input borders   |
| `fg` / `fg-muted` / `fg-subtle`                  | #1B1D21 / #50545C / #636871           | text, three steps (all ≥ 4.5:1)                |
| `ink`                                            | #1B1D21                               | the one primary button, active tab line        |
| `accent` / `accent-bg`                           | #C2410C / #FFF3EB                     | text-safe orange (due today or soon), its tint |
| `focus`                                          | #F97316                               | focus ring, the today line, the brand flame    |
| `danger` / `danger-bg`                           | #B42318 / #FDEDEB                     | overdue, errors, high and urgent priority      |
| `todo` `doing` `review` `done` `hold` (+ `-bg`)  |                                       | state chips: text on tint                      |
| `project-blue` … `project-green`                 | six of like lightness                 | projects (see `projectColor(id)`)              |

The zinc scale is remapped to the cool greys, so older classes follow the palette too; prefer the names above in
new code.

## Type

Inter, then Noto Sans JP; JetBrains Mono for keys (PF-142). `tabular-nums` for figures in columns.

| Class       | Size / line | Use                               |
| ----------- | ----------- | --------------------------------- |
| `text-2xl`  | 24 / 32 600 | page title (outside a project)    |
| `text-xl`   | 20 / 28 600 | panel title, task title in detail |
| `text-lg`   | 16 / 24 600 | project name in its header        |
| `text-md`   | 14 / 22     | wiki body (leading 1.85)          |
| `text-base` | 13 / 20     | default: body, cells, buttons     |
| `text-sm`   | 12 / 18 500 | table headers, chips, meta        |
| `text-xs`   | 11 / 16 500 | keys, counters; never body text   |

## Shape and space

4px steps. Page padding 24px; panel padding 16px; table cells 12px across. Radii: 4px tags and kbd, 6px buttons
and inputs (`rounded-md`), 8px cards and tables (`rounded-lg`), 10px panels, 12px dialogs (`rounded-xl`).
Controls: 32px (`h-8`), small 28px (`h-7`); chips 22px; table rows 36px, header 32px.

## Motion

Calm and quick to answer: one curve, `--ease-smooth` (`cubic-bezier(0.22, 1, 0.36, 1)`), starts fast and settles
slowly. Hover and state changes take 200ms (the default of `transition`). Things that appear take longer and only
come in; they leave at once:

| What                                 | Animation                               | Time  |
| ------------------------------------ | --------------------------------------- | ----- |
| Backdrops                            | `animate-fade-in`                       | 240ms |
| Dialogs, search, centred sheets      | `animate-pop-in` (fade, from 97% size)  | 280ms |
| Sheets on phones                     | `animate-sheet-up`                      | 360ms |
| Drawers and side sheets              | `animate-slide-in-end` / `-start` (RTL) | 340ms |
| A page that opens (`PageTransition`) | `animate-page-in` (fade only)           | 260ms |
| A list that opens (sidebar project)  | `animate-reveal`                        | 240ms |
| Notices (`Toast`)                    | `animate-rise-in`                       | 300ms |
| Progress bars filling                | `transition-[width] duration-500`       | 500ms |

Pages only fade: a transform would move the fixed drawers inside them while it runs. With
`prefers-reduced-motion: reduce` every animation and transition is cut to nothing.

## Mascot

A blank-faced ghost (`Mascot`). It keeps the screens where nothing else is: a page left empty
(`EmptyState mascot`, not lists inside panels), the loading screen, the setup and welcome, and pages that say no
(`FocusScreen mascot`). It floats and blinks where it stands alone, and its eyes follow the pointer; none of it for
anyone who asks for less motion. The logo stays the flame.

## Rules

- One primary button per view (ink). Others are secondary (white, bordered) or ghost.
- States are told by colour, label and a dot together, never colour alone.
- Priority is signal bars (`PriorityBars`); only high and urgent are red.
- Dates in tables are numbers (12/22; with the year when not this year); details add the weekday
  (12/22（火） / Tue, Dec 22). Overdue is red; due today or within the next 4 days (open tasks only) orange.
- Labels sit above fields; errors show as a red border and a sentence.
- Empty states say in one sentence what will appear, with at most one action.
- Japanese and English must both fit: buttons, chips and tabs never wrap (`whitespace-nowrap`) and keep their
  height; columns are sized for English (about 1.4× Japanese); long titles truncate with the full text as a tooltip.
- UI line height 1.5; wiki body 1.85.

## Layout

- Sidebar (`AppShell`): brand, search (⌘K, `CommandPalette`), my tasks, roadmap, inbox, then the projects with
  their colour and open-task count, settings and the signed-in person at the bottom. On desktop it can be shrunk to
  the same 64px icon rail as on tablets (the choice is kept in the browser).
- The rail peeks open: with a mouse or trackpad (`(hover: hover) and (pointer: fine)`), resting on it for 200ms shows
  the whole sidebar (15.5rem, `shadow-panel`) over the page, which does not move; it closes when the pointer leaves.
  Moving the keyboard focus into it opens it too, until the focus leaves; Escape closes it. Touch screens keep the
  rail, whose icons are tapped. While it is open its names are shown, so the rail's tooltips stay away. Components
  style the rail with the `rail` variant (tablet rail or shrunk desktop sidebar, not peeking) and `rail-tablet` (the
  tablet rail alone, with tap-sized icons), both in `packages/ui/src/styles.css`.
- A project's pages are tabs in its header (`ProjectHeader`), with its state (on track / behind) and
  main action. Pages outside a project use the same bar with only their title (and, on phones, the account's avatar before it). Every bar ends with the notifications bell and its unread count (`NotificationButton`), except on phones, whose tab bar has it.

## Responsive

Tailwind's default breakpoints, no others: phones below `md` (768px), tablets `md`–`lg` (1024px), desktop from `lg`.
Colours, type and components stay the same; only the arrangement and the size of what can be tapped change.

| Part                | Phone (base)                                              | Tablet (md)                                                                             | Desktop (lg)                                               |
| ------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Navigation          | bottom tabs: my tasks, projects, search, inbox; a top bar | a 64px icon rail (`w-rail`) with tooltips; with a mouse it opens on hover over the page | sidebar, can shrink to the rail (which opens on hover too) |
| Search (⌘K)         | the "search" tab, full screen, 16px input                 | from the rail, a centred dialog                                                         | dialog                                                     |
| Project switching   | the project name ▾ in the top bar opens a list sheet      | coloured icons in the rail                                                              | sidebar list                                               |
| Project tabs        | scroll sideways, with an "all" button opening a sheet     | first five and a "more" menu                                                            | all                                                        |
| Tables              | card rows (two lines)                                     | fewer columns                                                                           | full table                                                 |
| Task detail         | a full-screen sheet, comment box fixed at the bottom      | a 520px sheet over the page                                                             | side panel                                                 |
| Board               | one column at a time, chosen by status tabs               | 280px columns scrolling sideways (snap)                                                 | all columns                                                |
| Gantt               | bars under each task name, two weeks, no side columns     | task name only (208px), three weeks                                                     | four columns                                               |
| Wiki tree / outline | a "pages" sheet / a collapsible box above the text        | a drawer from the start edge / an "outline ▾"                                           | always shown                                               |

Rules:

- Anything that can be tapped is at least 44 × 44px (`min-h-tap`, `size-tap`); smaller-looking controls (32px chips,
  18px checkboxes) get padding around them. List rows are at least 48px, task rows 64px.
- On phones, task names are `text-md` (14px), inputs and wiki text `text-lg` (16px, so iOS does not zoom); 11px only
  for keys and tab-bar labels.
- Buttons, chips and tabs never wrap: what does not fit scrolls sideways or moves into "more". Task names show two
  lines; body text breaks long URLs (`overflow-wrap: anywhere`).
- Sideways scrolling only for project tabs, filter chips, board columns (tablet) and wiki tables and code, with the
  right edge faded to show there is more. The page itself never scrolls sideways.
- Long views stay light, without a virtualization library: a board column shows its first 50 cards and a "show more"
  button for the next 50 (the column's count and the phone tab still give the whole column; the open card and cards
  moved during the visit stay shown wherever they fall), and the Gantt chart draws only the rows (and, on tablet and
  desktop, the dependency arrows) near the scrolled view, with spacers of the same height for the rest (each row keeps
  `aria-posinset`/`aria-setsize`; the focused or dragged row stays drawn). The phone Gantt scrolls with the page, so it
  windows against the screen (where its list sits in the viewport); its rows have fixed heights for this (by kind, and
  whether they have dates).
- Nothing depends on hover: actions shown on hover are always shown on touch, or open from a "…" button.
- Fixed bars and sheets add `env(safe-area-inset-bottom)` at the bottom.
- Sheets (`Sheet`) open from the bottom with a 36 × 4px handle, 12px top corners, the page dimmed with ink at 40%,
  at most 90dvh tall, and always a close button.
