// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";

const responses: Record<string, unknown> = {
  "/api/me": { id: "usr_1", name: "Local User", email: "local@example.com", group: null },
  "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", slug: "demo" }],
  "/api/workspaces/ws_demo/projects": [
    {
      id: "prj_1",
      workspace_id: "ws_demo",
      name: "Cloudflare Native MVP",
      description: "A real project dashboard",
      status: "active",
      starts_on: "2026-06-01",
      due_on: "2026-07-15",
      github_repository_url: null,
    },
  ],
  "/api/plugins/catalog": [
    {
      id: "projectflare-demo-plugin",
      name: "ProjectFlare Demo Plugin",
      version: "0.1.0",
      description: "A first-party sample plugin",
      entrypoint: "builtin:projectflare-demo-plugin",
      capabilities: ["routes:register", "hooks.lifecycle:register", "storage:kv"],
      hooks: ["plugin:install"],
      routes: [{ name: "status", method: "POST", description: "Status route" }],
      storage: [{ name: "kv", indexes: ["key"] }],
    },
  ],
  "/api/workspaces/ws_demo/plugins": [
    {
      workspace_id: "ws_demo",
      plugin_id: "projectflare-demo-plugin",
      version: "0.1.0",
      enabled: 1,
      capabilities_json: '["routes:register","hooks.lifecycle:register","storage:kv"]',
      settings_json: null,
      installed_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
      descriptor: {
        id: "projectflare-demo-plugin",
        name: "ProjectFlare Demo Plugin",
        version: "0.1.0",
        description: "A first-party sample plugin",
        entrypoint: "builtin:projectflare-demo-plugin",
        capabilities: ["routes:register", "hooks.lifecycle:register", "storage:kv"],
      },
    },
  ],
  "/api/workspaces/ws_demo/plugins/projectflare-demo-plugin/routes/status": {
    plugin: { id: "projectflare-demo-plugin", enabled: true },
    workspaceId: "ws_demo",
    input: { projectId: "prj_1" },
  },
  "/api/projects/prj_1/statuses": [
    {
      id: "todo",
      project_id: "prj_1",
      name: "Todo",
      color: "#64748b",
      position: 1,
      is_done: 0,
      is_archived: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
    {
      id: "in_progress",
      project_id: "prj_1",
      name: "In Progress",
      color: "#2563eb",
      position: 2,
      is_done: 0,
      is_archived: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
    {
      id: "done",
      project_id: "prj_1",
      name: "Done",
      color: "#16a34a",
      position: 3,
      is_done: 1,
      is_archived: 0,
      created_at: "2026-06-12T00:00:00.000Z",
      updated_at: "2026-06-12T00:00:00.000Z",
    },
  ],
  "/api/projects/prj_1/tasks": [
    {
      id: "tsk_1",
      project_id: "prj_1",
      title: "Design React shell",
      description: "Replace inline HTML with Vite assets",
      status: "in_progress",
      priority: "high",
      assignee_user_id: "usr_1",
      assignee_name: "Local User",
      parent_task_id: null,
      category_id: "cat_product",
      category_name: "Product",
      category_color: "#16a34a",
      milestone_id: "ms_mvp",
      milestone_name: "MVP",
      milestone_due_on: "2026-07-15",
      tags: ["react", "ui"],
      starts_on: "2026-06-10",
      due_on: "2026-06-18",
      progress: 60,
      source: "app",
    },
    {
      id: "tsk_2",
      project_id: "prj_1",
      title: "Wire child tasks",
      description: "Nest related work under a parent",
      status: "todo",
      priority: "medium",
      assignee_user_id: null,
      assignee_name: null,
      parent_task_id: "tsk_1",
      category_id: "cat_product",
      category_name: "Product",
      category_color: "#16a34a",
      milestone_id: "ms_mvp",
      milestone_name: "MVP",
      milestone_due_on: "2026-07-15",
      tags: ["nesting"],
      starts_on: null,
      due_on: null,
      progress: 10,
      source: "app",
    },
  ],
  "/api/projects/prj_1/dependencies": [],
  "/api/projects/prj_1/wiki": [
    {
      id: "wiki_1",
      project_id: "prj_1",
      title: "Architecture",
      slug: "architecture",
      body_markdown: "# Architecture",
      updated_at: "2026-06-11T00:00:00.000Z",
    },
  ],
  "/api/workspaces/ws_demo/github/repositories": [],
  "/api/projects/prj_1/github/events": [],
  "/api/projects/prj_1/webhook-endpoints": [],
  "/api/projects/prj_1/notification-channels": [],
  "/api/projects/prj_1/notifications": [],
  "/api/tasks/tsk_1/comments": [],
  "/api/wiki/wiki_1/revisions": [],
};

describe("React app", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("projectflare.locale", "en");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
        const url = (path.startsWith("http") ? new URL(path).pathname : path).split("?")[0];
        // Updates echo the patch back, like the API does with the saved task.
        if (init?.method === "PATCH") {
          const patch = JSON.parse(String(init.body ?? "{}"));
          return new Response(JSON.stringify({ id: url.split("/").pop(), ...patch }), {
            headers: { "content-type": "application/json" },
          });
        }
        const body = responses[url];
        if (!body) {
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }
        return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("renders the project dashboard from API data", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recent updates" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }));
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.getAllByText("Local User").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("#react")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New task" }));
    expect(window.location.pathname).toBe("/projects/prj_1/tasks/new");
    expect(screen.getByRole("region", { name: "New task" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Parent task" })).toBeTruthy();
    expect(screen.getByLabelText("Assignee")).toBeTruthy();
    expect(screen.getByLabelText("Category")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Design React shell/ }));
    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    expect(window.location.pathname).toBe("/projects/prj_1/tasks/tsk_1");
    expect(screen.getByRole("region", { name: "Comments" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Subtasks" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Details" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(window.location.pathname).toBe("/projects/prj_1/tasks/tsk_1/edit");
    const title = screen.getByRole("textbox", { name: "Task title" }) as HTMLInputElement;
    expect(title.value).toBe("Design React shell");
    fireEvent.change(title, { target: { value: "Design React shell v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ title: "Design React shell v2" });
    });
    await waitFor(() => expect(window.location.pathname).toBe("/projects/prj_1/tasks/tsk_1"));
    fireEvent.click(screen.getByRole("button", { name: "Back to tasks" }));
    expect(window.location.pathname).toBe("/projects/prj_1/tasks");
    fireEvent.click(screen.getByRole("button", { name: /Integrations/ }));
    expect(screen.getByRole("region", { name: "Linked repositories" })).toBeTruthy();
    expect(screen.queryByPlaceholderText("Slack Incoming Webhook URL")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByPlaceholderText("Slack Incoming Webhook URL")).toBeTruthy();
    expect(screen.getByDisplayValue("slack")).toBeTruthy();
    expect(screen.getAllByText("Demo Workspace").length).toBeGreaterThan(0);
    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("Overview")).toBeTruthy();
  });

  it("searches tasks on the task list page", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }));
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    // Child tasks are folded under their parent until expanded.
    expect(screen.queryByText("Wire child tasks")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show 1 subtasks" });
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

  it("pages through long task lists", async () => {
    const original = responses["/api/projects/prj_1/tasks"];
    const base = (original as Array<Record<string, unknown>>)[1];
    responses["/api/projects/prj_1/tasks"] = Array.from({ length: 120 }, (_, index) => ({
      ...base,
      id: `tsk_page_${index}`,
      title: `Paged task ${index + 1}`,
      parent_task_id: null,
    }));
    try {
      render(<App />);
      expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
      fireEvent.click(
        within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }),
      );

      expect(await screen.findByText("1–50 of 120")).toBeTruthy();
      expect(screen.getByText("Paged task 50")).toBeTruthy();
      expect(screen.queryByText("Paged task 51")).toBeNull();

      const pages = screen.getByRole("navigation", { name: "Task pages" });
      fireEvent.click(within(pages).getByRole("button", { name: "3" }));
      expect(screen.getByText("101–120 of 120")).toBeTruthy();
      expect(screen.getByText("Paged task 120")).toBeTruthy();
      expect(within(pages).getByRole("button", { name: "Next page" })).toHaveProperty("disabled", true);

      fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), { target: { value: "11" } });
      expect(screen.getByText("1–11 of 11")).toBeTruthy();
      expect(screen.queryByRole("navigation", { name: "Task pages" })).toBeNull();
    } finally {
      responses["/api/projects/prj_1/tasks"] = original;
    }
  });

  it("shows scheduled tasks on the Gantt chart", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Gantt/ }));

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
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Gantt/ }));
    const chart = await screen.findByRole("figure", { name: "Gantt chart" });
    const bar = within(chart).getByRole("button", { name: /^Design React shell: / });
    fireEvent.keyDown(bar, { key: "ArrowRight" });

    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "PATCH");
      expect(patch).toBeTruthy();
      const body = JSON.parse(String((patch?.[1] as RequestInit).body));
      expect(Object.keys(body)).toEqual(expect.arrayContaining(["startsOn", "dueOn"]));
    });
  });

  it("shows tasks as a board on their own page", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Board/ }));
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
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(screen.getByRole("region", { name: "Done" }), { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: "Done" }), { dataTransfer });
    expect(
      within(screen.getByRole("region", { name: "Done" })).getByRole("button", { name: "Design React shell" }),
    ).toBeTruthy();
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
    expect(window.location.pathname).toBe("/projects/prj_1/board");
    await waitFor(() => expect(window.location.search).toContain("task=tsk_1"));
    expect(within(drawer).getByRole("region", { name: "Comments" })).toBeTruthy();
    fireEvent.click(within(drawer).getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("offers a menu and a bottom tab bar for small screens", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    const openMenu = screen.getAllByRole("button", { name: "Menu" })[0];
    expect(openMenu.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(openMenu);
    expect(openMenu.getAttribute("aria-expanded")).toBe("true");

    const bottomBar = screen.getByRole("navigation", { name: "Menu" });
    fireEvent.click(within(bottomBar).getByRole("button", { name: "Gantt" }));
    expect(window.location.pathname).toBe("/projects/prj_1/gantt");
    // Going to another page closes the menu.
    expect(openMenu.getAttribute("aria-expanded")).toBe("false");
  });

  it("lists projects with task progress", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Projects/ }),
    );

    expect(await screen.findByRole("heading", { name: "Projects", level: 1 })).toBeTruthy();
    expect(await screen.findByText("0/2 done")).toBeTruthy();
    expect(screen.getByText("2 open")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("article")).getByRole("button", { name: "Cloudflare Native MVP" }));
    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
  });

  it("switches the UI language to Japanese", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Language" }), { target: { value: "ja" } });

    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("概要")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("タスク一覧")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ja");
  });

  it("supports RTL locales", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Language" }), { target: { value: "ar" } });

    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("نظرة عامة")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("shows installed plugins and invokes a plugin route", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Plugins/ }));

    expect(screen.getByText("Plugin Catalog")).toBeTruthy();
    expect(screen.getAllByText("ProjectFlare Demo Plugin").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Run status/ }));

    expect(await screen.findByText(/projectflare-demo-plugin/)).toBeTruthy();
  });
});
