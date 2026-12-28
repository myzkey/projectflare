// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BoardColumn } from "../packages/ui/src/board/board";
import { Gantt, type GanttRow } from "../packages/ui/src/gantt/gantt";
import { GanttStacked } from "../packages/ui/src/gantt/gantt-stacked";
import { rowsToDraw, windowRows } from "../packages/ui/src/gantt/gantt-window";
import {
  boardColumnPageSize,
  groupByColumn,
  visibleColumnItems,
} from "../apps/web/src/widgets/task-board/model/board-columns";

afterEach(cleanup);

const items = (count: number, status = "todo") =>
  Array.from({ length: count }, (_, index) => ({ id: `t${index}`, status }));

describe("board columns", () => {
  it("groups items per column in one pass, keeping their order and leaving out unknown columns", () => {
    const tasks = [
      { id: "a", status: "todo" },
      { id: "b", status: "done" },
      { id: "c", status: "todo" },
      { id: "d", status: "gone" },
    ];
    const columns = groupByColumn(tasks, ["todo", "doing", "done"], (task) => task.status);
    expect([...columns.keys()]).toEqual(["todo", "doing", "done"]);
    expect(columns.get("todo")?.map((task) => task.id)).toEqual(["a", "c"]);
    expect(columns.get("doing")).toEqual([]);
    expect(columns.get("done")?.map((task) => task.id)).toEqual(["b"]);
  });

  it("shows the first page of a column and counts the rest", () => {
    const tasks = items(120);
    const { shown, hidden } = visibleColumnItems(tasks, boardColumnPageSize, new Set());
    expect(shown).toHaveLength(50);
    expect(shown[0]?.id).toBe("t0");
    expect(hidden).toBe(70);
    expect(visibleColumnItems(tasks, 150, new Set())).toEqual({ shown: tasks, hidden: 0 });
    expect(visibleColumnItems(items(3), 50, new Set()).hidden).toBe(0);
  });

  it("keeps the open and moved cards shown past the limit, in the column's order", () => {
    const { shown, hidden } = visibleColumnItems(items(120), 50, new Set(["t110", "t75", "t3"]));
    expect(shown.map((task) => task.id).slice(48)).toEqual(["t48", "t49", "t75", "t110"]);
    expect(hidden).toBe(68);
  });

  it("offers more cards from the column's own button", () => {
    let more = 0;
    render(
      <BoardColumn title="Todo" color="#999" count={120} onShowMore={() => more++} showMoreLabel="Show more (70 left)">
        <p>card</p>
      </BoardColumn>,
    );
    const column = screen.getByRole("region", { name: "Todo" });
    expect(within(column).getByText("120")).toBeTruthy();
    fireEvent.click(within(column).getByRole("button", { name: "Show more (70 left)" }));
    expect(more).toBe(1);
  });
});

describe("Gantt windowing", () => {
  const heights = Array.from({ length: 1000 }, () => 36);
  const tops = heights.map((_, index) => index * 36);

  it("picks the rows meeting the view plus the overscan", () => {
    expect(windowRows(tops, heights, { top: 0, height: 360 }, 0)).toEqual({ start: 0, end: 10 });
    expect(windowRows(tops, heights, { top: 3600, height: 360 }, 72)).toEqual({ start: 98, end: 112 });
    expect(windowRows(tops, heights, { top: 36_000, height: 360 }, 72)).toEqual({ start: 998, end: 1000 });
    expect(windowRows([], [], { top: 0, height: 360 }, 72)).toEqual({ start: 0, end: 0 });
  });

  it("fills the rows not drawn with gaps of the same height", () => {
    const drawn = rowsToDraw(tops, heights, { start: 100, end: 110 }, [500]);
    expect(drawn.indexes).toEqual([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 500]);
    expect(drawn.before).toBe(3600);
    expect(drawn.gaps.slice(0, 9).every((gap) => gap === 0)).toBe(true);
    expect(drawn.gaps[9]).toBe((500 - 110) * 36);
    expect(drawn.gaps[10]).toBe((1000 - 501) * 36);
    const total = drawn.before + drawn.indexes.length * 36 + drawn.gaps.reduce((sum, gap) => sum + gap, 0);
    expect(total).toBe(36_000);
  });

  it("draws only the rows near the scrolled view of a long chart", () => {
    const rows: GanttRow[] = Array.from({ length: 2000 }, (_, index) => ({
      id: `r${index}`,
      label: `Task ${index}`,
      start: "2026-12-01",
      end: "2026-12-05",
    }));
    render(
      <Gantt
        label="Plan"
        locale="en"
        todayLabel="Today"
        undatedLabel="No dates"
        rows={rows}
        links={[
          { from: "r0", to: "r1" },
          { from: "r1500", to: "r1501" },
        ]}
        onRowClick={() => {}}
      />,
    );
    const chart = screen.getByRole("figure", { name: "Plan" });
    const drawnRows = () => within(chart).getAllByRole("listitem");
    expect(drawnRows().length).toBeLessThan(80);
    expect(within(chart).getByRole("button", { name: "Task 0" })).toBeTruthy();
    expect(within(chart).queryByRole("button", { name: "Task 1500" })).toBeNull();
    expect(drawnRows()[0]?.getAttribute("aria-setsize")).toBe("2000");
    expect(chart.querySelectorAll("svg path[marker-end]")).toHaveLength(1);

    // Scrolled down, the rows there are drawn and the first ones are not.
    chart.scrollTop = 1500 * 36;
    fireEvent.scroll(chart);
    expect(within(chart).getByRole("button", { name: "Task 1500" })).toBeTruthy();
    expect(within(chart).queryByRole("button", { name: "Task 0" })).toBeNull();
    expect(chart.querySelectorAll("svg path[marker-end]")).toHaveLength(1);
    const row = within(chart).getByRole("button", { name: "Task 1500" }).closest("li");
    expect(row?.getAttribute("aria-posinset")).toBe("1501");
  });

  it("keeps the focused row drawn when it is scrolled away", () => {
    const rows: GanttRow[] = Array.from({ length: 500 }, (_, index) => ({ id: `r${index}`, label: `Task ${index}` }));
    render(
      <Gantt label="Plan" locale="en" todayLabel="Today" undatedLabel="No dates" rows={rows} onRowClick={() => {}} />,
    );
    const chart = screen.getByRole("figure", { name: "Plan" });
    const first = within(chart).getByRole("button", { name: "Task 2" });
    first.focus();
    chart.scrollTop = 400 * 36;
    fireEvent.scroll(chart);
    expect(within(chart).getByRole("button", { name: "Task 400" })).toBeTruthy();
    expect(within(chart).getByRole("button", { name: "Task 2" })).toBe(first);
    expect(document.activeElement).toBe(first);
  });
});

