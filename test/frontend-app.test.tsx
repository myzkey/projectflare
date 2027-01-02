// @vitest-environment jsdom

import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { App } from "@/app/app";
import { notify, useNotice } from "@/shared/lib";
import { preloadApp, reply, resetApp, responses, stubApi } from "./support/app";

// The app's pages, one file each: frontend-app-*.test.tsx. Here, the screens tested with an API of their own.
beforeAll(preloadApp, 60_000);

describe("System update", () => {
  const overview = (changes: Record<string, unknown> = {}) => ({
    running: { version: "v1.1.0", build: "111111111111", tag: "v1.1.0", commit_sha: "1".repeat(40) },
    latest: {
      tag: "v1.2.0",
      commit_sha: "2".repeat(40),
      name: "v1.2.0",
      notes: "- Faster boards",
      url: "https://github.com/myzkey/projectflare/releases/tag/v1.2.0",
      published_at: "2026-12-20T00:00:00.000Z",
    },
    checked_at: "2026-12-21T00:00:00.000Z",
    check_error: null,
    update_available: true,
    hook_configured: true,
    active: null,
    updates: [],
    deployments: [],
    ...changes,
  });
  let current: ReturnType<typeof overview>;
  let requestedTag: string | null;

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    requestedTag = null;
    current = overview();
    stubApi((url, init) => {
      if (url === "/api/system/update" && init?.method === "POST") {
        requestedTag = JSON.parse(String(init.body)).tag;
        current = overview({
          active: {
            id: "upd_1",
            tag: "v1.2.0",
            commit_sha: "2".repeat(40),
            status: "requested",
            requested_at: "2026-12-22T00:00:00.000Z",
          },
        });
      }
      return url === "/api/system/update" ? reply(current) : undefined;
    });
  });

  afterEach(resetApp);

  it("updates to the latest release after a confirmation, then shows the progress", async () => {
    window.history.replaceState(null, "", "/settings?tab=system");
    render(<App />);

    expect(await screen.findByText("v1.2.0 is available.")).toBeTruthy();
    expect(screen.getByText("v1.1.0 (111111111111)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Update now" }));
    fireEvent.click(await screen.findByRole("button", { name: "Update" }));

    expect(await screen.findByText("Updating to v1.2.0")).toBeTruthy();
    expect(screen.getByText("Waiting for the build to start")).toBeTruthy();
    expect(requestedTag).toBe("v1.2.0");
    expect(screen.queryByRole("button", { name: "Update now" })).toBeNull();
  });

  it("says when there is no release, and how to set up the deploy hook", async () => {
    current = overview({ latest: null, update_available: false, hook_configured: false });
    window.history.replaceState(null, "", "/settings?tab=system");
    render(<App />);

    expect(await screen.findByText("There is no official release yet.")).toBeTruthy();
    expect(screen.getByText(/DEPLOY_HOOK_URL/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Update now" })).toBeNull();
  });
});

describe("Loading", () => {
  let releaseTasks: () => void;

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    // The project's tasks (and the counts across projects) wait until the test lets them through.
    const held = new Promise<void>((resolve) => {
      releaseTasks = resolve;
    });
    stubApi(async (url) => {
      if (url.endsWith("/tasks")) await held;
      return undefined;
    });
  });

  afterEach(resetApp);

  it("shows the board's shape while its tasks load, never an empty board or a project on track", async () => {
    window.history.replaceState(null, "", "/projects/mvp/board");
    render(<App />);

    expect(await screen.findByRole("status", { name: "Loading" })).toBeTruthy();
    expect(screen.queryByText("No tasks")).toBeNull();
    expect(screen.queryByText("On track")).toBeNull();
    expect(screen.getByRole("option", { name: "All" })).toBeTruthy();

    releaseTasks();
    expect(await screen.findByText("Design React shell")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Loading" })).toBeNull();
  });
});

