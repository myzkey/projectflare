import type { APIRequestContext, Page } from "@playwright/test";
import { demoWorkspaceId } from "./support/api";
import { expect, test } from "./support/people";

/**
 * Each role sees and sends only what it may (#310), end to end, for the roles other than a project's viewer
 * (viewer.spec.ts): a project's editor and admin, an organization member who is in no project, and an organization
 * admin. What one sends beyond its role is refused and changes nothing, another project's data named by its id
 * included, and the page offers no control the server would refuse.
 */

/** The status each request gets, by "METHOD path" (the paths as written, so a failure names them). */
async function statusesOf(request: APIRequestContext, attempts: [string, string, unknown?][]) {
  const statuses: Record<string, number> = {};
  for (const [method, path, data] of attempts) {
    statuses[`${method} ${path}`] = (await request.fetch(path, { method, data })).status();
  }
  return statuses;
}

const allAre = (attempts: [string, string, unknown?][], status: number | ((value: number) => boolean)) =>
  Object.fromEntries(attempts.map(([method, path]) => [`${method} ${path}`, status]));

/** A tab of the project's settings, as its navigation lists it. */
const settingsTab = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("an admin of one project changes nothing of another by naming its ids", async ({ api, people, unique }) => {
  const intruder = await people.create();
  const own = await api.createProject({ name: unique("E2E own project") });
  const other = await api.createProject({ name: unique("E2E someone else's") });
  await api.addMember(own.id, intruder.email, "admin");
  const P = `/api/projects/${other.id}`;
  const milestone = await api.post<{ id: string }>(`${P}/milestones`, { name: "Kept milestone" });
  const category = await api.post<{ id: string }>(`${P}/categories`, { name: "Kept category" });
  const view = await api.post<{ id: string }>(`${P}/views`, {
    name: "Kept view",
    layout: "list",
    state: { version: 1, params: { filter: "open" } },
  });
  const template = await api.post<{ id: string }>(`${P}/task-templates`, { name: "Kept template", title: "x" });
  const recurrence = await api.post<{ id: string }>(`${P}/recurrences`, {
    templateId: template.id,
    rule: { version: 1, freq: "weekly", weekdays: [1] },
    timezone: "UTC",
    startsOn: "2027-01-04",
  });
  const rule = await api.post<{ id: string }>(`${P}/automations`, {
    name: "Kept rule",
    trigger: { type: "task.overdue" },
    actions: [{ type: "set_priority", priority: "urgent" }],
  });
  const endpoint = await api.post<{ id: string }>(`${P}/webhook-endpoints`, { name: "Kept endpoint" });
  const task = await api.createTask(other.id, { title: unique("E2E theirs") });
  const comment = await api.post<{ id: string }>(`/api/tasks/${task.id}/comments`, { body: "Kept comment" });
  const wiki = await api.createWikiPage(other.id, {
    title: unique("E2E their page"),
    slug: unique("e2e-theirs").replace(" ", "-"),
  });
  const [revision] = await api.get<{ id: string }[]>(`/api/wiki/${wiki.id}/revisions`);
  // Their own task and page, whose ids go first in the paths that name two.
  const mine = await api.createTask(own.id, { title: unique("E2E mine") });
  const myPage = await api.createWikiPage(own.id, {
    title: unique("E2E my page"),
    slug: unique("e2e-mine").replace(" ", "-"),
  });

  const O = `/api/projects/${own.id}`;
  const attempts: [string, string, unknown?][] = [
    ["PATCH", `${O}/milestones/${milestone.id}`, { name: "Taken" }],
    ["DELETE", `${O}/milestones/${milestone.id}`],
    ["PATCH", `${O}/categories/${category.id}`, { name: "Taken" }],
    ["DELETE", `${O}/categories/${category.id}`],
    ["PATCH", `${O}/views/${view.id}`, { name: "Taken" }],
    ["DELETE", `${O}/views/${view.id}`],
    ["PATCH", `${O}/task-templates/${template.id}`, { name: "Taken" }],
    ["DELETE", `${O}/task-templates/${template.id}`],
    ["PATCH", `${O}/recurrences/${recurrence.id}`, { timezone: "Asia/Tokyo" }],
    ["POST", `${O}/recurrences/${recurrence.id}/pause`],
    ["GET", `${O}/recurrences/${recurrence.id}/runs`],
    ["DELETE", `${O}/recurrences/${recurrence.id}`],
    ["PATCH", `${O}/automations/${rule.id}`, { name: "Taken", trigger: { type: "task.overdue" }, actions: [] }],
    ["DELETE", `${O}/automations/${rule.id}`],
    ["DELETE", `${O}/webhook-endpoints/${endpoint.id}`],
    ["PATCH", `/api/tasks/${mine.id}/comments/${comment.id}`, { body: "Taken" }],
    ["PUT", `/api/tasks/${mine.id}/comments/${comment.id}/reactions/rocket`],
    ["GET", `/api/wiki/${myPage.id}/revisions/${revision?.id}`],
    ["POST", `/api/wiki/${myPage.id}/revisions/${revision?.id}/restore`],
    // Their task's ids where one of the intruder's own tasks takes them.
    ["PATCH", `/api/tasks/${mine.id}`, { parentTaskId: task.id }],
    ["PATCH", `/api/tasks/${mine.id}`, { milestoneId: milestone.id }],
    ["PATCH", `/api/tasks/${mine.id}`, { categoryId: category.id }],
    ["POST", `/api/tasks/${mine.id}/dependencies`, { dependsOnTaskId: task.id }],
    ["POST", `${O}/tasks`, { title: "Under theirs", parentTaskId: task.id }],
    ["PATCH", `${O}/tasks`, { taskIds: [task.id], patch: { priority: "urgent" } }],
    // And theirs directly.
    ["GET", `/api/tasks/${task.id}`],
    ["PATCH", `/api/tasks/${task.id}`, { title: "Taken" }],
    ["GET", `/api/wiki/${wiki.id}`],
    ["GET", `${P}/tasks`],
  ];
  const statuses = await statusesOf(intruder.request, attempts);
  expect(Object.entries(statuses).filter(([, status]) => status !== 400 && status !== 404)).toEqual([]);

  // Nothing of theirs changed.
  expect(await api.get(`/api/tasks/${task.id}`)).toMatchObject({
    title: task.title,
    priority: "medium",
    parentTaskId: null,
  });
  const named = async (path: string) =>
    (await api.get<{ id: string; name: string }[]>(`${P}/${path}`)).map((row) => row.name);
  expect(await named("milestones")).toEqual(["Kept milestone"]);
  expect(await named("categories")).toEqual(["Kept category"]);
  expect(await named("task-templates")).toEqual(["Kept template"]);
  expect(await named("automations")).toEqual(["Kept rule"]);
  expect(await named("webhook-endpoints")).toEqual(["Kept endpoint"]);
  expect((await named("views")).filter((name) => name === "Kept view")).toHaveLength(1);
  expect(await api.get<{ id: string; status: string }[]>(`${P}/recurrences`)).toEqual([
    expect.objectContaining({ id: recurrence.id, pausedAt: null, timezone: "UTC" }),
  ]);
  const [kept] = await api.get<{ body: string; reactions?: unknown[] }[]>(`/api/tasks/${task.id}/comments`);
  expect(kept).toMatchObject({ body: "Kept comment" });
  expect(kept?.reactions ?? []).toEqual([]);
  expect(await api.get<unknown[]>(`/api/wiki/${wiki.id}/revisions`)).toHaveLength(1);
  expect((await api.get<{ title: string }[]>(`/api/projects/${own.id}/tasks`)).map((row) => row.title)).toEqual([
    mine.title,
  ]);
});

