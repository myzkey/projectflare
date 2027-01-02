// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { preloadApp, resetApp, stubAppApi, people, responses, setOverrides } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

describe("React app: the organization's projects, members and roadmap", () => {
  beforeEach(() => stubAppApi());
  afterEach(() => {
    resetApp();
    notify.clear();
    vi.restoreAllMocks();
  });

  it("creates a project on its own page, with its URL and members", async () => {
    const created = {
      ...(responses["/api/workspaces/ws_demo/projects"] as object[])[0],
      id: "prj_2",
      name: "Launch Site",
      slug: "launch-site",
    };
    let list = responses["/api/workspaces/ws_demo/projects"] as object[];
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/projects": () => list,
      "POST /api/workspaces/ws_demo/projects": () => {
        list = [created, ...list];
        return created;
      },
    });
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

  it("adds and deletes the organization's stamps", async () => {
    const stamp = (id: string, name: string, by: string | null) => ({
      id,
      workspace_id: "ws_demo",
      name,
      reaction: `custom:${id}`,
      image_url: `/api/workspaces/ws_demo/custom-emojis/${id}/image`,
      content_type: "image/png",
      byte_size: 64,
      created_by_user_id: by,
      created_by_name: by ? "Dev" : null,
      created_at: "2026-06-12 09:00:00",
    });
    setOverrides({
      "/api/workspaces/ws_demo/custom-emojis": [stamp("emj_1", "ship-it", "usr_2")],
      "POST /api/workspaces/ws_demo/custom-emojis": stamp("emj_2", "party-parrot", "usr_1"),
      "DELETE /api/workspaces/ws_demo/custom-emojis/emj_1": stamp("emj_1", "ship-it", "usr_2"),
    });
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    window.history.replaceState(null, "", "/settings?tab=emoji");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Stamps" });
    const row = await within(list).findByRole("listitem", { name: ":ship-it:" });
    expect(within(row).getByText(/^Added by Dev on Jun 12/)).toBeTruthy();
    // With no name typed, the file's name is used.
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "Party Parrot.png", { type: "image/png" });
    fireEvent.change(
      screen.getByLabelText("Upload image (PNG, GIF, WebP or JPEG, up to 256 KB)", { selector: "input" }),
      {
        target: { files: [file] },
      },
    );
    await within(list).findByRole("listitem", { name: ":party-parrot:" });
    const post = vi
      .mocked(fetch)
      .mock.calls.find(([url, init]) => url === "/api/workspaces/ws_demo/custom-emojis" && init?.method === "POST");
    const sent = post?.[1]?.body as FormData;
    expect(sent.get("name")).toBe("party-parrot");
    expect((sent.get("file") as File).name).toBe("Party Parrot.png");

    // The owner may delete any; the list is by name.
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual([":party-parrot:", ":ship-it:"]);
    fireEvent.click(within(row).getByRole("button", { name: "Delete: :ship-it:" }));
    await waitFor(() => expect(within(list).queryByRole("listitem", { name: ":ship-it:" })).toBeNull());
  });

  it("manages organization members and invitations", async () => {
    let members = people["/api/workspaces/ws_demo/members"];
    let invitations = people["/api/workspaces/ws_demo/invitations"];
    const done = () => new Response(null, { status: 204 });
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/members": () => members,
      "/api/workspaces/ws_demo/invitations": () => invitations,
      "DELETE /api/workspaces/ws_demo/members/usr_2": () => {
        members = members.filter((member) => member.user_id !== "usr_2");
        return done();
      },
      "POST /api/invitations/inv_1/resend": { status: "invited", invitation: null, invite_url: null, email_sent: true },
      "DELETE /api/invitations/inv_1": () => {
        invitations = [];
        return done();
      },
    });
    const confirmed = vi.spyOn(window, "confirm").mockReturnValue(true);
    const sent = (method: string, path: string) =>
      vi.mocked(fetch).mock.calls.filter(([url, init]) => url === path && init?.method === method);
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    // A member's role is changed in their row.
    const list = await screen.findByRole("list", { name: "Organization members" });
    expect(await within(list).findByRole("listitem", { name: "Dev" })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Role: Dev" }), { target: { value: "admin" } });
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/api/workspaces/ws_demo/members/usr_2",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ role: "admin" }) }),
      ),
    );

    // An invitation is sent again, then revoked: it leaves the list.
    fireEvent.click(screen.getByRole("button", { name: "Invitations" }));
    const invitation = await screen.findByRole("listitem", { name: "new@example.com" });
    fireEvent.click(within(invitation).getByRole("button", { name: "Resend" }));
    expect(await screen.findByText("Invitation sent again.")).toBeTruthy();
    expect(sent("POST", "/api/invitations/inv_1/resend")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Revoke: new@example.com" }));
    expect(await screen.findByText("Invitation revoked.")).toBeTruthy();
    expect(sent("DELETE", "/api/invitations/inv_1")).toHaveLength(1);
    expect(await screen.findByText("No pending invitations.")).toBeTruthy();
    expect(screen.queryByRole("listitem", { name: "new@example.com" })).toBeNull();

    // A member is removed after a question that names them: they leave the list.
    fireEvent.click(screen.getByRole("button", { name: "Members" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove: Dev" }));
    expect(confirmed).toHaveBeenCalledWith("Remove Dev from the organization? They also leave every project.");
    expect(await screen.findByText("Dev was removed from the organization.")).toBeTruthy();
    expect(sent("DELETE", "/api/workspaces/ws_demo/members/usr_2")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("listitem", { name: "Dev" })).toBeNull());
    expect(screen.getByRole("listitem", { name: "Local User" })).toBeTruthy();
  });

  it("removes nobody when the question is answered no", async () => {
    setOverrides(people);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Remove: Dev" }));
    await settle();
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "DELETE")).toEqual([]);
    expect(screen.getByRole("listitem", { name: "Dev" })).toBeTruthy();
  });

  it("shows every project on the roadmap, opening one to its tasks", async () => {
    const tasks = (responses["/api/projects/prj_1/tasks"] as Record<string, unknown>[]).map((task, index) => ({
      ...task,
      starts_on: `2026-06-0${index + 1}`,
      due_on: `2026-06-1${index + 1}`,
    }));
    setOverrides({ "/api/workspaces/ws_demo/tasks": () => ({ tasks, truncated: false }) });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "App navigation" })).getByRole("button", { name: "Roadmap" }),
    );
    expect(window.location.pathname).toBe("/roadmap");
    const chart = await screen.findByRole("figure", { name: "Roadmap" });
    const projectRow = await within(chart).findByRole("button", { name: "Cloudflare Native MVP" });
    expect(projectRow.getAttribute("aria-expanded")).toBe("false");
    const first = tasks[0] as unknown as { title: string };
    expect(within(chart).queryByRole("button", { name: first.title })).toBeNull();

    fireEvent.click(projectRow);
    expect(await within(chart).findByRole("button", { name: first.title })).toBeTruthy();
    expect(projectRow.getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("open")).toBe("prj_1"));
  });

  it("lists my tasks across projects by due date, from the top of the sidebar", async () => {
    const [first] = responses["/api/projects/prj_1/tasks"] as Record<string, unknown>[];
    // Today is Wednesday, June 24 (the harness's day).
    const due = (id: string, title: string, dueOn: string | null) => ({
      ...first,
      id,
      title,
      due_on: dueOn,
      parent_task_id: null,
      status_is_done: 0,
      status_color: "#2563eb",
    });
    const mine = [
      due("tsk_later", "Plan the launch", "2026-07-10"),
      due("tsk_none", "Someday", null),
      due("tsk_week", "Send the notes", "2026-06-26"),
      due("tsk_today", "Review the draft", "2026-06-24"),
      due("tsk_late", "Fix the build", "2026-06-18"),
    ];
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/tasks": () => ({ tasks: mine, truncated: false }),
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    // Above the projects: it is not about one project.
    const workspaceNav = screen.getByRole("navigation", { name: "App navigation" });
    expect(
      workspaceNav.compareDocumentPosition(screen.getByRole("navigation", { name: "Projects" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(within(workspaceNav).getByRole("button", { name: /^My tasks/ }));
    expect(window.location.pathname).toBe("/my-tasks");
    expect(await screen.findByRole("heading", { name: "My tasks", level: 1 })).toBeTruthy();
    // Not inside a project: the switcher shows none, and the project's pages are not offered.
    expect(screen.queryByRole("navigation", { name: "Project navigation" })).toBeNull();

    // Each task under its due date's group, the groups from the most pressing on.
    const groups = ["Overdue", "Today", "This week", "Later", "No due date"];
    await screen.findByRole("table", { name: "Overdue" });
    const tables = screen.getAllByRole("table");
    expect(tables.map((table) => table.getAttribute("aria-label"))).toEqual(groups);
    const titles = ["Fix the build", "Review the draft", "Send the notes", "Plan the launch", "Someday"];
    tables.forEach((table, index) => {
      const rows = within(table).getAllByRole("row").slice(1);
      expect(rows).toHaveLength(1);
      expect(
        within(rows[0] as HTMLElement).getByRole("button", { name: new RegExp(`^${titles[index]}`) }),
      ).toBeTruthy();
    });
    // Each names its project, and (my own tasks) not its assignee.
    expect(within(tables[0] as HTMLElement).getByRole("columnheader", { name: "Project" })).toBeTruthy();
    expect(within(tables[0] as HTMLElement).getAllByText("Cloudflare Native MVP").length).toBeGreaterThan(0);
    expect(screen.queryByRole("columnheader", { name: "Assignee" })).toBeNull();

    // Anyone's tasks: the request asks for them, and the assignee column appears.
    fireEvent.change(screen.getByRole("combobox", { name: "Assignee" }), { target: { value: "any" } });
    await waitFor(() =>
      expect(
        vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/api/workspaces/ws_demo/tasks?assignee=any")),
      ).toBe(true),
    );
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("assignee")).toBe("any"));
    expect((await screen.findAllByRole("columnheader", { name: "Assignee" })).length).toBe(groups.length);
    expect(within(screen.getByRole("table", { name: "Overdue" })).getByText("Local User")).toBeTruthy();
  });

  it("opens a member's page from the organization's members, with the projects they are in", async () => {
    setOverrides({
      ...people,
      "/api/workspaces/ws_demo/members/usr_2": {
        member: { user_id: "usr_2", email: "dev@example.com", name: "Dev", role: "member", created_at: "2026-06-02" },
        projects: [
          {
            project_id: "prj_1",
            name: "Cloudflare Native MVP",
            slug: "mvp",
            role: "editor",
            via_workspace: false,
            open_task_count: 3,
          },
        ],
      },
    });
    window.history.replaceState(null, "", "/settings?tab=members");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Dev" }));
    expect(window.location.pathname).toBe("/settings/members/usr_2");
    const projects = await screen.findByRole("list", { name: "Projects" });
    const row = within(projects).getByRole("listitem", { name: "Cloudflare Native MVP" });
    expect(within(row).getByText("Editor")).toBeTruthy();
    expect(within(row).getByText("3 open tasks assigned")).toBeTruthy();
    // The organization stays the current place in the sidebar.
    expect(
      within(screen.getByRole("navigation", { name: "Organization" }))
        .getByRole("button", { name: /Organization/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    // Their open tasks in that project: the task list, filtered.
    fireEvent.click(within(row).getByRole("button", { name: "Show their tasks" }));
    expect(window.location.pathname).toBe("/projects/mvp/tasks");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("Dev");
  });

  it("lists project members with their roles", async () => {
    setOverrides(people);
    window.history.replaceState(null, "", "/projects/prj_1/members");
    render(<App />);

    const list = await screen.findByRole("list", { name: "Project members" });
    expect(await within(list).findByRole("listitem", { name: "Dev" })).toBeTruthy();
    // The organization owner is an admin through the organization, so their project role is not editable.
    expect(within(list).getByText("Organization Owner")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Project role: Dev" })).toHaveProperty("value", "viewer");
    // A clear, labelled action removes someone from the project.
    expect(screen.getByRole("button", { name: "Remove: Dev" }).getAttribute("title")).toContain("Remove Dev");
    // New people come into the organization from its settings, not from a project.
    expect(screen.queryByRole("button", { name: "Invite member" })).toBeNull();
    // People are added from the button at the top of the list, in a dialog; what each role can do is told under it.
    expect(screen.getByRole("region", { name: "What each role can do" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Roles" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Add members" })).toBeNull();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Project members" })).getByRole("button", { name: "Add members" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Add members" });
    // Everyone in this organization is in the project already: nobody to choose, and a way to invite.
    expect(within(dialog).getByText("Everyone in the organization is already in this project.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("dialog", { name: "Add members" })).toBeNull();
    // An old link to the roles tab opens the members, where the roles are told.
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=roles");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByRole("region", { name: "Project members" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "What each role can do" })).toBeTruthy();
    // An old link to the add tab opens the members with the dialog.
    fireEvent.click(screen.getByRole("button", { name: "Members" }));
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=add");
    window.dispatchEvent(new PopStateEvent("popstate"));
    const opened = await screen.findByRole("dialog", { name: "Add members" });
    // An organization admin is sent to the organization's invite form, with this project chosen.
    fireEvent.click(within(opened).getByRole("button", { name: "Invite to the organization" }));
    expect(window.location.pathname).toBe("/settings");
    const form = await screen.findByRole("form", { name: "Invite to the organization" });
    expect(within(form).getByRole("combobox", { name: "Project to join (optional)" })).toHaveProperty("value", "prj_1");
    expect(within(form).getByRole("combobox", { name: "Project role" })).toHaveProperty("value", "editor");
  });

  it("lets a project admin mark which statuses are review in the status settings", async () => {
    const statuses = responses["/api/projects/prj_1/statuses"] as { id: string }[];
    setOverrides({
      "/api/projects/prj_1/statuses": statuses.map((status) => ({
        ...status,
        is_review: status.id === "done" ? 1 : 0,
      })),
    });
    window.history.replaceState(null, "", "/projects/mvp/settings?tab=statuses");
    render(<App />);

    const boxes = await screen.findAllByRole("checkbox", { name: "Review" });
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual(
      statuses.map((status) => status.id === "done"),
    );
    fireEvent.click(boxes[0] as HTMLElement);
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "/api/projects/prj_1/statuses/todo",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ isReview: 1 }) }),
      ),
    );
  });
});
