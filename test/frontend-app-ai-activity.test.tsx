// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { aiSessionDisplayState, aiSessionStaleMs } from "@/entities/ai-activity";
import type { AiSession } from "@/shared/api";
import { people, preloadApp, reply, resetApp, setOverrides, stubAppApi } from "./support/app";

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
