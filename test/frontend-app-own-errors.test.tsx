// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { people, preloadApp, reply, resetApp, setOverrides, stubAppApi } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

const template = { id: "tpl_check", project_id: "prj_1", name: "Backup check", title: "", tags: [], position: 1 };
const rule = {
  id: "rule_1",
  project_id: "prj_1",
  name: "Unassign when done",
  enabled: true,
  trigger: { type: "task.status_changed", to: "done" },
  conditions: [],
  actions: [{ type: "assign", user_id: null }],
  cascade: false,
};
const release = (tag: string, sha: string) => ({
  tag,
  commit_sha: sha.repeat(40),
  name: tag,
  notes: "",
  url: `https://github.com/myzkey/projectflare/releases/tag/${tag}`,
  published_at: "2026-12-20T00:00:00.000Z",
});
const systemUpdate = {
  running: { version: "v1.1.0", build: "111111111111", tag: "v1.1.0", commit_sha: "1".repeat(40) },
  latest: release("v1.2.0", "2"),
  checked_at: "2026-12-21T00:00:00.000Z",
  check_error: null,
  check_enabled: true,
  release_checked_at: "2026-12-21T00:00:00.000Z",
  check_stale: false,
  metadata_status: "missing",
  metadata: null,
  assessment: { version: "1.1.0", support: "unknown", security_fixes: null, direct_upgrade: "unknown" },
  update_available: true,
  hook_configured: true,
  active: null,
  updates: [],
  deployments: [],
};

/**
 * A request that says what went wrong itself (its mutation has meta.handlesError), refused by the server: where the
 * page is, what the person does to send it, and the words the failure is told in (`toast`: in the app's toast;
 * otherwise next to what was sent).
 */
type Refusal = {
  name: string;
  path: string;
  api?: Record<string, unknown>;
  request: string;
  error: { code: string; status: number } & Record<string, unknown>;
  send(): Promise<void>;
  says: string;
  toast: boolean;
};

