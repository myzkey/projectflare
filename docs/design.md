# Design

ProjectFlare's look: ink and warm greys carry the interface, colour only tells states and projects apart, and
orange is kept for the brand mark, focus and "today". Dense by default: 13px body text, 36px table rows, 32px
controls.

The tokens live in `packages/ui/src/styles.css` (`@theme`), so every Tailwind class in `packages/ui` can use them.
Pages in `apps/web` never style anything themselves: they compose `@projectflare/ui` components
(`test/ui-boundary.test.ts` forbids `className` there).

## Colours

| Token (Tailwind name)                            | Value                                 | Use                                          |
| ------------------------------------------------ | ------------------------------------- | -------------------------------------------- |
| `bg`                                             | #F7F7F5                               | page background, table headers               |
| `surface`                                        | #FFFFFF                               | panels, tables, cards, inputs                |
| `subtle`                                         | #F2F2EF                               | sidebar, tags                                |
| `muted`                                          | #EAEAE6                               | active navigation item, progress tracks      |
| `hover` / `selected`                             | #F4F4F1 / #EEF1F6                     | hovered button / selected row                |
| `line` / `line-soft` / `line-strong` / `control` | #E3E3DE / #EDEDE9 / #CFCFC8 / #DADAD4 | borders; row dividers; strong; input borders |
| `fg` / `fg-muted` / `fg-subtle`                  | #1C1C1A / #52524D / #6B6B65           | text, three steps (all ≥ 4.5:1)              |
| `ink`                                            | #1C1C1A                               | the one primary button, active tab line      |
| `accent` / `accent-bg`                           | #C2410C / #FFF3EB                     | text-safe orange (due today), its tint       |
| `focus`                                          | #F97316                               | focus ring, the today line, the brand flame  |
| `danger` / `danger-bg`                           | #B42318 / #FDEDEB                     | overdue, errors, high and urgent priority    |
| `todo` `doing` `review` `done` `hold` (+ `-bg`)  |                                       | state chips: text on tint                    |
| `project-blue` … `project-green`                 | six of like lightness                 | projects (see `projectColor(id)`)            |

The zinc scale is remapped to the warm greys, so older classes follow the palette too; prefer the names above in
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

## Rules

- One primary button per view (ink). Others are secondary (white, bordered) or ghost.
- States are told by colour, label and a dot together, never colour alone.
- Priority is signal bars (`PriorityBars`); only high and urgent are red.
- Dates in tables are numbers (12/22; with the year when not this year); details add the weekday
  (12/22（火） / Tue, Dec 22). Overdue is red, due today orange.
- Labels sit above fields; errors show as a red border and a sentence.
- Empty states say in one sentence what will appear, with at most one action.
- Japanese and English must both fit: buttons, chips and tabs never wrap (`whitespace-nowrap`) and keep their
  height; columns are sized for English (about 1.4× Japanese); long titles truncate with the full text as a tooltip.
- UI line height 1.5; wiki body 1.85.

## Layout

- Sidebar (`AppShell`): brand, search (⌘K, `CommandPalette`), my tasks, roadmap, inbox, then the projects with
  their colour and open-task count, settings and the signed-in person at the bottom.
- A project's pages are tabs in its header (`ProjectHeader`, `HeaderTab`), with its state (on track / behind) and
  main action. Pages outside a project use `PageHeader` (24px title, optional eyebrow and description).
