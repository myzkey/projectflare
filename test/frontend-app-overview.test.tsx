// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadApp, resetApp, stubAppApi, overrides, people, setOverrides } from "./support/app";

beforeAll(preloadApp, 60_000);

describe("React app: the project overview and its report", () => {
  beforeEach(() => stubAppApi());
  afterEach(() => {
    vi.useRealTimers();
    resetApp();
  });

  it("renders the project dashboard from API data", async () => {
    setOverrides(people);
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recent updates" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Tasks/ }),
    );
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.getAllByText("Local User").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("react").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "New task" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks/new");
    // The form's page loads on demand.
    expect(await screen.findByRole("region", { name: "New task" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Parent task" })).toBeTruthy();
    expect(screen.getByLabelText("Assignee")).toBeTruthy();
    expect(screen.getByLabelText("Category")).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: /Tasks/ }),
    );
    // A click on a task's row opens it in a drawer from the side; "Open page" goes to its own page.
    const row = (await screen.findByRole("link", { name: /^Design React shell/ })).closest("tr") as HTMLElement;
    fireEvent.click(row.querySelectorAll("td")[1] as HTMLElement);
    const drawer = await screen.findByRole("dialog", { name: "Design React shell" });
    await waitFor(() => expect(window.location.search).toContain("task=tsk_1"));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
    fireEvent.click(within(drawer).getByRole("button", { name: "Open page" }));
    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1");
    expect(screen.getByRole("region", { name: "Activity" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Subtasks" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Details" })).toBeTruthy();
    // The properties are edited in place; each change sends only that field.
    const details = screen.getByRole("region", { name: "Details" });
    fireEvent.change(within(details).getByRole("combobox", { name: "Status" }), { target: { value: "done" } });
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ status: "done" });
    });
    // The assignee is picked from the project's members and sent by id.
    vi.mocked(fetch).mockClear();
    const assignee = within(screen.getByRole("region", { name: "Details" })).getByRole("combobox", {
      name: "Assignee",
    });
    await waitFor(() => expect(within(assignee).getByRole("option", { name: "Dev" })).toBeTruthy());
    fireEvent.change(assignee, { target: { value: "usr_2" } });
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ assigneeUserId: "usr_2" });
    });
    vi.mocked(fetch).mockClear();
    // Edit is in the ⋯ menu (and on E).
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Edit/ }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1/edit");
    const title = screen.getByRole("textbox", { name: "Task title" }) as HTMLInputElement;
    expect(title.value).toBe("Design React shell");
    fireEvent.change(title, { target: { value: "Design React shell v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      // Only what the form changed is sent (the task here has no version to send against).
      expect(Object.keys(JSON.parse(String(patch?.[1]?.body)))).toEqual(["title"]);
      expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ title: "Design React shell v2" });
    });
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1"));
    fireEvent.click(screen.getByRole("button", { name: "Back to tasks" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
    // Integrations are a tab of the project's settings.
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: "Settings" }),
    );
    expect(window.location.pathname).toBe("/projects/mvp/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Integrations" }));
    await waitFor(() => expect(window.location.search).toBe("?tab=integrations"));
    expect(window.location.pathname).toBe("/projects/mvp/settings");
    expect(await screen.findByRole("region", { name: "Linked repositories" })).toBeTruthy();
    // Still the settings in the navigation, with its tab marked.
    expect(
      within(screen.getByRole("navigation", { name: "Project navigation" }))
        .getByRole("button", { name: "Settings" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("button", { name: "Integrations" }).getAttribute("aria-current")).toBe("true");
    expect(screen.queryByPlaceholderText("Slack Incoming Webhook URL")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByPlaceholderText("Slack Incoming Webhook URL")).toBeTruthy();
    expect(screen.getByDisplayValue("Slack")).toBeTruthy();
    expect(screen.getAllByText("Demo Workspace").length).toBeGreaterThan(0);
    expect(within(screen.getByRole("navigation", { name: "Project navigation" })).getByText("Overview")).toBeTruthy();
  });

  it("lets each person rearrange and hide the overview's cards", async () => {
    window.history.replaceState(null, "", "/projects/mvp");
    render(<App />);

    // At first the overview leaves out the breakdowns and the flow metrics.
    expect(await screen.findByRole("region", { name: "About this project" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Flow metrics" })).toBeNull();
    expect(screen.queryByRole("region", { name: "By status" })).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: "Edit layout" }));
    const flow = screen.getByRole("group", { name: "Flow metrics" });
    fireEvent.click(within(flow).getByRole("button", { name: "Show" }));
    fireEvent.click(within(flow).getByRole("button", { name: "Move up" }));
    const about = screen.getByRole("group", { name: "About this project" });
    fireEvent.click(within(about).getByRole("button", { name: "Hide" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(screen.queryByRole("region", { name: "About this project" })).toBeNull();
    expect(await screen.findByRole("region", { name: "Flow metrics" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("projectflare.overview-layout") ?? "{}")).toMatchObject({
      main: ["milestones", "byStatus", "flow", "byMember"],
      hidden: ["byStatus", "byMember", "about"],
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit layout" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("region", { name: "About this project" })).toBeTruthy();
    expect(localStorage.getItem("projectflare.overview-layout")).toBeNull();
  });

  it("reports a period's progress and copies it as Markdown", async () => {
    // Dates of another year are written with it: the report is read in the year its dates are in.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 5, 24, 12) });
    const asked: string[] = [];
    overrides["/api/projects/prj_1/report"] = (init?: RequestInit) => {
      void init;
      return {
        from: "",
        to: "",
        created: [
          { id: "tsk_9", task_key: "MVP-9", title: "Fresh", status: "todo", assignee_name: null, due_on: null },
        ],
        completed: [
          {
            id: "tsk_1",
            task_key: "MVP-1",
            title: "Design React shell",
            status: "done",
            assignee_name: "Platform Engineer",
            due_on: "2026-06-18",
            completed_at: "2026-06-17T03:00:00.000Z",
          },
        ],
        transitions: [{ status: "done", count: 1 }],
        open_with_due_date: [
          {
            id: "tsk_2",
            task_key: "MVP-2",
            title: "Late work",
            status: "todo",
            assignee_name: null,
            due_on: "2026-06-16",
          },
          {
            id: "tsk_3",
            task_key: "MVP-3",
            title: "Next week",
            status: "todo",
            assignee_name: null,
            due_on: "2026-06-23",
          },
        ],
        flow: { completed_count: 1, median_lead_time_hours: 24, median_cycle_time_hours: 48, rework_count: 0 },
      };
    };
    const fetchMock = vi.mocked(fetch);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    window.history.replaceState(null, "", "/projects/mvp/report?date=2026-06-17");
    render(<App />);

    // The week from Monday that holds the date, asked for by its local bounds.
    expect(await screen.findByText("Mon, Jun 15 – Sun, Jun 21")).toBeTruthy();
    for (const [input] of fetchMock.mock.calls) if (String(input).includes("/report?")) asked.push(String(input));
    const query = new URLSearchParams(asked.at(-1)?.split("?")[1]);
    expect(new Date(query.get("from") ?? "").getTime()).toBe(new Date(2026, 5, 15).getTime());
    expect(new Date(query.get("to") ?? "").getTime()).toBe(new Date(2026, 5, 22).getTime());

    const overdue = await screen.findByRole("list", { name: "Open tasks past their due date" });
    expect(within(overdue).getByRole("listitem", { name: "MVP-2 Late work" })).toBeTruthy();
    const upcoming = screen.getByRole("list", { name: "Due in the next period" });
    expect(within(upcoming).getByRole("listitem", { name: "MVP-3 Next week" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const markdown = String((writeText.mock.calls[0] as unknown[])[0]);
    expect(markdown).toContain("# Cloudflare Native MVP progress report");
    expect(markdown).toContain("- Completed: 1\n- Overdue: 1");
    // Durations as the metrics card writes them: one day is singular.
    expect(markdown).toContain("- Median lead time: 1 day\n- Median cycle time: 2 days");
    expect(markdown).toContain("- MVP-1 Design React shell — Platform Engineer");
    expect(markdown).toContain(
      "## Due in the next period (Mon, Jun 22 – Sun, Jun 28)\n\n- MVP-3 Next week — due Tue, Jun 23",
    );

    // The month view, then the month before.
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(await screen.findByText("Mon, Jun 1 – Tue, Jun 30")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous period" }));
    expect(await screen.findByText("Fri, May 1 – Sun, May 31")).toBeTruthy();
  });
});