describe("Onboarding", () => {
  type State = {
    onboarded: boolean;
    checklistDismissed: boolean;
    welcomed: boolean;
    sampleProjectId: string | null;
    steps: { project: boolean; invite: boolean; updates: boolean | null };
  };
  let state: State;
  let role: string;
  let calls: string[];
  let failOnboarding: boolean;
  /** The changes ("METHOD url") the server refuses for now. */
  let failing: string[];

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    role = "owner";
    failOnboarding = false;
    failing = [];
    calls = [];
    state = {
      onboarded: false,
      checklistDismissed: false,
      welcomed: false,
      sampleProjectId: "prj_1",
      steps: { project: false, invite: false, updates: false },
    };
    stubApi((url, init) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") calls.push(`${method} ${url}`);
      if (failing.includes(`${method} ${url}`)) return reply({ error: "internal_error" }, 500);
      if (url === "/api/workspaces") return reply([{ id: "ws_demo", name: "ProjectFlare Demo", my_role: role }]);
      if (url.startsWith("/api/workspaces/ws_demo/onboarding")) {
        if (failOnboarding) return reply({ error: "internal_error" }, 500);
        if (url.endsWith("/complete")) state = { ...state, onboarded: true, welcomed: true };
        if (url.endsWith("/dismiss")) state = { ...state, checklistDismissed: true };
        if (url.endsWith("/welcome")) state = { ...state, welcomed: true };
        return reply(state);
      }
      if (url === "/api/workspaces/ws_demo/sample-project") {
        state = { ...state, sampleProjectId: null };
        return reply(state);
      }
      if (method === "POST" && url === "/api/workspaces/ws_demo/projects") {
        return reply({
          ...(responses["/api/workspaces/ws_demo/projects"] as object[])[0],
          id: "prj_new",
          slug: "new",
        });
      }
      if (method === "POST" && url === "/api/workspaces/ws_demo/invitations") {
        return reply({ status: "invited", emailSent: true, inviteUrl: null, invitation: null });
      }
      if (method === "PATCH") return reply({ id: "ws_demo", name: "Acme", email: "local@example.com" });
      return undefined;
    });
  });

  afterEach(resetApp);

  it("walks the first owner through naming, the sample, a first project and invitations", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Welcome to ProjectFlare" })).toBeTruthy();
    expect(screen.getByText("Step 1 of 4")).toBeTruthy();
    // The language comes first, and changes the walk-through at once; typed text stays.
    fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "Acme" } });
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "ja" } });
    expect(await screen.findByRole("heading", { name: "ProjectFlare へようこそ" })).toBeTruthy();
    expect((screen.getByLabelText("組織名") as HTMLInputElement).value).toBe("Acme");
    expect(localStorage.getItem("projectflare.locale")).toBe("ja");
    fireEvent.change(screen.getByLabelText("言語 / Language"), { target: { value: "en" } });
    expect(await screen.findByRole("heading", { name: "Welcome to ProjectFlare" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "" } });
    // The starting name is not offered as the organization's name.
    expect((screen.getByLabelText("Organization name") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "The sample project" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Remove it and start empty" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Create your first project" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "Website" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "How to allow them in Access" })).toBeTruthy();
    // An address typed and not sent stops the finish, instead of being lost.
    fireEvent.change(screen.getByLabelText("Email address to invite"), { target: { value: "sam@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    expect(await screen.findByText(/has not been invited yet/)).toBeTruthy();
    expect(calls).not.toContain("POST /api/workspaces/ws_demo/onboarding/complete");
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByText("Invited (1): sam@example.com")).toBeTruthy();
    expect(screen.queryByText(/has not been invited yet/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Get started" }));

    await waitFor(() => expect(calls).toContain("POST /api/workspaces/ws_demo/onboarding/complete"));
    expect(calls).toEqual([
      "PATCH /api/workspaces/ws_demo",
      "DELETE /api/workspaces/ws_demo/sample-project",
      "POST /api/workspaces/ws_demo/projects",
      "POST /api/workspaces/ws_demo/invitations",
      "POST /api/workspaces/ws_demo/onboarding/complete",
    ]);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Invite your team" })).toBeNull());
  });

  it("shows a failed step's message on the page only, not in the app's toast as well", async () => {
    // One notice is kept at a time, whichever test it came from.
    notify.clear();
    const notice = renderHook(() => useNotice());
    try {
      render(<App />);

      // The organization's name.
      failing = ["PATCH /api/workspaces/ws_demo"];
      expect(await screen.findByRole("heading", { name: "Welcome to ProjectFlare" })).toBeTruthy();
      fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "Acme" } });
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByText(/^Could not save: /)).toBeTruthy();
      expect(notice.result.current).toBeNull();
      failing = [];
      fireEvent.click(screen.getByRole("button", { name: "Next" }));

      // The sample project.
      failing = ["DELETE /api/workspaces/ws_demo/sample-project"];
      expect(await screen.findByRole("heading", { name: "The sample project" })).toBeTruthy();
      expect(screen.queryByText(/^Could not save: /)).toBeNull();
      fireEvent.click(screen.getByRole("radio", { name: "Remove it and start empty" }));
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByText(/^Could not save: /)).toBeTruthy();
      expect(notice.result.current).toBeNull();
      failing = [];
      fireEvent.click(screen.getByRole("button", { name: "Next" }));

      // The end of the walk-through.
      failing = ["POST /api/workspaces/ws_demo/onboarding/complete"];
      expect(await screen.findByRole("heading", { name: "Create your first project" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Get started" }));
      expect(await screen.findByText(/^Could not save: /)).toBeTruthy();
      expect(notice.result.current).toBeNull();
    } finally {
      act(() => notify.clear());
    }
  });

  it("keeps what is left on the overview for admins, until hidden", async () => {
    state = { ...state, onboarded: true, welcomed: true, steps: { project: true, invite: false, updates: false } };
    window.history.replaceState(null, "", "/projects/mvp");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Getting started" });
    expect(within(list).getByText("Invite your team")).toBeTruthy();
    expect(within(list).getByText("Remove the sample project")).toBeTruthy();
    expect(screen.getByText("1 of 4 done")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    await waitFor(() => expect(screen.queryByRole("list", { name: "Getting started" })).toBeNull());
    expect(calls).toEqual(["POST /api/workspaces/ws_demo/onboarding/dismiss"]);
  });

  it("welcomes a member who joined later, once", async () => {
    role = "member";
    state = { ...state, onboarded: true, welcomed: false };
    window.history.replaceState(null, "", "/projects/mvp");
    render(<App />);

    expect(await screen.findByRole("dialog", { name: "Welcome to ProjectFlare Demo" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Getting started" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toEqual(["POST /api/workspaces/ws_demo/onboarding/welcome"]);
  });

  it("still opens the app when the setup state cannot be loaded", async () => {
    failOnboarding = true;
    window.history.replaceState(null, "", "/projects/mvp");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" }, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Welcome to ProjectFlare" })).toBeNull();
  });
});

