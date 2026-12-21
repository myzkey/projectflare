// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";

const responses: Record<string, unknown> = {
  "/api/me": { id: "usr_1", name: "Local User", email: "local@example.com", group: null },
  "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: "owner" }],
  "/api/workspaces/ws_demo/projects": [
    {
      id: "prj_1",
      workspace_id: "ws_demo",
      my_role: "admin",
      name: "Cloudflare Native MVP",
      slug: "mvp",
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

/** Per-test replacements for the mocked API responses. */
let overrides: Record<string, unknown> = {};

const people = {
  "/api/workspaces/ws_demo/members": [
    { user_id: "usr_1", email: "local@example.com", name: "Local User", role: "owner", created_at: "2026-06-01" },
    { user_id: "usr_2", email: "dev@example.com", name: "Dev", role: "member", created_at: "2026-06-02" },
  ],
  "/api/workspaces/ws_demo/invitations": [
    {
      id: "inv_1",
      workspace_id: "ws_demo",
      email: "new@example.com",
      role: "member",
      project_id: null,
      project_role: null,
      invited_by_name: "Local User",
      expires_at: "2026-12-15T00:00:00.000Z",
      created_at: "2026-12-08T00:00:00.000Z",
    },
  ],
  "/api/projects/prj_1/members": [
    {
      user_id: "usr_1",
      email: "local@example.com",
      name: "Local User",
      role: "admin",
      workspace_role: "owner",
      created_at: "2026-06-01",
    },
    {
      user_id: "usr_2",
      email: "dev@example.com",
      name: "Dev",
      role: "viewer",
      workspace_role: "member",
      created_at: "2026-06-02",
    },
  ],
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
        const response = overrides[`${init?.method ?? "GET"} ${url}`] ?? overrides[url];
        const body =
          typeof response === "function" ? response(init) : (response ?? responses[url as keyof typeof responses]);
        if (!body) {
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }
        return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      }),
    );
  });

  afterEach(() => {
    overrides = {};
    cleanup();
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("renders the project dashboard from API data", async () => {
    overrides = people;
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recent updates" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }));
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.getAllByText("Local User").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("#react")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New task" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks/new");
    expect(screen.getByRole("region", { name: "New task" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Parent task" })).toBeTruthy();
    expect(screen.getByLabelText("Assignee")).toBeTruthy();
    expect(screen.getByLabelText("Category")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("button", { name: /Tasks/ }));
    // The list opens a task in a drawer from the side; "Open page" goes to its own page.
    fireEvent.click(screen.getByRole("button", { name: /^Design React shell/ }));
    const drawer = await screen.findByRole("dialog", { name: "Design React shell" });
    await waitFor(() => expect(window.location.search).toContain("task=tsk_1"));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
    fireEvent.click(within(drawer).getByRole("button", { name: "Open page" }));
    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1");
    expect(screen.getByRole("region", { name: "Comments" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Subtasks" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Details" })).toBeTruthy();
    // Like Backlog, the comment box also changes the status and due date; only changed fields are sent.
    const composer = screen.getByRole("button", { name: "Send comment" }).closest("form") as HTMLFormElement;
    fireEvent.change(within(composer).getByRole("combobox", { name: "Status" }), { target: { value: "done" } });
    fireEvent.change(within(composer).getByLabelText("Due"), { target: { value: "2026-12-24" } });
    fireEvent.click(within(composer).getByRole("button", { name: "Send comment" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ status: "done", dueOn: "2026-12-24" });
    });
    // The assignee is picked from the project's members and sent by id.
    vi.mocked(fetch).mockClear();
    const assignee = within(composer).getByRole("combobox", { name: "Assignee" });
    await waitFor(() => expect(within(assignee).getByRole("option", { name: "Dev" })).toBeTruthy());
    fireEvent.change(assignee, { target: { value: "usr_2" } });
    fireEvent.click(within(composer).getByRole("button", { name: "Send comment" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/tasks/tsk_1") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ assigneeUserId: "usr_2" });
    });
    vi.mocked(fetch).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1/edit");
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
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/tasks/tsk_1"));
    fireEvent.click(screen.getByRole("button", { name: "Back to tasks" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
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
      const body = JSON.parse(String((patch?.[1] as RequestInit | undefined)?.body));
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
    expect(window.location.pathname).toBe("/projects/mvp/gantt");
    // Going to another page closes the menu.
    expect(openMenu.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the selected project from /projects, which has no page of its own", async () => {
    window.history.replaceState(null, "", "/projects");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp"));
    // Projects are picked in the sidebar; there is no "Projects" page in the navigation.
    expect(
      within(screen.getByRole("navigation", { name: "Primary" })).queryByRole("button", { name: /Projects/ }),
    ).toBeNull();
  });

  it("switches the UI language to Japanese", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    // The language is a personal setting: the signed-in card in the sidebar opens them.
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Language" }), { target: { value: "ja" } });

    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("概要")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("タスク一覧")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ja");
  });

  it("lets people rename themselves in their personal settings", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    expect(window.location.pathname).toBe("/account");
    const form = await screen.findByRole("form", { name: "Profile" });
    expect(within(form).getByRole("textbox", { name: "Email" })).toHaveProperty("readOnly", true);
    fireEvent.change(within(form).getByRole("textbox", { name: "Display name" }), { target: { value: "  Ada  " } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      const patch = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith("/api/me") && init?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ name: "  Ada  " });
    });
    // Where they belong, with their role.
    expect(screen.getByRole("list", { name: "Projects" })).toBeTruthy();
  });

  it("supports RTL locales", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    // The language is a personal setting: the signed-in card in the sidebar opens them.
    fireEvent.click(screen.getByRole("button", { name: "Personal settings" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Language" }), { target: { value: "ar" } });

    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByText("نظرة عامة")).toBeTruthy();
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("shows installed plugins and invokes a plugin route", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Plugins/ }));

    expect(screen.getByText("Plugin Catalog")).toBeTruthy();
    expect((await screen.findAllByText("ProjectFlare Demo Plugin")).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Run status/ }));

    expect(await screen.findByText(/projectflare-demo-plugin/)).toBeTruthy();
  });

  it("hides editing from project viewers", async () => {
    overrides = {
      "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: "member" }],
      "/api/workspaces/ws_demo/projects": (responses["/api/workspaces/ws_demo/projects"] as object[]).map(
        (project) => ({
          ...project,
          my_role: "viewer",
        }),
      ),
    };
    window.history.replaceState(null, "", "/projects/prj_1/tasks/tsk_1");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send comment" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveProperty("disabled", true);
    // Integrations hold secrets: project admins only.
    expect(within(screen.getByRole("navigation", { name: "Primary" })).queryByText("Integrations")).toBeNull();
  });

  it("tells people outside every organization to ask for an invitation", async () => {
    overrides = { "/api/workspaces": [] };
    render(<App />);
    expect(await screen.findByRole("heading", { name: "You're not in an organization yet" })).toBeTruthy();
  });

  it("keeps a project selected on pages without one", async () => {
    window.history.replaceState(null, "", "/settings");
    render(<App />);

    // The settings have no project in their path; the first project stays selected for the navigation.
    const nav = within(await screen.findByRole("navigation", { name: "Primary" }));
    expect(await nav.findByRole("button", { name: /Integrations/ })).toBeTruthy();
    fireEvent.click(nav.getByRole("button", { name: /Board/ }));
    expect(window.location.pathname).toBe("/projects/mvp/board");
  });

  it("puts the organization settings at the bottom of the sidebar, apart from the project pages", async () => {
    render(<App />);

    const primary = within(await screen.findByRole("navigation", { name: "Primary" }));
    expect(await primary.findByRole("button", { name: /Overview/ })).toBeTruthy();
    expect(primary.queryByRole("button", { name: /Organization/ })).toBeNull();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Organization" })).getByRole("button", { name: /Organization/ }),
    );
    expect(window.location.pathname).toBe("/settings");
  });

  it("names projects by slug in URLs, and moves old links with the id to it", async () => {
    window.history.replaceState(null, "", "/projects/prj_1/board?view=compact");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/board"));
    expect(window.location.search).toBe("?view=compact");
  });

  it("creates a project on its own page, with its URL and members", async () => {
    const created = {
      ...(responses["/api/workspaces/ws_demo/projects"] as object[])[0],
      id: "prj_2",
      name: "Launch Site",
      slug: "launch-site",
    };
    let list = responses["/api/workspaces/ws_demo/projects"] as object[];
    overrides = {
      ...people,
      "/api/workspaces/ws_demo/projects": () => list,
      "POST /api/workspaces/ws_demo/projects": () => {
        list = [created, ...list];
        return created;
      },
    };
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    expect(window.location.pathname).toBe("/projects/new");
    const form = await screen.findByRole("form", { name: "New project" });
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();

    // The URL follows the name until it is edited.
    fireEvent.change(within(form).getByRole("textbox", { name: "Project name" }), {
      target: { value: "Launch Site!" },
    });
    expect(within(form).getByRole("textbox", { name: "URL" })).toHaveProperty("value", "launch-site");
    expect(within(form).getByText("Opens at /projects/launch-site.")).toBeTruthy();
    // The creator is the admin; the organization's owners are admins everywhere; others get a role here.
    expect(within(form).queryByRole("listitem", { name: "Local User" })).toBeNull();
    fireEvent.change(await within(form).findByRole("combobox", { name: "Project role: Dev" }), {
      target: { value: "editor" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Create project" }));

    await waitFor(() => expect(window.location.pathname).toBe("/projects/launch-site"));
    const post = vi
      .mocked(fetch)
      .mock.calls.find(
        ([url, init]) => String(url).endsWith("/api/workspaces/ws_demo/projects") && init?.method === "POST",
      );
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      name: "Launch Site!",
      slug: "launch-site",
      members: [{ userId: "usr_2", role: "editor" }],
    });
    expect(await screen.findByRole("heading", { name: "Launch Site", level: 1 })).toBeTruthy();
  });

  it("manages organization members and invitations", async () => {
    overrides = people;
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Organization members" });
    expect(await within(list).findByRole("listitem", { name: "Dev" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Role: Dev" }), { target: { value: "admin" } });
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/api/workspaces/ws_demo/members/usr_2",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ role: "admin" }) }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Invitations" }));
    expect(await screen.findByRole("listitem", { name: "new@example.com" })).toBeTruthy();
  });

  it("lists project members with their roles", async () => {
    overrides = people;
    window.history.replaceState(null, "", "/projects/prj_1/members");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Project members" });
    expect(await within(list).findByRole("listitem", { name: "Dev" })).toBeTruthy();
    // The organization owner is an admin through the organization, so their project role is not editable.
    expect(within(list).getByText("Organization Owner")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Project role: Dev" })).toHaveProperty("value", "viewer");
    // Adding people and the role guide are tabs of their own.
    expect(screen.queryByRole("form", { name: "Add organization members" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Roles" }));
    await waitFor(() => expect(window.location.search).toBe("?tab=roles"));
    expect(await screen.findByRole("region", { name: "What each role can do" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add from organization" }));
    expect(await screen.findByRole("region", { name: "Add organization members" })).toBeTruthy();
  });
});
