import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "../lib/cn";
import type { GanttProps } from "./gantt";
import {
  centerFrom,
  dateOf,
  dayNumber,
  formatter,
  headerRows,
  spanInWindow,
  stepWindow,
  todayNumber,
  weekendSpans,
  windowAround,
  windowScale,
} from "./gantt-scale";
import { offsetsOf, overscan, rowsToDraw, scrollStep, windowRows } from "./gantt-window";

/**
 * Each row's height in pixels, border included: its name line, and under it the bar line when it has dates. Fixed,
 * so that long charts can leave out the rows away from the view and keep spacers of the same height.
 */
const rowHeights = {
  task: { dated: 65, undated: 60 },
  milestone: { dated: 63, undated: 48 },
} as const;

// Layout effects warn when rendered on a server; there is nothing to measure there anyway.
const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The timeline on phones (docs/design.md, "Responsive"): no side columns; each row is its name with its bar
 * underneath, over a fixed window (two weeks, eight weeks or three months by scale) moved with the previous and
 * next buttons. Rows open on tap; bars are not dragged here, and dependency arrows are left out. The chart scrolls
 * with the page, so a long one draws only the rows near the screen (see `measureView`).
 */
export function GanttStacked({
  label,
  rows,
  scale = "day",
  locale,
  todayLabel,
  undatedLabel,
  columns = [],
  emptyLabel,
  onRowClick,
  onScaleChange,
  openAt = "start",
  previousLabel,
  nextLabel,
  narrowHint,
  ref,
}: GanttProps) {
  const today = todayNumber();
  const placed = useMemo(
    () =>
      rows.map((row) => {
        const start = row.start ? dayNumber(row.start) : null;
        const end = row.end ? dayNumber(row.end) : null;
        if (start === null && end === null) return { row, from: null, to: null };
        const from = start ?? (end as number);
        return { row, from, to: Math.max(from, end ?? from) };
      }),
    [rows],
  );
  const { heights, tops } = useMemo(() => {
    const heights = placed.map(({ row, from }) => {
      const sizes = rowHeights[row.kind === "milestone" ? "milestone" : "task"];
      return from === null ? sizes.undated : sizes.dated;
    });
    return { heights, ...offsetsOf(heights) };
  }, [placed]);

  // The part of the list on screen (rounded, see `scrollStep`), from where the list sits in the viewport: the page
  // (or whatever box holds the chart) does the scrolling. Before it is measured, the first screenful.
  const listRef = useRef<HTMLOListElement>(null);
  const [screenView, setScreenView] = useState(() => ({
    top: 0,
    height: typeof window === "undefined" ? 800 : window.innerHeight,
  }));
  const measureView = () => {
    const list = listRef.current;
    if (!list) return;
    const top = Math.max(0, -list.getBoundingClientRect().top);
    const next = { top: Math.floor(top / scrollStep) * scrollStep, height: window.innerHeight };
    setScreenView((current) => (current.top === next.top && current.height === next.height ? current : next));
  };
  useClientLayoutEffect(() => {
    measureView();
    // Scroll events do not bubble; caught on the way down, they come from the page or any box around the chart.
    const options = { capture: true, passive: true } as const;
    window.addEventListener("scroll", measureView, options);
    window.addEventListener("resize", measureView);
    return () => {
      window.removeEventListener("scroll", measureView, options);
      window.removeEventListener("resize", measureView);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The row holding the keyboard focus stays drawn when scrolled away, so the focus is not lost.
  const [focusedRow, setFocusedRow] = useState<string | null>(null);
  const focusedIndex = focusedRow ? rows.findIndex((row) => row.id === focusedRow) : -1;
  const drawn = rowsToDraw(tops, heights, windowRows(tops, heights, screenView, overscan), [focusedIndex]);
  const scheduled = placed.flatMap((item) => (item.from === null ? [] : [item.from, item.to as number]));
  const firstDay = scheduled.length ? Math.min(...scheduled) : today;
  const lastDay = scheduled.length ? Math.max(...scheduled) : today;
  // Opens on today when the work is under way (or asked to); otherwise where the work starts.
  const [center, setCenter] = useState(() =>
    openAt === "today" || (firstDay <= today && today <= lastDay) ? today : centerFrom(firstDay, scale),
  );
  const view = windowAround(center, scale);
  const viewEnd = view.start + view.length - 1;

  useImperativeHandle(ref, () => ({
    showToday: () => setCenter(today),
    fitAll: () => {
      if (!scheduled.length) return setCenter(today);
      const fitted = windowScale(lastDay - firstDay + 1);
      if (fitted !== scale) onScaleChange?.(fitted);
      setCenter(centerFrom(firstDay, fitted));
    },
  }));

  // Two digits, as in the task list: 12/08.
  const shortDate = formatter(locale, { month: "2-digit", day: "2-digit" });
  const monthYear = formatter(locale, { year: "numeric", month: "short" });
  const weekday = formatter(locale, { weekday: "narrow" });
  const short = (day: number) => shortDate.format(dateOf(day));
  const rangeText =
    scale === "month"
      ? `${monthYear.format(dateOf(view.start))} – ${monthYear.format(dateOf(viewEnd))}`
      : `${short(view.start)} – ${short(viewEnd)}`;
  const header = headerRows(view.start, view.length, scale, locale);
  const weekends = scale === "day" ? weekendSpans(view.start, view.length) : [];
  const percent = (offset: number) => `${(offset / view.length) * 100}%`;
  const todayInside = today >= view.start && today <= viewEnd;
  const shownColumns = columns.filter((column) => column.stacked);
  const datesOf = (from: number, to: number) => (from === to ? short(from) : `${short(from)}–${short(to)}`);

  const button = (direction: -1 | 1, name: string | undefined) => (
    <button
      type="button"
      aria-label={name}
      title={name}
      className="inline-flex size-tap shrink-0 cursor-pointer items-center justify-center rounded-md text-fg-muted transition hover:bg-todo-bg hover:text-fg [&_svg]:size-5 rtl:[&_svg]:-scale-x-100"
      onClick={() => setCenter((current) => stepWindow(current, scale, direction))}
    >
      {direction < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
    </button>
  );

  return (
    <figure aria-label={label} className="m-0 grid min-w-0 gap-0">
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="flex items-center gap-1 border-b border-line px-1 py-1">
          {button(-1, previousLabel)}
          <span aria-live="polite" className="min-w-0 flex-1 truncate text-center text-base font-medium tabular-nums">
            {rangeText}
          </span>
          {button(1, nextLabel)}
        </div>

        {/* The dates of the window */}
        <div aria-hidden className="relative mx-4 h-9 border-b border-line">
          {header.bottom.map((segment) => {
            const day = view.start + segment.offset;
            const isToday = scale === "day" && day === today;
            return (
              <span
                key={segment.key}
                className={cn(
                  "absolute inset-y-0 flex flex-col justify-center overflow-hidden text-xs leading-[1.2] whitespace-nowrap tabular-nums",
                  scale === "day" ? "items-center" : "items-start border-s border-line ps-1",
                  isToday ? "font-semibold text-accent" : segment.weekend ? "text-fg-subtle" : "text-fg-muted",
                )}
                style={{ insetInlineStart: percent(segment.offset), width: percent(segment.span) }}
              >
                <span>{segment.label}</span>
                {scale === "day" && <span className="text-[9px] opacity-80">{weekday.format(dateOf(day))}</span>}
              </span>
            );
          })}
          {todayInside && scale !== "day" && (
            <span
              className="absolute bottom-0.5 z-10 -translate-x-1/2 rounded bg-accent-bg px-1.5 text-[10px] leading-4 font-semibold whitespace-nowrap text-accent rtl:translate-x-1/2"
              style={{ insetInlineStart: percent(today - view.start + 0.5) }}
            >
              {todayLabel}
            </span>
          )}
        </div>

        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-y-0 inset-x-4">
            {weekends.map((span) => (
              <span
                key={span.offset}
                className="absolute inset-y-0 bg-hover"
                style={{ insetInlineStart: percent(span.offset), width: percent(span.length) }}
              />
            ))}
            {todayInside && (
              <span
                className="absolute inset-y-0 -ms-px w-0.5 bg-focus"
                style={{ insetInlineStart: percent(today - view.start + 0.5) }}
              />
            )}
          </div>

          {!rows.length && emptyLabel && (
            <p className="relative flex h-28 items-center justify-center px-4 text-base text-fg-subtle">{emptyLabel}</p>
          )}
          {/* Focus moving between the rows' own buttons, to keep the focused row drawn (see `focusedRow`). */}
          {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
          <ol
            ref={listRef}
            className="relative"
            onFocus={(event) => {
              const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row;
              if (id) setFocusedRow(id);
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedRow(null);
            }}
          >
            {drawn.before > 0 && <li aria-hidden="true" style={{ height: drawn.before }} />}
            {/* One flat, keyed list, so that a row stays the same element as the rows around it change. */}
            {drawn.indexes.flatMap((index, position) => {
              const { row, from, to } = placed[index] as (typeof placed)[number];
              const gap = drawn.gaps[position] ?? 0;
              const kind = row.kind ?? "task";
              const color = row.color ?? "var(--color-fg-muted)";
              const progress = Math.max(0, Math.min(100, row.progress ?? 0));
              const diamond = from !== null && (kind === "milestone" || !(row.start && row.end));
              const span = from === null ? null : spanInWindow(from, to as number, view);
              const cells = shownColumns
                .map((column) => row.cells?.[column.key])
                .filter((cell) => cell !== null && cell !== undefined && cell !== "");
              const content: ReactNode = (
                <>
                  <span className="flex min-w-0 items-center gap-1.5">
                    {row.expanded !== undefined && (
                      <ChevronRight
                        aria-hidden
                        className={cn(
                          "size-3.5 shrink-0 text-fg-subtle transition-transform rtl:-scale-x-100",
                          row.expanded && "rotate-90 rtl:rotate-90",
                        )}
                      />
                    )}
                    {row.prefix}
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        kind === "milestone" ? "text-base text-fg-muted" : "text-md text-fg",
                        row.strong && "font-medium",
                      )}
                    >
                      {row.label}
                    </span>
                    {cells.map((cell, index) => (
                      // oxlint-disable-next-line react/no-array-index-key -- cells have no identity of their own
                      <span key={index} className="shrink-0 text-sm whitespace-nowrap text-fg-muted tabular-nums">
                        {cell}
                      </span>
                    ))}
                    {!cells.length && (
                      <span className="shrink-0 text-xs whitespace-nowrap text-fg-subtle tabular-nums">
                        {from === null ? undatedLabel : datesOf(from, to as number)}
                      </span>
                    )}
                  </span>
                  {span && (
                    <span aria-hidden className="relative mt-1.5 block h-[18px]">
                      {span.kind !== "inside" ? (
                        <span
                          className={cn(
                            "absolute inset-y-0 flex items-center text-xs whitespace-nowrap text-fg-subtle tabular-nums",
                            span.kind === "before" ? "start-0" : "end-0",
                          )}
                        >
                          {span.kind === "before" ? `← ${short(to as number)}` : `${short(from as number)} →`}
                        </span>
                      ) : diamond ? (
                        <span
                          className={cn(
                            "absolute top-[3px] -ms-1.5 size-3 rotate-45 rounded-[2px] border-2 border-(--bar)",
                            row.done || kind !== "milestone" ? "bg-(--bar)" : "bg-surface",
                            row.alert && "ring-2 ring-danger",
                          )}
                          style={
                            {
                              "--bar": color,
                              insetInlineStart: `calc(${span.start}% + ${span.width / 2}%)`,
                            } as CSSProperties
                          }
                        />
                      ) : (
                        <span
                          className={cn(
                            "absolute min-w-2 overflow-hidden",
                            kind === "summary"
                              ? "top-[5px] h-2 rounded-[5px] bg-[color-mix(in_oklab,var(--bar)_14%,white)]"
                              : "inset-y-0 rounded-[5px] bg-[color-mix(in_oklab,var(--bar)_14%,white)] shadow-[inset_3px_0_0_var(--bar)] rtl:shadow-[inset_-3px_0_0_var(--bar)]",
                            span.clippedStart && "rounded-s-none shadow-none",
                            span.clippedEnd && "rounded-e-none",
                            row.alert && "ring-2 ring-danger",
                          )}
                          style={
                            {
                              "--bar": color,
                              insetInlineStart: `${span.start}%`,
                              width: `${span.width}%`,
                            } as CSSProperties
                          }
                        >
                          <span
                            className={cn(
                              "block h-full",
                              kind === "summary" ? "bg-(--bar)" : "bg-[color-mix(in_oklab,var(--bar)_30%,white)]",
                            )}
                            style={{ width: `${progress}%` }}
                          />
                        </span>
                      )}
                    </span>
                  )}
                </>
              );
              const rowClass = cn(
                "block w-full min-w-0 overflow-hidden border-b border-line-soft pe-4 pt-2 pb-2.5 text-start",
                kind === "milestone" && "bg-ink/[0.012]",
              );
              const indent = { height: heights[index], paddingInlineStart: 16 + Math.min(row.depth ?? 0, 4) * 12 };
              return [
                <li
                  key={row.id}
                  data-row={row.id}
                  aria-posinset={index + 1}
                  aria-setsize={rows.length}
                  className="min-w-0 last:*:border-b-0"
                >
                  {onRowClick ? (
                    <button
                      type="button"
                      aria-expanded={row.expanded}
                      className={cn(rowClass, "cursor-pointer transition-colors hover:bg-ink/[0.02]")}
                      style={indent}
                      onClick={() => onRowClick(row.id)}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className={rowClass} style={indent}>
                      {content}
                    </div>
                  )}
                </li>,
                gap > 0 && <li key={`${row.id}-gap`} aria-hidden="true" style={{ height: gap }} />,
              ];
            })}
          </ol>
        </div>
      </div>
      {narrowHint && <figcaption className="px-1 pt-3 text-sm text-fg-subtle">{narrowHint}</figcaption>}
    </figure>
  );
}