test("an editor changes the work but not how the project is run", async ({ page, app, api, people, unique }) => {
  const editor = await people.create();
  const project = await api.createProject({ name: unique("E2E editor") });
  await api.addMember(project.id, editor.email, "editor");
  const P = `/api/projects/${project.id}`;

  // The work: tasks, planning, templates, the import.
  const allowed = await statusesOf(editor.request, [
    ["POST", `${P}/tasks`, { title: "By the editor" }],
    ["POST", `${P}/milestones`, { name: "By the editor" }],
    ["POST", `${P}/categories`, { name: "By the editor" }],
    ["POST", `${P}/task-templates`, { name: "By the editor", title: "x" }],
  ]);
  expect(Object.values(allowed).every((status) => status === 200 || status === 201)).toBe(true);
  // How it is run: its name, statuses, members, integrations, rules, the export of everything.
  const refused: [string, string, unknown?][] = [
    ["PATCH", P, { name: "Renamed by the editor" }],
    ["POST", `${P}/statuses`, { name: "By the editor", category: "todo" }],
    ["POST", `${P}/members`, { userId: editor.userId, role: "admin" }],
    ["PATCH", `${P}/members/${editor.userId}`, { role: "admin" }],
    ["POST", `${P}/webhook-endpoints`, { name: "By the editor" }],
    ["POST", `${P}/automations`, { name: "By the editor", trigger: { type: "task.overdue" }, actions: [] }],
    ["POST", `${P}/export`],
  ];
  expect(await statusesOf(editor.request, refused)).toEqual(allAre(refused, 403));
  expect((await api.get<{ name: string }>(P)).name).toBe(project.name);
  expect(
    (await api.get<{ userId: string; role: string }[]>(`${P}/members`)).find((m) => m.userId === editor.userId)?.role,
  ).toBe("editor");

  // The settings offer them the tabs of the work only.
  await editor.actAs(page);
  await app.gotoProjectPage(project, "settings?tab=milestones");
  await expect(settingsTab(page, "Milestones")).toHaveAttribute("aria-current", "true");
  for (const name of ["Milestones", "Categories", "Templates", "Recurring", "Members", "Import"])
    await expect(settingsTab(page, name)).toBeVisible();
  for (const name of ["General", "Statuses", "Integrations", "Export"])
    await expect(settingsTab(page, name)).toHaveCount(0);
  await app.gotoProjectPage(project, "settings?tab=members");
  await expect(page.getByRole("button", { name: "Add members" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Remove: / })).toHaveCount(0);
});

