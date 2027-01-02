// @vitest-environment jsdom

import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { people, preloadApp, resetApp, responses, setOverrides, stubAppApi } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

const member = (id: string, name: string, role: string) => ({
  user_id: id,
  email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
  name,
  role,
  created_at: "2026-06-01",
});
/** The organization's people: the signed-in one (Local User, usr_1) has `role`. */
const organization = (role: string) => ({
  ...people,
  "/api/workspaces": [{ id: "ws_demo", name: "Demo Workspace", my_role: role }],
  "/api/workspaces/ws_demo/members": [
    member("usr_1", "Local User", role),
    member("usr_3", "Olivia", "owner"),
    member("usr_4", "Adam", "admin"),
    member("usr_2", "Dev", "member"),
  ],
});
/** The signed-in person's role in the project. */
const projectRole = (role: string) =>
  (responses["/api/workspaces/ws_demo/projects"] as object[]).map((project) => ({ ...project, my_role: role }));

const reads = (path: string) => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).split("?")[0] === path);
describe("React app: the organization's settings, by role", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("shows a member the name without a way to change it, and no invitations or system tab", async () => {
    setOverrides(organization("member"));
    window.history.replaceState(null, "", "/settings");
    render(<App />);

    const name = (await screen.findByRole("textbox", { name: "Organization name" })) as HTMLInputElement;
    expect(name.value).toBe("Demo Workspace");
    expect(name.readOnly).toBe(true);
    const form = screen.getByRole("form", { name: "Organization" });
    expect(within(form).queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByText("Only owners and admins can change the organization's settings.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Members" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stamps" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Invitations" })).toBeNull();
    expect(screen.queryByRole("button", { name: "System" })).toBeNull();
  });

  it("lets an admin change the name, and offers the invitations and system tabs", async () => {
    setOverrides(organization("admin"));
    window.history.replaceState(null, "", "/settings");
    render(<App />);

    const name = (await screen.findByRole("textbox", { name: "Organization name" })) as HTMLInputElement;
    expect(name.readOnly).toBe(false);
    expect(
      within(screen.getByRole("form", { name: "Organization" })).getByRole("button", { name: "Save" }),
    ).toBeTruthy();
    expect(screen.queryByText("Only owners and admins can change the organization's settings.")).toBeNull();
    expect(screen.getByRole("button", { name: "Invitations" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "System" })).toBeTruthy();
  });

  it.each([
    ["system", "/api/system/update"],
    ["invitations", "/api/workspaces/ws_demo/invitations"],
  ])("shows a member nothing of the %s tab opened by its link, and reads nothing for it", async (tab, path) => {
    setOverrides({
      ...organization("member"),
      "/api/system/update": {
        running: { version: "v1.1.0", build: "111111111111", tag: "v1.1.0", commit_sha: "1".repeat(40) },
        latest: null,
        checked_at: null,
        check_error: null,
        check_enabled: true,
        release_checked_at: null,
        check_stale: false,
        metadata_status: null,
        metadata: null,
        assessment: { version: "1.1.0", support: "unknown", security_fixes: null, direct_upgrade: "unknown" },
        update_available: false,
        hook_configured: true,
        active: null,
        updates: [],
        deployments: [],
      },
    });
    window.history.replaceState(null, "", `/settings?tab=${tab}`);
    render(<App />);

    expect(await screen.findByText("Only owners and admins can change the organization's settings.")).toBeTruthy();
    await settle(50);
    expect(screen.queryByRole("button", { name: "Check for updates" })).toBeNull();
    expect(screen.queryByText("new@example.com")).toBeNull();
    expect(screen.queryByText("No pending invitations.")).toBeNull();
    expect(reads(path)).toHaveLength(0);
  });

  it("reads the tab an admin opens by its link", async () => {
    setOverrides(organization("admin"));
    window.history.replaceState(null, "", "/settings?tab=invitations");
    render(<App />);

    expect(await screen.findByRole("listitem", { name: "new@example.com" })).toBeTruthy();
    expect(reads("/api/workspaces/ws_demo/invitations").length).toBeGreaterThan(0);
  });

  it("shows a member everyone's role, with nothing to change, remove or invite", async () => {
    setOverrides(organization("member"));
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Organization members" });
    const olivia = await within(list).findByRole("listitem", { name: "Olivia" });
    expect(within(olivia).getByText("Owner")).toBeTruthy();
    expect(within(within(list).getByRole("listitem", { name: "Adam" })).getByText("Admin")).toBeTruthy();
    expect(within(within(list).getByRole("listitem", { name: "Dev" })).getByText("Member")).toBeTruthy();
    expect(within(list).queryByRole("combobox")).toBeNull();
    expect(within(list).queryByRole("button", { name: /^Remove: / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Invite member" })).toBeNull();
  });

  it("lets an admin change and remove admins and members, not an owner, and make nobody an owner", async () => {
    setOverrides(organization("admin"));
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Organization members" });
    const olivia = await within(list).findByRole("listitem", { name: "Olivia" });
    // The owner: a role to read, and no way to remove them.
    expect(within(olivia).getByText("Owner")).toBeTruthy();
    expect(within(olivia).queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove: Olivia" })).toBeNull();

    for (const [name, role] of [
      ["Adam", "admin"],
      ["Dev", "member"],
    ] as const) {
      const select = screen.getByRole("combobox", { name: `Role: ${name}` }) as unknown as HTMLSelectElement;
      expect(select.value).toBe(role);
      expect([...select.options].map((option) => option.value)).toEqual(["admin", "member"]);
      expect(screen.getByRole("button", { name: `Remove: ${name}` })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "Invite member" })).toBeTruthy();
  });

  it("lets an owner change an owner, and make someone an owner", async () => {
    setOverrides(organization("owner"));
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    const select = (await screen.findByRole("combobox", { name: "Role: Olivia" })) as unknown as HTMLSelectElement;
    expect(select.value).toBe("owner");
    expect([...select.options].map((option) => option.value)).toEqual(["owner", "admin", "member"]);
    expect(screen.getByRole("button", { name: "Remove: Olivia" })).toBeTruthy();
    const dev = screen.getByRole("combobox", { name: "Role: Dev" }) as unknown as HTMLSelectElement;
    expect([...dev.options].map((option) => option.value)).toEqual(["owner", "admin", "member"]);
  });
});

describe("React app: a project's settings opened by a link to a tab the person may not see", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  const current = () =>
    screen.getAllByRole("button").filter((button) => button.getAttribute("aria-current") === "true");

  it.each(["general", "statuses", "integrations", "export", "import"])(
    "shows a viewer the members instead of the %s tab",
    async (tab) => {
      setOverrides({
        ...organization("member"),
        "/api/workspaces/ws_demo/projects": projectRole("viewer"),
      });
      window.history.replaceState(null, "", `/projects/mvp/settings?tab=${tab}`);
      render(<App />);

      expect(await screen.findByRole("list", { name: "Project members" })).toBeTruthy();
      await waitFor(() => expect(current().map((button) => button.textContent)).toContain("Members"));
      expect(screen.queryByRole("button", { name: tab[0]?.toUpperCase() + tab.slice(1) })).toBeNull();
      expect(screen.queryByRole("form", { name: "Project settings" })).toBeNull();
      expect(screen.queryAllByRole("textbox", { name: "Status name" })).toHaveLength(0);
      expect(screen.queryByLabelText("Choose a CSV file")).toBeNull();
    },
  );

  it("shows an editor the import tab, and the members instead of the general tab", async () => {
    setOverrides({ ...organization("member"), "/api/workspaces/ws_demo/projects": projectRole("editor") });
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=import");
    const { unmount } = render(<App />);
    expect((await screen.findAllByLabelText("Choose a CSV file")).length).toBeGreaterThan(0);
    unmount();

    window.history.replaceState(null, "", "/projects/mvp/settings?tab=general");
    render(<App />);
    expect(await screen.findByRole("list", { name: "Project members" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Project settings" })).toBeNull();
  });

  it("shows an admin the tab the link names, and the general tab for a link that names none", async () => {
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=statuses");
    const { unmount } = render(<App />);
    expect((await screen.findAllByRole("textbox", { name: "Status name" })).length).toBeGreaterThan(0);
    unmount();

    window.history.replaceState(null, "", "/projects/mvp/settings");
    render(<App />);
    expect(await screen.findByRole("form", { name: "Project settings" })).toBeTruthy();
  });
});
