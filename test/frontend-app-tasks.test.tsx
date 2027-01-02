// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { fixAppDate, preloadApp, resetApp, stubAppApi, responses, setOverrides } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

describe("React app: tasks: list, board, Gantt, calendar, forms, views, import and recurring tasks", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("searches tasks on the task list page", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Tasks/ }),
    );
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    // The category has its own column, before the tags.
    expect(screen.getByRole("columnheader", { name: "Category" })).toBeTruthy();
    const row = screen.getByText("Design React shell").closest("tr") as HTMLElement;
    expect(within(row).getByText("Product")).toBeTruthy();
    // Child tasks are folded under their parent until expanded.
    expect(screen.queryByText("Wire child tasks")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show 1 subtask" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByText("Wire child tasks")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide subtasks" }));
    expect(screen.queryByText("Wire child tasks")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), { target: { value: "react" } });
    expect(screen.getByText("Design React shell")).toBeTruthy();
    expect(screen.queryByText("Wire child tasks")).toBeNull();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), { target: { value: "nothing-matches" } });
    expect(screen.getByText("No tasks match.")).toBeTruthy();
  });

  it("opens a milestone's tasks from the overview, and filters the list by milestone", async () => {
    const tasks = responses["/api/projects/prj_1/tasks"] as Array<Record<string, unknown>>;
    setOverrides({
      "/api/projects/prj_1/tasks": [
        ...tasks,
        {
          ...tasks[0],
          id: "tsk_3",
          task_key: "MVP-3",
          title: "Unplanned work",
          milestone_id: null,
          milestone_name: null,
          milestone_due_on: null,
        },
      ],
    });
    window.history.replaceState(null, "", "/projects/mvp");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "MVP: Show its tasks" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
    expect(window.location.search).toBe("?milestone=ms_mvp");
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.queryByText("Unplanned work")).toBeNull();
    const select = screen.getByRole("combobox", { name: "Milestone" }) as unknown as HTMLSelectElement;
    expect(select.value).toBe("ms_mvp");

    fireEvent.change(select, { target: { value: "none" } });
    expect(await screen.findByText("Unplanned work")).toBeTruthy();
    expect(screen.queryByText("Design React shell")).toBeNull();
    fireEvent.change(select, { target: { value: "all" } });
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.getByText("Unplanned work")).toBeTruthy();
    // nuqs writes the URL a moment later.
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("pages through long task lists", async () => {
    const base = (responses["/api/projects/prj_1/tasks"] as Array<Record<string, unknown>>)[1];
    setOverrides({
      "/api/projects/prj_1/tasks": Array.from({ length: 120 }, (_, index) => ({
        ...base,
        id: `tsk_page_${index}`,
        title: `Paged task ${index + 1}`,
        parent_task_id: null,
      })),
    });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Tasks/ }),
    );

    expect(await screen.findByText("1–50 of 120")).toBeTruthy();
    expect(screen.getByText("Paged task 50")).toBeTruthy();
    expect(screen.queryByText("Paged task 51")).toBeNull();

    const pages = screen.getByRole("navigation", { name: "Task pages" });
    // Another page starts at its top (so does opening the list: only the page change counts here).
    vi.mocked(window.scrollTo).mockClear();
    fireEvent.click(within(pages).getByRole("button", { name: "3" }));
    expect(screen.getByText("101–120 of 120")).toBeTruthy();
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([[{ top: 0 }]]);
    expect(screen.getByText("Paged task 120")).toBeTruthy();
    expect(within(pages).getByRole("button", { name: "Next page" })).toHaveProperty("disabled", true);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), { target: { value: "11" } });
    expect(screen.getByText("1–11 of 11")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Task pages" })).toBeNull();
  });

  it("shows scheduled tasks on the Gantt chart", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Gantt/ }),
    );

    const chart = await screen.findByRole("figure", { name: "Gantt chart" });
    expect(screen.getByText("1 of 2 scheduled")).toBeTruthy();
    expect(within(chart).getByRole("button", { name: "Design React shell" })).toBeTruthy();
    expect(within(chart).queryByRole("button", { name: "Wire child tasks" })).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "Show unscheduled" }));
    expect(within(chart).getByRole("button", { name: "Wire child tasks" })).toBeTruthy();
    expect(within(chart).getByText("No dates")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Dependencies/ }));
    const dependencyDialog = screen.getByRole("dialog", { name: "Dependencies" });
    expect(within(dependencyDialog).getByRole("combobox", { name: "Do first" })).toBeTruthy();
    expect(within(dependencyDialog).getByRole("combobox", { name: "Then start" })).toBeTruthy();
    fireEvent.click(within(dependencyDialog).getByRole("button", { name: "Dismiss" }));

    fireEvent.click(within(chart).getByRole("button", { name: "Design React shell" }));
    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
  });

  it("moves a Gantt bar with the keyboard and saves the new dates", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Gantt/ }),
    );
    const chart = await screen.findByRole("figure", { name: "Gantt chart" });
    const bar = within(chart).getByRole("button", { name: /^Design React shell: / });
    fireEvent.keyDown(bar, { key: "ArrowRight" });

    const patches = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([, init]) => init?.method === "PATCH")
        .map(([url, init]) => [url, JSON.parse(String(init?.body))]);
    // The task (June 10 to 18) a day later: both ends move, and nothing else is sent.
    await waitFor(() =>
      expect(patches()).toEqual([["/api/tasks/tsk_1", { startsOn: "2026-06-11", dueOn: "2026-06-19" }]]),
    );
  });

  it("moves only a Gantt bar's end with Shift and an arrow key", async () => {
    window.history.replaceState(null, "", "/projects/mvp/gantt");
    render(<App />);

    const chart = await screen.findByRole("figure", { name: "Gantt chart" });
    const bar = await within(chart).findByRole("button", { name: /^Design React shell: / });
    fireEvent.keyDown(bar, { key: "ArrowLeft", shiftKey: true });
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/api/tasks/tsk_1",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ startsOn: "2026-06-10", dueOn: "2026-06-17" }),
        }),
      ),
    );
  });

  it("shows tasks as a board on their own page", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Board/ }),
    );
    expect(await screen.findByRole("region", { name: "Todo" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();

    // Dropping a card on another column moves the task there.
    const store = new Map<string, string>();
    const dataTransfer = {
      types: [] as string[],
      setData(type: string, value: string) {
        store.set(type, value);
        this.types.push(type);
      },
      getData: (type: string) => store.get(type) ?? "",
      dropEffect: "",
      effectAllowed: "",
    };
    const card = within(screen.getByRole("region", { name: "In Progress" })).getByRole("article");
    // The card shows the task's category, before its tags.
    expect(
      within(card)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Product", "react", "ui"]);
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(screen.getByRole("region", { name: "Done" }), { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: "Done" }), { dataTransfer });
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/api/tasks/tsk_1",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "done", progress: 100 }) }),
      ),
    );
    // The mocked API still returns the old status, so the card goes back once the project reloads.
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "In Progress" })).getByRole("button", { name: "Design React shell" }),
      ).toBeTruthy(),
    );

    // A task opens in a drawer from the side, keeping the board in place.
    fireEvent.click(
      within(screen.getByRole("region", { name: "In Progress" })).getByRole("button", { name: "Design React shell" }),
    );
    const drawer = await screen.findByRole("dialog", { name: "Design React shell" });
    expect(window.location.pathname).toBe("/projects/mvp/board");
    await waitFor(() => expect(window.location.search).toContain("task=tsk_1"));
    expect(within(drawer).getByRole("region", { name: "Activity" })).toBeTruthy();
    fireEvent.click(within(drawer).getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("adds a task from a board column with that column's status", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Board/ }),
    );
    const done = await screen.findByRole("region", { name: "Done" });
    fireEvent.click(within(done).getByRole("button", { name: "Add task" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks/new");
    expect(window.location.search).toBe("?status=done");
    expect(await screen.findByRole("region", { name: "New task" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveProperty("value", "done");
  });

  it("duplicates a task into a new task form that starts over", async () => {
    window.history.replaceState(null, "", "/projects/mvp/board?task=tsk_1");
    render(<App />);

    const panel = await screen.findByRole("dialog", { name: "Design React shell" });
    fireEvent.click(within(panel).getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Duplicate" }));
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/tasks/new"));
    expect(window.location.search).toBe("?from=tsk_1");
    expect(await screen.findByRole("region", { name: "New task" })).toBeTruthy();
    // Its content is copied; its state starts over.
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Design React shell (copy)"),
    );
    expect(screen.getByRole("combobox", { name: "Priority" })).toHaveProperty("value", "high");
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveProperty("value", "todo");
    expect(screen.getByRole("spinbutton", { name: "Progress" })).toHaveProperty("value", "0");
    expect(screen.getByRole("textbox", { name: "Tags" })).toHaveProperty("value", "react, ui");
  });

  it("keeps a new task's unsaved input as a draft and offers it back", async () => {
    window.history.replaceState(null, "", "/projects/mvp/tasks/new");
    render(<App />);

    // Once the statuses are in, the form has what it starts with.
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Status" })).toHaveProperty("value", "todo"));
    // The draft is written a moment after the last change: the moment passes on a clock the test moves.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.input(screen.getByRole("textbox", { name: "Task title" }), { target: { value: "Half-written task" } });
      await vi.advanceTimersByTimeAsync(1000);
    } finally {
      vi.useRealTimers();
      fixAppDate();
    }
    cleanup();

    window.history.replaceState(null, "", "/projects/mvp/tasks/new");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Restore input" }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Half-written task"),
    );
    // It stays until the task is saved or cancelled, or the draft is discarded.
    cleanup();
    window.history.replaceState(null, "", "/projects/mvp/tasks/new");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    cleanup();
    window.history.replaceState(null, "", "/projects/mvp/tasks/new");
    render(<App />);
    expect(await screen.findByRole("textbox", { name: "Task title" })).toHaveProperty("value", "");
    await settle(50);
    expect(screen.queryByRole("button", { name: "Restore input" })).toBeNull();
  });

  it("adds a task from anywhere with C and a title, and again with Add another", async () => {
    const created: string[] = [];
    setOverrides({
      "POST /api/projects/prj_1/tasks": (init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        created.push(`${body.title}:${body.status}`);
        return { id: `tsk_new${created.length}`, task_key: `PF-${9 + created.length}`, title: body.title };
      },
    });
    window.history.replaceState(null, "", "/my-tasks");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "My tasks" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "c" });
    const dialog = await screen.findByRole("dialog", { name: "Quick add" });
    // Outside a project: the first one tasks can be added to.
    await waitFor(() =>
      expect(within(dialog).getByRole("combobox", { name: "Project" })).toHaveProperty("value", "prj_1"),
    );
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "Add another" }));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Task title" }), { target: { value: "First" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(created).toEqual(["First:todo"]));
    // Still open, the title emptied for the next one.
    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Task title" })).toHaveProperty("value", ""),
    );
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Task title" }), { target: { value: "Second" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(created).toEqual(["First:todo", "Second:todo"]));
    expect(await screen.findByText("Created PF-11")).toBeTruthy();
    // The full form takes the title along.
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Task title" }), { target: { value: "Longer one" } });
    // C typed into a field is just a letter.
    fireEvent.keyDown(within(dialog).getByRole("textbox", { name: "Task title" }), { key: "c" });
    expect(screen.getAllByRole("dialog", { name: "Quick add" })).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole("button", { name: "Open the full form" }));
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/tasks/new"));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Longer one"),
    );
  });

  it("fills a new task from a template, asking before it replaces typed input", async () => {
    const bug = {
      id: "tpl_bug",
      project_id: "prj_1",
      name: "Bug report",
      title: "Bug: ",
      description: "## Steps",
      priority: "urgent",
      category_id: "cat_product",
      category_name: "Product",
      tags: ["bug", "triage"],
      position: 1,
    };
    setOverrides({ "/api/projects/prj_1/task-templates": [bug] });
    window.history.replaceState(null, "", "/projects/mvp/tasks/new");
    render(<App />);

    const template = await screen.findByRole("combobox", { name: "Template" });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Status" })).toHaveProperty("value", "todo"));
    // On an untouched form, choosing one fills it at once.
    fireEvent.input(template, { target: { value: "tpl_bug" } });
    fireEvent.change(template, { target: { value: "tpl_bug" } });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Bug: "));
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "" } });
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", ""));
    fireEvent.input(screen.getByRole("textbox", { name: "Task title" }), { target: { value: "Typed" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Template" }), { target: { value: "tpl_bug" } });
    // Something was typed: it asks first.
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Bug: "));
    // nuqs writes the URL after the state, throttled (50 ms after its last write): wait for it, do not race it.
    await waitFor(() => expect(window.location.search).toBe("?template=tpl_bug"));
    expect(screen.getByRole("combobox", { name: "Priority" })).toHaveProperty("value", "urgent");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveProperty("value", "Product");
    expect(screen.getByRole("textbox", { name: "Tags" })).toHaveProperty("value", "bug, triage");

    // A link with ?template= opens the form filled.
    cleanup();
    window.history.replaceState(null, "", "/projects/mvp/tasks/new?template=tpl_bug");
    render(<App />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Task title" })).toHaveProperty("value", "Bug: "));
  });

  it("saves a task as a template from its menu", async () => {
    const posted: unknown[] = [];
    setOverrides({
      "/api/projects/prj_1/task-templates": [],
      "POST /api/projects/prj_1/task-templates": (init?: RequestInit) => {
        posted.push(JSON.parse(String(init?.body ?? "{}")));
        return { id: "tpl_new", name: "Design React shell", tags: [] };
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/board?task=tsk_1");
    render(<App />);

    const panel = await screen.findByRole("dialog", { name: "Design React shell" });
    fireEvent.click(within(panel).getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Save as template" }));
    const dialog = await screen.findByRole("dialog", { name: "Save as template" });
    expect(within(dialog).getByRole("textbox", { name: "Template name" })).toHaveProperty(
      "value",
      "Design React shell",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(posted).toEqual([
        expect.objectContaining({
          name: "Design React shell",
          title: "Design React shell",
          priority: "high",
          categoryId: "cat_product",
          tags: ["react", "ui"],
        }),
      ]),
    );
  });

  it("filters by category, saves the view and opens a saved one", async () => {
    const view = (id: string, name: string, layout: string, params: Record<string, string>, owner: string | null) => ({
      id,
      project_id: "prj_1",
      owner_user_id: owner,
      name,
      layout,
      state: { version: 1, params },
      position: 1,
    });
    const posted: unknown[] = [];
    const newer = view("view_next", "From a newer version", "list", {}, null);
    setOverrides({
      "/api/projects/prj_1/views": [
        view("view_mine", "My product tasks", "list", { filter: "open", category: "cat_product" }, "usr_1"),
        view("view_team", "Team review", "board", { filter: "review" }, null),
        { ...newer, state: { ...newer.state, version: 2 } },
      ],
      "POST /api/projects/prj_1/views": (init?: RequestInit) => {
        posted.push(JSON.parse(String(init?.body ?? "{}")));
        return view("view_new", "Saved", "list", {}, "usr_1");
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks?filter=open&category=cat_product&page=2");
    render(<App />);

    // The category filter offers the tasks' categories, and the query matches a saved view.
    expect(await screen.findByRole("combobox", { name: "Category" })).toHaveProperty("value", "cat_product");
    // The toolbar has it for phones and for wider screens: the same menu.
    const menu = (await screen.findAllByRole("combobox", { name: "View" }))[0]!;
    await waitFor(() => expect(menu).toHaveProperty("value", "view_mine"));
    // A view saved by a newer version is listed but cannot be opened.
    expect(within(menu).getByRole("option", { name: "From a newer version (needs a newer version)" })).toHaveProperty(
      "disabled",
      true,
    );

    // Saving keeps the filters but not the page number.
    fireEvent.change(menu, { target: { value: "__save" } });
    const dialog = await screen.findByRole("dialog", { name: "Save view" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Name" }), { target: { value: "Open product" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(posted).toEqual([
        {
          name: "Open product",
          layout: "list",
          state: { version: 1, params: { filter: "open", category: "cat_product" } },
          shared: false,
        },
      ]),
    );

    // Another layout's view opens its page with its query.
    fireEvent.change(screen.getAllByRole("combobox", { name: "View" })[0]!, { target: { value: "view_team" } });
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/board"));
    expect(window.location.search).toBe("?filter=review");
  });

  it("shows tasks on their due day in the calendar, by month and by week", async () => {
    const tasks = responses["/api/projects/prj_1/tasks"] as Array<Record<string, unknown>>;
    const base = tasks[0]!;
    setOverrides({
      "/api/projects/prj_1/tasks": [
        ...tasks,
        // No due date: stands on its start date.
        { ...base, id: "tsk_start", key: "MVP-90", title: "Starts only", starts_on: "2026-06-03", due_on: null },
        ...Array.from({ length: 4 }, (_, index) => ({
          ...base,
          id: `tsk_busy_${index}`,
          key: `MVP-${91 + index}`,
          title: `Busy ${index + 1}`,
          starts_on: null,
          due_on: "2026-06-18",
        })),
      ],
    });
    window.history.replaceState(null, "", "/projects/mvp/calendar?month=2026-06");
    render(<App />);

    const grid = await screen.findByRole("table", { name: "June 2026" });
    expect(within(grid).getByRole("button", { name: "Starts only" })).toBeTruthy();
    // The 18th has five tasks: three, then "2 more", which lists the day below.
    expect(within(grid).getByRole("button", { name: "Design React shell" })).toBeTruthy();
    fireEvent.click(within(grid).getByRole("button", { name: "2 more" }));
    await waitFor(() => expect(window.location.search).toContain("day=2026-06-18"));
    // The day's list, besides the phones' list of days (both are in the document; CSS shows one).
    await waitFor(() => expect(screen.getAllByRole("heading", { name: /Jun 18/ })).toHaveLength(2));
    // A task opens the detail panel.
    fireEvent.click(within(grid).getByRole("button", { name: "Starts only" }));
    await waitFor(() => expect(window.location.search).toContain("task=tsk_start"));

    // Forward a month, then the week view.
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(await screen.findByRole("table", { name: "July 2026" })).toBeTruthy();
    // nuqs writes the URL just after the state.
    await waitFor(() => expect(window.location.search).toContain("month=2026-07"));
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    await waitFor(() => expect(window.location.search).toContain("week=2026-06-28"));
    expect(window.location.search).not.toContain("month=");
  });

  it("explains the due-soon filter and offers fit and today on the Gantt chart", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Tasks/ }),
    );
    // The status filter's option says what "due soon" means.
    const [dueSoon] = await screen.findAllByRole("option", { name: /^Due soon/ });
    expect(dueSoon?.getAttribute("title")).toBe("Tasks due within 4 days");

    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Gantt/ }),
    );
    const chart = await screen.findByRole("figure", { name: "Gantt chart" });
    expect(within(chart).getAllByTitle("Design React shell").length).toBeGreaterThan(0);
    const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    await waitFor(() => expect(pressed("Day")).toBe("true"));
    // It opens at the first scheduled task (June 10), a day's column (36 px) in: two of the three days before it
    // are left of the view.
    expect(chart.scrollLeft).toBe(36);
    // Today (the harness's day, June 24) is fourteen columns further along.
    fireEvent.click(screen.getByRole("button", { name: "Go to today" }));
    await waitFor(() => expect(chart.scrollLeft).toBeGreaterThanOrEqual(36 + 14 * 36));

    // Fit all picks the finest scale whose whole range fits the chart's width (jsdom has none: give it one that
    // holds the weeks, not the days), and goes back to the first task.
    Object.defineProperty(chart, "clientWidth", { value: 1200, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Fit all" }));
    await waitFor(() => expect(pressed("Week")).toBe("true"));
    expect(pressed("Day")).toBe("false");
    // June 10 is nine days after the Monday the weeks start from; two of its 14 px columns stay left of the view.
    expect(chart.scrollLeft).toBe(9 * 14 - 2 * 14);
    await waitFor(() => expect(window.location.search).toBe("?scale=week"));
  });

  it("hides editing from project viewers", async () => {
    setOverrides({
      "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: "member" }],
      "/api/workspaces/ws_demo/projects": (responses["/api/workspaces/ws_demo/projects"] as object[]).map(
        (project) => ({
          ...project,
          my_role: "viewer",
        }),
      ),
    });
    window.history.replaceState(null, "", "/projects/prj_1/tasks/tsk_1");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send comment" })).toBeNull();
    // Status and priority are shown, not edited (editors change them in the comment box).
    expect(screen.queryByRole("combobox", { name: "Status" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit dependencies" })).toBeNull();
    // Integrations hold secrets: project admins only.
    expect(
      within(screen.getByRole("navigation", { name: "Project navigation" })).queryByText("Integrations"),
    ).toBeNull();
  });

  it("imports tasks from a CSV file: maps its columns, shows the rows the server refuses and sends the rest", async () => {
    const sent: { dryRun: boolean; rows: { line: number; title: string }[] }[] = [];
    let finished: unknown = null;
    setOverrides({
      "POST /api/projects/prj_1/tasks/import": (init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        sent.push({ dryRun: body.dryRun, rows: body.rows });
        return {
          rows: body.rows.map((row: { line: number; status?: string }) =>
            row.status === "Nope"
              ? {
                  line: row.line,
                  result: "error",
                  errors: [{ field: "status", code: "task_status_not_found" }],
                  warnings: [],
                }
              : { line: row.line, result: "ok", errors: [], warnings: [], taskId: body.dryRun ? undefined : "t" },
          ),
          newCategories: ["Ops"],
          newMilestones: [],
        };
      },
      "POST /api/projects/prj_1/tasks/import/finish": (init?: RequestInit) => {
        finished = JSON.parse(String(init?.body ?? "{}"));
        return { created: 1 };
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=import");
    render(<App />);

    const input = (await screen.findAllByLabelText("Choose a CSV file")).find(
      (element) => element.tagName === "INPUT",
    ) as HTMLInputElement;
    const csv = "Summary,State,Area\nShip it,Todo,Ops\nBroken,Nope,\n,Todo,\n";
    fireEvent.change(input, { target: { files: [new File([csv], "tasks.csv", { type: "text/csv" })] } });
    expect(await screen.findByText("tasks.csv (3 rows)")).toBeTruthy();
    // "State" and "Area" are not guessed; map them by hand.
    expect((screen.getByRole("combobox", { name: "Title" }) as unknown as HTMLSelectElement).value).toBe("0");
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "1" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText(/1 to import · 0 possible duplicates · 0 already here · 2 errors/)).toBeTruthy();
    expect(screen.getByText("No status “Nope”")).toBeTruthy();
    expect(screen.getByText("No title")).toBeTruthy();
    expect(screen.getByText("New categories: Ops")).toBeTruthy();
    // The row without a title is not sent: the page tells that itself.
    expect(sent).toEqual([
      {
        dryRun: true,
        rows: [
          { line: 2, title: "Ship it", status: "Todo", category: "Ops" },
          { line: 3, title: "Broken", status: "Nope", category: "" },
        ],
      },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Import 1 task" }));
    expect(await screen.findByText("Imported 1 task.", { selector: "output *" })).toBeTruthy();
    expect(sent[1]).toEqual({ dryRun: false, rows: [{ line: 2, title: "Ship it", status: "Todo", category: "Ops" }] });
    expect(finished).toMatchObject({ fileName: "tasks.csv", skipped: 0, failed: 2, newCategories: ["Ops"] });
  });

  it("lists recurring tasks with their rule, next date and failed runs, and saves a new one with its preview", async () => {
    const posted: unknown[] = [];
    const template = { id: "tpl_check", project_id: "prj_1", name: "Backup check", title: "", tags: [], position: 1 };
    const recurrence = {
      id: "rec_1",
      project_id: "prj_1",
      template_id: "tpl_check",
      template_name: "Backup check",
      assignee_user_id: null,
      milestone_id: null,
      rule: { version: 1, freq: "weekly", interval: 2, weekdays: [1, 4] },
      timezone: "Asia/Tokyo",
      starts_on: "2026-01-01",
      ends_on: null,
      due_offset_days: 0,
      start_on_occurrence: true,
      skip_if_open: false,
      next_run_at: "2099-01-04T21:00:00.000Z",
      paused_at: null,
      paused_reason: null,
      last_run: {
        id: "run_1",
        recurrence_id: "rec_1",
        occurrence_date: "2026-03-10",
        status: "failed",
        task_id: null,
        attempts: 5,
        error: "database went away",
      },
    };
    setOverrides({
      "/api/projects/prj_1/task-templates": [template],
      "/api/projects/prj_1/recurrences": [recurrence],
      "/api/projects/prj_1/recurrences/rec_1/runs": [recurrence.last_run],
      "POST /api/projects/prj_1/recurrences": (init?: RequestInit) => {
        posted.push(JSON.parse(String(init?.body ?? "{}")));
        return { ...recurrence, id: "rec_2" };
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=recurrences");
    render(<App />);

    expect(await screen.findByText("Every 2 weeks on Mon, Thu")).toBeTruthy();
    expect(screen.getByText(/Next: Mon, Jan 5, 2099/)).toBeTruthy();
    expect(screen.getByText(/Last: .* Failed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Runs of Backup check" }));
    const runs = await screen.findByRole("dialog", { name: "Runs: Backup check" });
    expect(await within(runs).findByText("database went away")).toBeTruthy();
    expect(within(runs).getByText("5 attempts")).toBeTruthy();
    fireEvent.click(within(runs).getByRole("button", { name: /Dismiss|Close/ }));

    fireEvent.click(screen.getByRole("button", { name: "Add recurring task" }));
    const dialog = await screen.findByRole("dialog", { name: "New recurring task" });
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Repeats" }), { target: { value: "monthly" } });
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Day of the month" }), {
      target: { value: "weekday" },
    });
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Occurrence in the month" }), {
      target: { value: "-1" },
    });
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Weekday" }), { target: { value: "5" } });
    // Five dates, each a Friday.
    const preview = within(dialog).getByRole("group", { name: "Next 5 dates" });
    const dates = within(preview).getAllByText(/Fri/);
    expect(dates).toHaveLength(5);
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(posted).toEqual([
        expect.objectContaining({
          templateId: "tpl_check",
          rule: { freq: "monthly", interval: 1, week: -1, weekday: 5 },
          dueOffsetDays: 0,
          startOnOccurrence: true,
          skipIfOpen: false,
        }),
      ]),
    );
  });
});