test("a project's admin who is a member of the organization is offered none of the organization's controls", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const admin = await people.create();
  const project = await api.createProject({ name: unique("E2E project admin") });
  await api.addMember(project.id, admin.email, "admin");
  const W = `/api/workspaces/${demoWorkspaceId}`;

  // The project is theirs to run; plugins and GitHub repositories are the organization's.
  const ran = await admin.request.post(`/api/projects/${project.id}/statuses`, {
    data: { name: "By the admin", category: "todo" },
  });
  expect(ran.status()).toBe(201);
  const [plugin] = await api.get<{ id: string; capabilities: string[] }[]>("/api/plugins/catalog");
  const organization: [string, string, unknown?][] = [
    ["POST", `${W}/plugins`, { pluginId: plugin!.id, approvedCapabilities: plugin!.capabilities }],
    [
      "POST",
      `${W}/github/repositories`,
      { projectId: project.id, owner: "e2e", name: "repo", repositoryUrl: "https://github.com/e2e/repo" },
    ],
  ];
  expect(await statusesOf(admin.request, organization)).toEqual(allAre(organization, 403));

  await admin.actAs(page);
  await app.gotoProjectPage(project, "settings?tab=plugins");
  await expect(
    page.getByText("Only the organization's owners and admins can install plugins or turn them on and off."),
  ).toBeVisible();
  await expect(
    page
      .getByRole("heading", { name: plugin!.id })
      .or(page.getByText(`${plugin!.id} / v`))
      .first(),
  ).toBeVisible();
  for (const name of ["Install", "Enable", "Disable"])
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await app.gotoProjectPage(project, "settings?tab=integrations");
  await expect(page.getByText("Only the organization's owners and admins can link repositories.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Link repository" })).toHaveCount(0);
});

test("an organization admin outside the project is offered the organization's controls in it", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const orgAdmin = await people.create();
  await api.patch(`/api/workspaces/${demoWorkspaceId}/members/${orgAdmin.userId}`, { role: "admin" });
  const project = await api.createProject({ name: unique("E2E org admin") });

  await orgAdmin.actAs(page);
  await app.gotoProjectPage(project, "settings?tab=plugins");
  await expect(page.getByRole("button", { name: /^(Install|Enable|Disable)$/ }).first()).toBeVisible();
  await expect(page.getByText("Only the organization's owners and admins can install plugins")).toHaveCount(0);
  await app.gotoProjectPage(project, "settings?tab=integrations");
  await expect(page.getByRole("form", { name: "Link repository" })).toBeVisible();
});

test("a project opened by someone outside it, with no project of their own, says it cannot be opened", async ({
  page,
  api,
  people,
  unique,
}) => {
  const outsider = await people.create();
  const project = await api.createProject({ name: unique("E2E closed") });
  await api.createTask(project.id, { title: unique("E2E unseen") });

  expect((await outsider.request.get(`/api/projects/${project.id}/tasks`)).status()).toBe(404);
  await outsider.actAs(page);
  for (const path of ["", "/tasks", "/settings"]) {
    await page.goto(`/projects/${project.slug}${path}`);
    await expect(page.getByText("This project does not exist, or you cannot open it.")).toBeVisible();
    // Making a project is the organization's admins': it is not offered as the page's title.
    await expect(page.getByRole("heading", { name: "Create a project" })).toHaveCount(0);
    await expect(page.getByText(project.name)).toHaveCount(0);
  }
});