const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const refusals: Refusal[] = [
  {
    name: "a status's settings, for a name another status has",
    path: "/projects/mvp/settings?tab=statuses",
    request: "PATCH /api/projects/prj_1/statuses/todo",
    error: { code: "task_status_name_taken", status: 409 },
    async send() {
      const [name] = await screen.findAllByRole("textbox", { name: "Status name" });
      change(name as HTMLElement, "Done");
      fireEvent.blur(name as HTMLElement);
    },
    says: "Another status has this name. Choose another one.",
    toast: true,
  },
  {
    name: "a status's settings, for any other reason",
    path: "/projects/mvp/settings?tab=statuses",
    request: "PATCH /api/projects/prj_1/statuses/todo",
    error: { code: "forbidden", status: 403 },
    async send() {
      const [review] = await screen.findAllByRole("checkbox", { name: "Review" });
      fireEvent.click(review as HTMLElement);
    },
    says: "The status could not be saved. Please try again.",
    toast: true,
  },
  {
    name: "a new status",
    path: "/projects/mvp/settings?tab=statuses",
    request: "POST /api/projects/prj_1/statuses",
    error: { code: "task_status_name_taken", status: 409 },
    async send() {
      change(await screen.findByRole("textbox", { name: "New status" }), "Todo");
      fireEvent.click(screen.getByRole("button", { name: "Add status" }));
    },
    says: "Another status has this name. Choose another one.",
    toast: true,
  },
  {
    name: "a saved view",
    path: "/projects/mvp/tasks?filter=open",
    api: { "/api/projects/prj_1/views": [] },
    request: "POST /api/projects/prj_1/views",
    error: { code: "view_name_too_long", status: 400 },
    async send() {
      const [menu] = await screen.findAllByRole("combobox", { name: "View" });
      change(menu as HTMLElement, "__save");
      const dialog = await screen.findByRole("dialog", { name: "Save view" });
      change(within(dialog).getByRole("textbox", { name: "Name" }), "Open tasks");
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    },
    says: "Keep the name to 60 characters",
    toast: true,
  },
  {
    name: "a recurring task",
    path: "/projects/mvp/settings?tab=recurrences",
    api: { "/api/projects/prj_1/task-templates": [template], "/api/projects/prj_1/recurrences": [] },
    request: "POST /api/projects/prj_1/recurrences",
    error: { code: "recurrence_limit_reached", status: 409 },
    async send() {
      const add = await screen.findByRole("button", { name: "Add recurring task" });
      // Offered once the project's templates are in.
      await waitFor(() => expect(add).toHaveProperty("disabled", false));
      fireEvent.click(add);
      const dialog = await screen.findByRole("dialog", { name: "New recurring task" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    },
    says: "This project has reached its limit of 100 recurring tasks. Delete one first.",
    toast: true,
  },
  {
    name: "a task template",
    path: "/projects/mvp/board?task=tsk_1",
    api: { "/api/projects/prj_1/task-templates": [] },
    request: "POST /api/projects/prj_1/task-templates",
    error: { code: "template_name_too_long", status: 400 },
    async send() {
      const panel = await screen.findByRole("dialog", { name: "Design React shell" });
      fireEvent.click(within(panel).getByRole("button", { name: "More actions" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "Save as template" }));
      const dialog = await screen.findByRole("dialog", { name: "Save as template" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    },
    says: "Keep the template name to 60 characters.",
    toast: true,
  },
  {
    name: "an automation switched off",
    path: "/projects/mvp/settings?tab=integrations&section=automations",
    api: { "/api/projects/prj_1/automations": [rule], "/api/projects/prj_1/automation-runs": [] },
    request: "PATCH /api/projects/prj_1/automations/rule_1",
    error: { code: "automation_rule_not_found", status: 404 },
    async send() {
      const row = await screen.findByRole("listitem", { name: "Unassign when done" });
      fireEvent.click(within(row).getByRole("switch", { name: "Enabled" }));
    },
    says: "This rule no longer exists. Someone may have deleted it.",
    toast: true,
  },
  {
    name: "an automation over the project's limit",
    path: "/projects/mvp/settings?tab=integrations&section=automations",
    api: { "/api/projects/prj_1/automations": [rule], "/api/projects/prj_1/automation-runs": [] },
    request: "PATCH /api/projects/prj_1/automations/rule_1",
    error: { code: "automation_limit_reached", status: 409, limit: "enabledRules", max: 50 },
    async send() {
      const row = await screen.findByRole("listitem", { name: "Unassign when done" });
      fireEvent.click(within(row).getByRole("switch", { name: "Enabled" }));
    },
    says: "This project has reached its limit of 50 enabled rules. Disable or delete a rule first.",
    toast: true,
  },
  {
    name: "an invitation",
    path: "/settings?tab=members",
    api: people,
    request: "POST /api/workspaces/ws_demo/invitations",
    error: { code: "already_member", status: 409 },
    async send() {
      fireEvent.click(await screen.findByRole("button", { name: "Invite member" }));
      const form = await screen.findByRole("form", { name: "Invite to the organization" });
      change(within(form).getByLabelText("Email address to invite"), "dev@example.com");
      fireEvent.click(within(form).getByRole("button", { name: "Send invitation" }));
    },
    says: "This person is already in the organization.",
    toast: false,
  },
  {
    name: "a new project whose URL is taken",
    path: "/projects/new",
    api: people,
    request: "POST /api/workspaces/ws_demo/projects",
    error: { code: "slug_taken", status: 409 },
    async send() {
      const form = await screen.findByRole("form", { name: "New project" });
      change(within(form).getByRole("textbox", { name: "Project name" }), "Launch Site");
      fireEvent.click(within(form).getByRole("button", { name: "Create project" }));
    },
    says: "Another project already uses this URL.",
    toast: false,
  },
  {
    name: "a new project whose URL is not one",
    path: "/projects/new",
    api: people,
    request: "POST /api/workspaces/ws_demo/projects",
    error: { code: "invalid_slug", status: 400 },
    async send() {
      const form = await screen.findByRole("form", { name: "New project" });
      change(within(form).getByRole("textbox", { name: "Project name" }), "Launch Site");
      fireEvent.click(within(form).getByRole("button", { name: "Create project" }));
    },
    says: "Lowercase letters, digits and hyphens, up to 50 characters, not starting or ending with a hyphen.",
    toast: true,
  },
  {
    name: "an announcement",
    path: "/inbox?tab=announcements",
    api: { "/api/workspaces/ws_demo/announcements": { items: [], unreadCount: 0 } },
    request: "POST /api/workspaces/ws_demo/announcements",
    error: { code: "forbidden", status: 403 },
    async send() {
      fireEvent.click(await screen.findByRole("button", { name: "Write an announcement" }));
      const dialog = screen.getByRole("dialog", { name: "Write an announcement" });
      change(within(dialog).getByLabelText("Title"), "New office");
      fireEvent.click(within(dialog).getByRole("button", { name: "Post" }));
    },
    says: "Could not save: You don't have permission to do this.",
    toast: false,
  },
  {
    name: "a system update",
    path: "/settings?tab=system",
    api: { "/api/system/update": systemUpdate },
    request: "POST /api/system/update",
    error: { code: "update_in_progress", status: 409 },
    async send() {
      fireEvent.click(await screen.findByRole("button", { name: "Update now" }));
      fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    },
    says: "Another update is in progress.",
    toast: true,
  },
  {
    name: "a check for system updates",
    path: "/settings?tab=system",
    api: { "/api/system/update": systemUpdate },
    request: "POST /api/system/update/check",
    error: { code: "release_check_failed", status: 502 },
    async send() {
      fireEvent.click(await screen.findByRole("button", { name: "Check for updates" }));
    },
    says: "Could not get the releases from GitHub.",
    toast: true,
  },
];

describe("React app: a refused request that says what went wrong itself", () => {
  let reported: MockInstance<typeof notify.error>;

  beforeEach(() => {
    stubAppApi();
    reported = vi.spyOn(notify, "error");
  });
  afterEach(() => {
    resetApp();
    notify.clear();
    vi.restoreAllMocks();
  });

  it.each(refusals)(
    "$name: is told once, in its own words",
    async ({ path, api, request, error, send, says, toast }) => {
      const { status, code, ...details } = error;
      let sent = 0;
      setOverrides({
        ...api,
        [request]: () => {
          sent++;
          return reply({ error: code, ...details }, status);
        },
      });
      window.history.replaceState(null, "", path);
      render(<App />);

      await send();
      await waitFor(() => expect(sent).toBe(1));
      expect(await screen.findByText(says)).toBeTruthy();
      await settle(50);
      // Once on the page: in the toast, or next to what was sent.
      expect(screen.getAllByText(says)).toHaveLength(1);
      // What the toast was given for this failure: its own words once, or nothing when the page says it.
      const told = reported.mock.calls
        .map(([failure]) => failure)
        .filter((failure) => failure === says || (failure as { code?: string } | undefined)?.code === code);
      expect(told).toEqual(toast ? [says] : []);
    },
  );
});