describe("Phone Gantt windowing", () => {
  const rows: GanttRow[] = Array.from({ length: 2000 }, (_, index) => ({
    id: `r${index}`,
    label: `Task ${index}.`,
    start: "2026-12-01",
    end: "2026-12-05",
  }));
  // The list's place in the viewport, as if the page had been scrolled by `scrolled` pixels.
  const scrollPageTo = (chart: HTMLElement, scrolled: number) => {
    const list = chart.querySelector("ol") as HTMLOListElement;
    list.getBoundingClientRect = () => ({ top: -scrolled }) as DOMRect;
    fireEvent.scroll(window);
  };
  const renderStacked = (shown = rows) =>
    render(
      <GanttStacked
        label="Plan"
        locale="en"
        todayLabel="Today"
        undatedLabel="No dates"
        rows={shown}
        onRowClick={() => {}}
      />,
    );

  it("draws only the rows near the screen as the page scrolls, with spacers for the rest", () => {
    window.innerHeight = 800;
    renderStacked();
    const chart = screen.getByRole("figure", { name: "Plan" });
    const drawnRows = () => within(chart).getAllByRole("listitem");
    expect(drawnRows().length).toBeLessThan(40);
    expect(within(chart).getByRole("button", { name: /^Task 0\./ })).toBeTruthy();
    expect(within(chart).queryByRole("button", { name: /^Task 1500\./ })).toBeNull();
    expect(drawnRows()[0]?.getAttribute("aria-setsize")).toBe("2000");

    // Dated task rows are 65px: scrolled to row 1500, it is drawn with the rows around it and not the first ones.
    scrollPageTo(chart, 1500 * 65);
    const row = within(chart)
      .getByRole("button", { name: /^Task 1500\./ })
      .closest("li");
    expect(row?.getAttribute("aria-posinset")).toBe("1501");
    expect(within(chart).queryByRole("button", { name: /^Task 0\./ })).toBeNull();
    expect(within(chart).getAllByRole("listitem").length).toBeLessThan(40);
    // The spacers and rows add up to the whole list, so the page keeps its length.
    const items = [...(chart.querySelector("ol") as HTMLOListElement).children] as HTMLElement[];
    const total = items.reduce((sum, item) => sum + Number.parseFloat(item.style.height || "0"), 0);
    const rowHeights = items
      .filter((item) => item.dataset.row)
      .reduce((sum, item) => sum + Number.parseFloat((item.firstElementChild as HTMLElement).style.height), 0);
    expect(total + rowHeights).toBe(2000 * 65);
  });

  it("sizes undated rows and milestones by their own heights", () => {
    window.innerHeight = 800;
    const mixed: GanttRow[] = Array.from({ length: 1000 }, (_, index) => ({
      id: `m${index}`,
      label: `Item ${index}`,
      kind: index % 2 ? "milestone" : "task",
    }));
    renderStacked(mixed);
    const chart = screen.getByRole("figure", { name: "Plan" });
    // Undated rows alternate 60px (task) and 48px (milestone): row 600 starts at 300 × 108.
    scrollPageTo(chart, 300 * 108);
    expect(within(chart).getByRole("button", { name: /^Item 600(?!\d)/ })).toBeTruthy();
    expect(within(chart).queryByRole("button", { name: /^Item 100(?!\d)/ })).toBeNull();
  });

  it("keeps the focused row drawn when the page scrolls away from it", () => {
    window.innerHeight = 800;
    renderStacked();
    const chart = screen.getByRole("figure", { name: "Plan" });
    const first = within(chart).getByRole("button", { name: /^Task 2\./ });
    first.focus();
    scrollPageTo(chart, 1000 * 65);
    expect(within(chart).getByRole("button", { name: /^Task 1000\./ })).toBeTruthy();
    expect(within(chart).getByRole("button", { name: /^Task 2\./ })).toBe(first);
    expect(document.activeElement).toBe(first);
  });
});
