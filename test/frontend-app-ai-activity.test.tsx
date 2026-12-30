// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { aiSessionDisplayState, aiSessionStaleMs } from "@/entities/ai-activity";
import type { AiSession } from "@/shared/api";
import { people, preloadApp, reply, resetApp, responses, setOverrides, stubAppApi } from "./support/app";

beforeAll(preloadApp, 60_000);

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const session = (overrides: Partial<AiSession>): AiSession => ({
  id: "ais_1",
  project_id: "prj_1",
  actor_user_id: "usr_2",
  tool: "claude_code",
  title: null,
  state: "active",
  started_at: ago(30 * 60_000),
  last_seen_at: ago(60_000),
  ended_at: null,
  ...overrides,
});

const sessionsPath = "/api/projects/prj_1/ai-activity/sessions";
const settingsPath = "/api/projects/prj_1/ai-activity/settings";

function sessionRequests() {
  return vi
    .mocked(fetch)
    .mock.calls.map(([url]) => String(url))
    .filter((url) => url.startsWith(sessionsPath + "?"));
}

function openPage() {
  window.history.replaceState(null, "", "/projects/mvp/ai-activity");
  render(<App />);
}

describe("React app: AI activity", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("tells reporting, unknown and ended sessions apart, and opens a session's activities", async () => {
    setOverrides({
      ...people,
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: "usr_1", updated_at: ago(0) },
      [sessionsPath]: {
        items: [
          session({ id: "ais_live", title: "Fix login" }),
          session({ id: "ais_quiet", title: "Long refactor", state: "idle", last_seen_at: ago(20 * 60_000) }),
          session({ id: "ais_done", title: "Docs pass", state: "ended", ended_at: ago(5 * 60_000) }),
        ],
        has_more: false,
        next_cursor: null,
      },
      [`${sessionsPath}/ais_live/activities`]: {
        session: session({ id: "ais_live" }),
        items: [
          {
            id: "act_1",
            session_id: "ais_live",
            kind: "implementation",
            title: "Login form",
            summary: "Fixed **validation**. <img src=x onerror=alert(1)> [docs](javascript:alert(1))",
            outcome: "Tests pass",
            started_at: ago(20 * 60_000),
            ended_at: ago(5 * 60_000),
          },
        ],
        has_more: false,
        next_cursor: null,
      },
    });
    openPage();

    const feed = await screen.findByRole("feed", { name: "Sessions" });
    const live = (await within(feed).findByText("Fix login")).closest("article") as HTMLElement;
    const quiet = within(feed).getByText("Long refactor").closest("article") as HTMLElement;
    const done = within(feed).getByText("Docs pass").closest("article") as HTMLElement;
    expect(within(live).getByText("Reported active")).toBeTruthy();
    // Silent for 20 minutes: not "waiting", but unknown.
    expect(within(quiet).getByText("Unknown")).toBeTruthy();
    expect(within(quiet).getByText(/No report for 15 minutes/)).toBeTruthy();
    expect(within(done).getByText("Ended")).toBeTruthy();
    // The actor is the member's display name, with the tool.
    expect(within(live).getByText(/Dev · Claude Code · Last report/)).toBeTruthy();

    fireEvent.click(within(live).getByRole("button", { name: "Show activities" }));
    const activities = await within(live).findByRole("list", { name: "Activities" });
    expect(within(activities).getByText("Login form")).toBeTruthy();
    expect(within(activities).getByText("Implementation")).toBeTruthy();
    expect(await within(activities).findByText("validation")).toBeTruthy();
    expect(within(activities).getByText("Tests pass")).toBeTruthy();
    // What a client wrote is never run: no raw HTML, no script link.
    expect(activities.querySelector("img")).toBeNull();
    expect(activities.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it("filters by member, tool and state, and pages with the cursor", async () => {
    setOverrides({
      ...people,
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: null, updated_at: null },
    });
    stubAppApi();
    const base = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname !== sessionsPath) return base?.(input, init) as Promise<Response>;
      const cursor = url.searchParams.get("cursor");
      return reply(
        cursor
          ? { items: [session({ id: "ais_old", title: "Older work" })], has_more: false, next_cursor: null }
          : { items: [session({ id: "ais_new", title: "Newer work" })], has_more: true, next_cursor: "c1" },
      );
    });
    openPage();

    expect(await screen.findByText("Newer work")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Older work")).toBeTruthy();
    expect(sessionRequests().some((url) => url.includes("cursor=c1"))).toBe(true);

    fireEvent.change(screen.getByRole("combobox", { name: "Member" }), { target: { value: "usr_2" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Tool" }), { target: { value: "claude_code" } });
    fireEvent.change(screen.getByRole("combobox", { name: "State" }), { target: { value: "ended" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Period" }), { target: { value: "7d" } });
    await waitFor(() => {
      const last = new URL(sessionRequests().at(-1) ?? "", "http://localhost").searchParams;
      expect(last.get("userId")).toBe("usr_2");
      expect(last.get("tool")).toBe("claude_code");
      expect(last.get("state")).toBe("ended");
      expect(last.get("from")).toBeTruthy();
    });
    expect(window.location.search).toContain("member=usr_2");

    // Refresh reads again.
    const before = sessionRequests().length;
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(sessionRequests().length).toBeGreaterThan(before));
  });

  it("says when sharing is off, and lets an admin turn it on", async () => {
    setOverrides({
      ...people,
      [settingsPath]: { project_id: "prj_1", enabled: false, updated_by_user_id: null, updated_at: null },
      [`PUT ${settingsPath}`]: () => ({
        project_id: "prj_1",
        enabled: true,
        updated_by_user_id: "usr_1",
        updated_at: ago(0),
      }),
      [sessionsPath]: { items: [], has_more: false, next_cursor: null },
    });
    openPage();

    expect(await screen.findByText(/AI activity sharing is off/)).toBeTruthy();
    // The setup steps are open while it is off, with the token's way.
    expect(screen.getByRole("button", { name: "Create a token" })).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Share AI activity" }));
    await waitFor(() => {
      const put = vi
        .mocked(fetch)
        .mock.calls.find(([url, init]) => String(url).endsWith(settingsPath) && init?.method === "PUT");
      expect(JSON.parse(String(put?.[1]?.body))).toEqual({ enabled: true });
    });
  });

  it("shows no switch to a viewer, and says when the activity cannot be read", async () => {
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/projects": [
        {
          id: "prj_1",
          workspace_id: "ws_demo",
          my_role: "viewer",
          name: "Cloudflare Native MVP",
          slug: "mvp",
          description: "",
          status: "active",
          starts_on: null,
          due_on: null,
          github_repository_url: null,
        },
      ],
      "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: "member" }],
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: null, updated_at: null },
    });
    stubAppApi();
    const base = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      new URL(String(input), "http://localhost").pathname === sessionsPath
        ? reply({ error: "internal_error" }, 500)
        : (base?.(input, init) as Promise<Response>),
    );
    openPage();

    expect(await screen.findByText("This project accepts AI activity. Project admins turn it on or off.")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Share AI activity" })).toBeNull();
    expect(await screen.findByText("AI activity could not be loaded.", {}, { timeout: 10_000 })).toBeTruthy();
  });

  it("says when the person may not see the project's activity", async () => {
    stubAppApi();
    const base = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      new URL(String(input), "http://localhost").pathname === settingsPath
        ? reply({ error: "forbidden" }, 403)
        : (base?.(input, init) as Promise<Response>),
    );
    openPage();

    expect(await screen.findByText("You cannot see this project's AI activity.", {}, { timeout: 10_000 })).toBeTruthy();
  });

  it("deletes one's own session, and everyone's only from an admin, after asking", async () => {
    setOverrides({
      ...people,
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: null, updated_at: null },
      [sessionsPath]: {
        items: [
          session({ id: "ais_mine", title: "My work", actor_user_id: "usr_1" }),
          session({ id: "ais_theirs", title: "Their work", actor_user_id: "usr_2" }),
        ],
        has_more: false,
        next_cursor: null,
      },
      [`DELETE ${sessionsPath}/ais_mine`]: () => ({ deleted: 1 }),
      [`DELETE ${sessionsPath}`]: () => ({ deleted: 2 }),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    openPage();

    const mine = (await screen.findByText("My work")).closest("article") as HTMLElement;
    fireEvent.click(within(mine).getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledWith("Delete this session and its activities? This cannot be undone.");
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([url, init]) => String(url).endsWith(`${sessionsPath}/ais_mine`) && init?.method === "DELETE",
          ),
      ).toBe(true),
    );
    // The project admin may delete anyone's, and everyone's at once.
    const theirs = screen.getByText("Their work").closest("article") as HTMLElement;
    expect(within(theirs).getByRole("button", { name: "Delete" })).toBeTruthy();
    fireEvent.click(screen.getByText("Deleting what was shared"));
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete everyone's AI activity" }));
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(([url, init]) => String(url).endsWith(sessionsPath) && init?.method === "DELETE"),
    ).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete everyone's AI activity" }));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(([url, init]) => String(url).endsWith(sessionsPath) && init?.method === "DELETE"),
      ).toBe(true),
    );
    confirm.mockRestore();
  });

  it("offers a viewer only their own sessions to delete", async () => {
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/projects": [
        {
          id: "prj_1",
          workspace_id: "ws_demo",
          my_role: "viewer",
          name: "Cloudflare Native MVP",
          slug: "mvp",
          description: "",
          status: "active",
          starts_on: null,
          due_on: null,
          github_repository_url: null,
        },
      ],
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: null, updated_at: null },
      [sessionsPath]: {
        items: [
          session({ id: "ais_mine", title: "My work", actor_user_id: "usr_1" }),
          session({ id: "ais_theirs", title: "Their work", actor_user_id: "usr_2" }),
        ],
        has_more: false,
        next_cursor: null,
      },
    });
    openPage();

    const mine = (await screen.findByText("My work")).closest("article") as HTMLElement;
    expect(within(mine).getByRole("button", { name: "Delete" })).toBeTruthy();
    const theirs = screen.getByText("Their work").closest("article") as HTMLElement;
    expect(within(theirs).queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete my AI activity" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete everyone's AI activity" })).toBeNull();
  });

  it("links an activity to tasks by hand, removes a link, and makes a task from the work", async () => {
    const activity = {
      id: "act_1",
      session_id: "ais_live",
      kind: "implementation",
      title: "Login form",
      summary: "Fixed validation.",
      outcome: "Tests pass",
      started_at: ago(20 * 60_000),
      ended_at: ago(5 * 60_000),
      tasks: [{ id: "tsk_1", number: 1, title: "Design React shell" }],
    };
    const linkPath = (taskId: string) => `/api/projects/prj_1/ai-activity/activities/act_1/tasks/${taskId}`;
    setOverrides({
      ...people,
      [settingsPath]: { project_id: "prj_1", enabled: true, updated_by_user_id: null, updated_at: null },
      [sessionsPath]: { items: [session({ id: "ais_live", title: "Fix login" })], has_more: false, next_cursor: null },
      [`${sessionsPath}/ais_live/activities`]: {
        session: session({ id: "ais_live" }),
        items: [activity],
        has_more: false,
        next_cursor: null,
      },
      [`PUT ${linkPath("tsk_2")}`]: () => ({ linked: true }),
      [`PUT ${linkPath("tsk_new")}`]: () => ({ linked: true }),
      [`DELETE ${linkPath("tsk_1")}`]: () => ({}),
      "POST /api/projects/prj_1/tasks": (init?: RequestInit) => ({
        id: "tsk_new",
        project_id: "prj_1",
        status: "todo",
        ...JSON.parse(String(init?.body ?? "{}")),
      }),
    });
    openPage();
    const calls = (method: string, path: string) =>
      vi.mocked(fetch).mock.calls.filter(([url, init]) => String(url).endsWith(path) && init?.method === method);

    const live = (await screen.findByText("Fix login")).closest("article") as HTMLElement;
    fireEvent.click(within(live).getByRole("button", { name: "Show activities" }));
    const entry = await within(live).findByRole("listitem", { name: "Login form" });
    expect(within(entry).getByRole("button", { name: /^(\S+-\d+ )?Design React shell$/ })).toBeTruthy();

    fireEvent.click(within(entry).getByRole("button", { name: "Unlink Design React shell" }));
    await waitFor(() => expect(calls("DELETE", linkPath("tsk_1"))).toHaveLength(1));

    fireEvent.click(within(entry).getByRole("button", { name: "Link a task" }));
    const picker = await screen.findByRole("dialog", { name: "Link a task" });
    // The task already linked is not offered again.
    expect(within(picker).queryByRole("button", { name: /Link Design React shell/ })).toBeNull();
    const tasks = responses["/api/projects/prj_1/tasks"] as { id: string; title: string }[];
    const other = tasks.find((task) => task.id !== "tsk_1")!;
    fireEvent.change(within(picker).getByRole("textbox", { name: "Search by key or title" }), {
      target: { value: other.title.slice(0, 6) },
    });
    fireEvent.click(within(picker).getByRole("button", { name: `Link ${other.title}` }));
    await waitFor(() => expect(calls("PUT", linkPath(other.id))).toHaveLength(1));

    fireEvent.click(within(entry).getByRole("button", { name: "Create a task from this work" }));
    const form = await screen.findByRole("form", { name: "Create a task from this work" });
    // Filled in from the work, to check and change first.
    expect(within(form).getByRole("textbox", { name: "Title" })).toHaveProperty("value", "Login form");
    expect(within(form).getByRole("textbox", { name: "Description" })).toHaveProperty(
      "value",
      "Fixed validation.\n\nOutcome and what is left: Tests pass",
    );
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), { target: { value: "Harden login" } });
    fireEvent.click(within(form).getByRole("button", { name: "Create and link" }));
    await waitFor(() => expect(calls("PUT", linkPath("tsk_new"))).toHaveLength(1));
    const created = calls("POST", "/api/projects/prj_1/tasks");
    expect(created).toHaveLength(1);
    expect(JSON.parse(String(created[0]?.[1]?.body))).toMatchObject({ title: "Harden login" });
    // Told once the link is made, after the dialog has gone.
    expect(await screen.findByText("Task created and linked.")).toBeTruthy();
    // The dialog closed once the task was made: it cannot be made twice.
    expect(screen.queryByRole("form", { name: "Create a task from this work" })).toBeNull();

    // A linked task opens its own page.
    fireEvent.click(within(entry).getByRole("button", { name: /^(\S+-\d+ )?Design React shell$/ }));
    expect(window.location.pathname).toMatch(/^\/projects\/mvp\/tasks\/[^/]+$/);
  });

  it("shows a task's linked AI activity on its page", async () => {
    setOverrides({
      ...people,
      "/api/tasks/tsk_1/ai-activities": {
        items: [
          {
            id: "act_1",
            session_id: "ais_1",
            kind: "implementation",
            title: "Shell layout",
            summary: "Built the **shell**.",
            outcome: null,
            started_at: ago(60 * 60_000),
            ended_at: ago(30 * 60_000),
            session: session({ id: "ais_1" }),
          },
        ],
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks/tsk_1");
    render(<App />);

    const list = await screen.findByRole("list", { name: "AI activity" });
    expect(within(list).getByText("Shell layout")).toBeTruthy();
    expect(within(list).getByText(/Claude Code ·/)).toBeTruthy();
    expect(await within(list).findByText("shell")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open AI activity" }));
    expect(window.location.pathname).toBe("/projects/mvp/ai-activity");
  });

  it("counts a session silent past 15 minutes as unknown, whatever it last reported", () => {
    const now = Date.now();
    const at = (ms: number) => new Date(now - ms).toISOString();
    expect(aiSessionDisplayState(session({ last_seen_at: at(aiSessionStaleMs - 1000) }), now)).toBe("active");
    expect(aiSessionDisplayState(session({ last_seen_at: at(aiSessionStaleMs + 1000) }), now)).toBe("unknown");
    expect(aiSessionDisplayState(session({ state: "idle", last_seen_at: at(aiSessionStaleMs + 1000) }), now)).toBe(
      "unknown",
    );
    expect(aiSessionDisplayState(session({ state: "ended", last_seen_at: at(86_400_000) }), now)).toBe("ended");
  });
});