describe("Announcements", () => {
  type Item = Record<string, unknown> & { id: string; read: boolean };
  let items: Item[];
  let role: string;
  let calls: Array<{ call: string; body: unknown }>;

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    role = "owner";
    calls = [];
    items = [
      {
        id: "ann_1",
        kind: "announcement",
        title: "Maintenance on Friday",
        body: "From **9pm**.",
        authorName: "Owner",
        createdAt: "2026-12-20T09:00:00Z",
        read: false,
        url: null,
      },
      {
        id: "release:v0.0.2",
        kind: "release",
        title: "v0.0.2",
        body: "",
        authorName: null,
        createdAt: "2026-12-19T09:00:00Z",
        read: true,
        url: "https://github.com/myzkey/projectflare/releases/tag/v0.0.2",
      },
    ];
    const list = () => ({ items, unreadCount: items.filter((item) => !item.read).length });
    stubApi((url, init) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method !== "GET") calls.push({ call: `${method} ${url}`, body });
      if (url === "/api/workspaces") return reply([{ id: "ws_demo", name: "Demo Workspace", my_role: role }]);
      if (url === "/api/workspaces/ws_demo/inbox/unread-count") return reply({ count: 2 });
      if (url === "/api/workspaces/ws_demo/announcements/read") {
        const ids: string[] = body?.itemIds ?? items.map((item) => item.id);
        items = items.map((item) => (ids.includes(item.id) ? { ...item, read: true } : item));
        return reply(list());
      }
      if (url === "/api/workspaces/ws_demo/announcements" && method === "POST") {
        items = [{ ...items[0], id: "ann_2", title: body.title, body: body.body, read: true }, ...items];
        return reply(list(), 201);
      }
      if (url === "/api/workspaces/ws_demo/announcements") return reply(list());
      return undefined;
    });
  });

  afterEach(resetApp);

  it("splits the inbox into notifications and announcements, each with its unread count", async () => {
    window.history.replaceState(null, "", "/inbox");
    render(<App />);

    // The bell (and the tab bar on phones) counts both.
    expect((await screen.findAllByRole("button", { name: "Inbox (3 unread)" })).length).toBeGreaterThan(0);
    expect(await screen.findByRole("button", { name: /^Notifications.*2 unread/ })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /^Announcements.*1 unread/ }));
    await waitFor(() => expect(window.location.search).toBe("?tab=announcements"));

    const list = await screen.findByRole("list", { name: "Announcements" });
    expect(within(list).getByText("Maintenance on Friday")).toBeTruthy();
    expect(within(list).getByText("ProjectFlare was updated to v0.0.2")).toBeTruthy();
    expect(within(list).getByRole("link", { name: "Release notes" }).getAttribute("href")).toContain("v0.0.2");

    fireEvent.click(within(list).getByRole("button", { name: "Mark as read" }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        call: "POST /api/workspaces/ws_demo/announcements/read",
        body: { itemIds: ["ann_1"] },
      }),
    );
    expect((await screen.findAllByRole("button", { name: "Inbox (2 unread)" })).length).toBeGreaterThan(0);
  });

  it("lets admins write an announcement, and not members", async () => {
    role = "member";
    window.history.replaceState(null, "", "/inbox?tab=announcements");
    const { unmount } = render(<App />);
    expect(await screen.findByRole("list", { name: "Announcements" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Write an announcement" })).toBeNull();
    unmount();

    role = "owner";
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Write an announcement" }));
    const dialog = screen.getByRole("dialog", { name: "Write an announcement" });
    fireEvent.change(within(dialog).getByLabelText("Title"), { target: { value: "New office" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Post" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls[0]).toMatchObject({
      call: "POST /api/workspaces/ws_demo/announcements",
      body: { title: "New office" },
    });
    expect(await screen.findByText("New office")).toBeTruthy();
  });
});
