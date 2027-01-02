import { randomBytes } from "node:crypto";
import { demoWorkspaceId } from "./support/api";
import { expect, test } from "./support/fixtures";
import { savesFinished } from "./support/app";

type ProjectMember = { userId: string; email: string; role: string };
type WorkspaceMember = { userId: string; email: string; role: string };
type Invitation = { id: string; email: string };

/** A member of the demo organization (scripts/seed) who is in no project the tests make. */
const ito = { userId: "usr_6c67vl", email: "ito@example.com", name: "伊藤 さくら" };

test("adds a member to a project with a role, changes the role and removes them", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E Members") });
  const members = page.getByRole("list", { name: "Project members" });
  const row = members.getByRole("listitem", { name: ito.name });
  const roleSelect = row.getByRole("combobox", { name: `Project role: ${ito.name}` });
  const roleOf = async () =>
    (await api.get<ProjectMember[]>(`/api/projects/${project.id}/members`)).find(
      (member) => member.userId === ito.userId,
    )?.role;
  await app.gotoProjectPage(project, "settings?tab=members");
  await expect(members.getByRole("listitem", { name: "local" })).toBeVisible();

  await page.getByRole("button", { name: "Add members" }).click();
  const dialog = page.getByRole("dialog", { name: "Add members" });
  await dialog.getByLabel("Person to add").selectOption({ label: `${ito.name} (${ito.email})` });
  await dialog.getByLabel("Project role").selectOption({ label: "Viewer" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await app.expectToast(`${ito.name} was added.`);
  await expect(dialog).toBeHidden();
  await expect(roleSelect).toHaveValue("viewer");
  expect(await roleOf()).toBe("viewer");

  await roleSelect.selectOption({ label: "Editor" });
  await expect.poll(roleOf).toBe("editor");
  await savesFinished(page);
  await page.reload();
  await expect(roleSelect).toHaveValue("editor");

  page.once("dialog", (confirm) => {
    expect(confirm.message()).toBe(`Remove ${ito.name} from this project?`);
    void confirm.accept();
  });
  await row.getByRole("button", { name: `Remove: ${ito.name}` }).click();
  await app.expectToast(`${ito.name} was removed from the project.`);
  await expect(row).toHaveCount(0);
  expect(await roleOf()).toBeUndefined();
  await savesFinished(page);
  await page.reload();
  await expect(members.getByRole("listitem", { name: "local" })).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("lists the organization's members and opens a member's profile", async ({ page, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Profile") });
  await api.addMember(project.id, ito.email, "viewer");
  await api.createTask(project.id, { title: unique("E2E assigned"), assigneeUserId: ito.userId });

  await page.goto("/settings?tab=members");
  const members = page.getByRole("list", { name: "Organization members" });
  await expect(members.getByRole("listitem", { name: "local" })).toContainText("local@example.com");
  await expect(members.getByRole("listitem", { name: "local" })).toContainText("You");
  await expect(members.getByRole("listitem", { name: ito.name })).toContainText(ito.email);

  await members.getByRole("listitem", { name: ito.name }).getByRole("button", { name: ito.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/settings/members/${ito.userId}$`));
  const profile = page.getByRole("list", { name: "Profile" }).getByRole("listitem", { name: ito.name });
  await expect(profile).toContainText(ito.email);
  await expect(profile).toContainText("Member");
  // Their projects, with their role there and their open tasks.
  const projectRow = page.getByRole("list", { name: "Projects" }).getByRole("listitem", { name: project.name });
  await expect(projectRow).toContainText("Viewer");
  await expect(projectRow).toContainText("1 open task assigned");
  await projectRow.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("heading", { name: project.name })).toBeVisible();

  await savesFinished(page);
  await page.goBack();
  await page.getByRole("button", { name: "Back to organization members" }).click();
  await expect(page).toHaveURL(/\/settings\?tab=members$/);
  await expect(members.getByRole("listitem", { name: ito.name })).toBeVisible();
});

test("invites someone by email into a project, shows the link, and revokes the invitation", async ({
  page,
  app,
  api,
  request,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E Invite") });
  const email = `e2e-${randomBytes(4).toString("hex")}@example.com`;
  const pending = page.getByRole("list", { name: "Pending invitations" });

  try {
    // From the project's members: someone not in the organization is invited from its settings, into the project.
    await app.gotoProjectPage(project, "settings?tab=members");
    await page.getByRole("button", { name: "Add members" }).click();
    await page
      .getByRole("dialog", { name: "Add members" })
      .getByRole("button", { name: "Invite to the organization" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Invite to the organization" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Project to join (optional)")).toHaveValue(project.id);
    await dialog.getByLabel("Email address to invite").fill(email);
    await dialog.getByLabel("Project role").selectOption({ label: "Viewer" });
    await dialog.getByRole("button", { name: "Send invitation" }).click();

    // Locally no email can be sent: the link to share by hand is shown instead.
    await expect(dialog).toContainText(`No email was sent. Send this link to ${email}`);
    await expect(dialog.getByLabel("Invitation link")).toHaveValue(/\/invite\/[^/]+$/);
    await expect(dialog.getByLabel("Email address to invite")).toHaveValue("");
    await dialog.getByRole("button", { name: "Dismiss" }).click();

    await page.getByRole("button", { name: "Invitations", exact: true }).click();
    const invitation = pending.getByRole("listitem", { name: email });
    await expect(invitation).toContainText(`Project: ${project.name} (Viewer)`);
    await expect(invitation).toContainText("Invited by local");
    await expect(invitation).toContainText("Member");

    await invitation.getByRole("button", { name: `Revoke: ${email}` }).click();
    await app.expectToast("Invitation revoked.");
    await expect(invitation).toHaveCount(0);
    await savesFinished(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Pending invitations" })).toBeVisible();
    await expect(invitation).toHaveCount(0);
  } finally {
    // Leaves no invitation behind in the shared organization should a step above fail.
    const left = await api.get<Invitation[]>(`/api/workspaces/${demoWorkspaceId}/invitations`);
    for (const invitation of left.filter((item) => item.email === email))
      await request.delete(`/api/invitations/${invitation.id}`);
  }
});

test("someone invited into a project opens the link and lands in the project", async ({ page, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Invited") });
  const email = `e2e-${randomBytes(4).toString("hex")}@example.com`;
  const { inviteUrl } = await api.post<{ inviteUrl: string }>(`/api/workspaces/${demoWorkspaceId}/invitations`, {
    email,
    role: "member",
    projectId: project.id,
    projectRole: "viewer",
  });

  // The invitee, who is in no organization yet, signs in (the header Access would add) by opening the link.
  await page.setExtraHTTPHeaders({ "CF-Access-Authenticated-User-Email": email });
  await page.goto(new URL(inviteUrl).pathname);
  await expect(page.getByRole("heading", { name: "Join ProjectFlare Demo" })).toBeVisible();
  await expect(page.getByText("local invited you.")).toBeVisible();
  await expect(page.getByText(`You join as ${email} with the Member role.`)).toBeVisible();
  await expect(page.getByText(`You join the project “${project.name}” as Viewer.`)).toBeVisible();
  // A newcomer joins by signing in, so nothing is left to accept.
  await expect(page.getByText("You have joined.")).toBeVisible();
  await page.getByRole("button", { name: "Open", exact: true }).click();

  // The project, behind the welcome a new member sees once.
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}$`));
  const welcome = page.getByRole("dialog", { name: "Welcome to ProjectFlare Demo" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button").last().click();
  await expect(welcome).toBeHidden();
  await expect(page.getByRole("heading", { name: project.name })).toBeVisible();

  // They are in the project with the invited role, and the invitation is no longer pending.
  const members = await api.get<ProjectMember[]>(`/api/projects/${project.id}/members`);
  expect(members.find((member) => member.email === email)?.role).toBe("viewer");
  const pending = await api.get<Invitation[]>(`/api/workspaces/${demoWorkspaceId}/invitations`);
  expect(pending.filter((invitation) => invitation.email === email)).toEqual([]);
  // The link cannot be used by anyone else.
  await page.setExtraHTTPHeaders({});
  await page.goto(new URL(inviteUrl).pathname);
  await expect(page.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
});

test("keeps the organization's last owner", async ({ page, app, api }) => {
  const ownRole = async () =>
    (await api.get<WorkspaceMember[]>(`/api/workspaces/${demoWorkspaceId}/members`)).find(
      (member) => member.email === "local@example.com",
    )?.role;
  expect(await ownRole()).toBe("owner");
  await page.goto("/settings?tab=members");
  const roleSelect = page
    .getByRole("list", { name: "Organization members" })
    .getByRole("combobox", { name: "Role: local", exact: true });
  await expect(roleSelect).toHaveValue("owner");

  // You are its only owner: making yourself an admin is refused.
  await roleSelect.selectOption({ label: "Admin" });
  await app.expectToast("The organization needs at least one owner.");
  expect(await ownRole()).toBe("owner");
  await savesFinished(page);
  await page.reload();
  await expect(roleSelect).toHaveValue("owner");
});

// After the server refuses a role change, the select shows the saved role again, without a reload.
test("shows the saved role again after a role change is refused", async ({ page, app }) => {
  await page.goto("/settings?tab=members");
  const roleSelect = page
    .getByRole("list", { name: "Organization members" })
    .getByRole("combobox", { name: "Role: local", exact: true });
  await expect(roleSelect).toHaveValue("owner");
  await roleSelect.selectOption({ label: "Admin" });
  await app.expectToast("The organization needs at least one owner.");
  await expect(roleSelect).toHaveValue("owner");
});
