import { expect, test } from "./support/fixtures";
import { dayFromToday } from "./support/projects";
import { savesFinished } from "./support/app";

test("the projects screen counts open and overdue tasks, leaving out done and archived ones", async ({
  page,
  api,
  unique,
}) => {
  const behind = await api.createProject({ name: unique("E2E Behind") });
  const onTrack = await api.createProject({ name: unique("E2E On track") });
  const overdue = dayFromToday(-3);
  await api.createTask(behind.id, { title: unique("E2E open"), status: "todo" });
  const late = await api.createTask(behind.id, { title: unique("E2E late"), status: "in_progress", dueOn: overdue });
  // Done and archived tasks are not open, even when past their due date.
  await api.createTask(behind.id, { title: unique("E2E done"), status: "done", dueOn: overdue });
  await api.createTask(behind.id, { title: unique("E2E archived"), status: "archived", dueOn: overdue });
  await api.createTask(onTrack.id, { title: unique("E2E future"), dueOn: dayFromToday(10) });
  await api.createTask(onTrack.id, { title: unique("E2E archived late"), status: "archived", dueOn: overdue });

  await page.goto("/projects");
  const list = page.getByRole("main").getByRole("list");
  await expect(list.getByRole("button", { name: `${behind.name} 2 open Behind`, exact: true })).toBeVisible();
  await expect(list.getByRole("button", { name: `${onTrack.name} 1 open On track`, exact: true })).toBeVisible();
  // The sidebar shows the same open counts.
  const sidebar = page.getByRole("navigation", { name: "Projects" });
  await expect(sidebar.getByRole("button", { name: `${behind.name} 2`, exact: true })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: `${onTrack.name} 1`, exact: true })).toBeVisible();

  // Finishing the overdue task puts the project back on track.
  await api.updateTask(late.id, { status: "done" });
  await page.reload();
  await expect(list.getByRole("button", { name: `${behind.name} 1 open On track`, exact: true })).toBeVisible();

  // A project row opens the project.
  await list.getByRole("button", { name: `${behind.name} 1 open On track`, exact: true }).click();
  await expect(page.getByRole("heading", { name: behind.name })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${behind.slug}$`));
});

test("creates a project from the projects screen", async ({ page, app, unique }) => {
  const name = unique("E2E Created");
  const slug = name.toLowerCase().replaceAll(" ", "-");

  await page.goto("/projects");
  await page.getByRole("main").getByRole("button", { name: "New project", exact: true }).click();
  const form = page.getByRole("form", { name: "New project" });
  await form.getByLabel("Project name").fill(name);
  // The URL follows the name.
  await expect(form.getByLabel("URL")).toHaveValue(slug);
  await form.getByLabel("Start date").fill(dayFromToday(0));
  await form.getByLabel("End date").fill(dayFromToday(30));
  await form.getByRole("button", { name: "Create project" }).click();

  await app.expectToast(`${name} was created.`);
  await expect(page).toHaveURL(new RegExp(`/projects/${slug}$`));
  await expect(page.getByRole("heading", { name })).toBeVisible();
  // It is in the sidebar and on the projects screen, after a reload too.
  await savesFinished(page);
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name, exact: true }),
  ).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByRole("main").getByRole("button", { name: `${name} 0 open On track` })).toBeVisible();
});

test("edits a project's name and period; the end date must be on or after the start date", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E Edit") });
  const renamed = unique("E2E Renamed");
  const start = dayFromToday(5);

  await app.gotoProjectPage(project, "settings");
  const form = page.getByRole("form", { name: "Project settings" });
  const save = form.getByRole("button", { name: "Save" });
  await form.getByLabel("Project name").fill(renamed);
  await form.getByLabel("Start date").fill(start);
  // An end before the start is refused at the field.
  await form.getByLabel("End date").fill(dayFromToday(4));
  await expect(form).toContainText("The end date must be on or after the start date.");
  await expect(save).toBeDisabled();
  // The same day is allowed.
  await form.getByLabel("End date").fill(start);
  await expect(form).not.toContainText("The end date must be on or after the start date.");
  await save.click();
  await app.expectToast("Project updated.");

  // Saving goes back to the overview, under the new name, which the sidebar shows too.
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}$`));
  await expect(page.getByRole("heading", { name: renamed })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Projects" }).getByRole("button", { name: renamed, exact: true }),
  ).toBeVisible();
  // The settings show what was saved, loaded afresh.
  await app.gotoProjectPage(project, "settings");
  await expect(form.getByLabel("Project name")).toHaveValue(renamed);
  await expect(form.getByLabel("Start date")).toHaveValue(start);
  await expect(form.getByLabel("End date")).toHaveValue(start);
  const saved = await api.get<{ name: string; startsOn: string | null; dueOn: string | null }>(
    `/api/projects/${project.id}`,
  );
  expect(saved).toMatchObject({
    name: renamed,
    startsOn: expect.stringContaining(start),
    dueOn: expect.stringContaining(start),
  });
});

test("moves between projects from the sidebar", async ({ page, app, api, unique }) => {
  const first = await api.createProject({ name: unique("E2E Sidebar A") });
  const second = await api.createProject({ name: unique("E2E Sidebar B") });
  const firstTask = await api.createTask(first.id, { title: unique("E2E in A") });
  const secondTask = await api.createTask(second.id, { title: unique("E2E in B") });
  const sidebar = page.getByRole("navigation", { name: "Projects" });

  await app.openProject(first);
  await sidebar.getByRole("button", { name: `${second.name} 1`, exact: true }).click();
  await expect(page.getByRole("heading", { name: second.name })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${second.slug}$`));

  // The open project's pages are under it in the sidebar.
  const secondPages = sidebar.getByRole("group", { name: `${second.name} pages` });
  await secondPages.getByRole("button", { name: "Tasks", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${second.slug}/tasks$`));
  await expect(page.getByRole("row").filter({ hasText: secondTask.title })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: firstTask.title })).toHaveCount(0);

  // Opening the other project shows its pages instead.
  await sidebar.getByRole("button", { name: `${first.name} 1`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${first.slug}$`));
  await expect(secondPages).toBeHidden();
  await sidebar
    .getByRole("group", { name: `${first.name} pages` })
    .getByRole("button", { name: "Board", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/projects/${first.slug}/board$`));
  await expect(page.getByRole("region", { name: "Todo", exact: true })).toContainText(firstTask.title);
});
