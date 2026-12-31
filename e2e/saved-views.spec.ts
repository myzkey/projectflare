import type { Page } from "@playwright/test";
import { savesFinished } from "./support/app";
import { expect, test } from "./support/people";
import { myUserId } from "./support/projects";

/**
 * Saved views and the filters they keep (#297), end to end: a view shared with the project is seen by its members
 * and changed only by its editors, one's own is seen by nobody else, and the list of views renames, overwrites with
 * the current filters, reorders and deletes them.
 */

const viewMenu = (page: Page) => page.getByRole("combobox", { name: "View", exact: true });

/** The task list's rows, by title. */
const row = (page: Page, title: string) => page.getByRole("link", { name: title, exact: true });

/** Sets the list's filters in the filter dialog (at the test's width they are behind one button). */
async function filter(page: Page, choices: { status?: string; assignee?: string }) {
  await page.getByRole("button", { name: "Filter" }).click();
  const dialog = page.getByRole("dialog", { name: "Filter" });
  if (choices.status) await dialog.getByRole("combobox", { name: "Status", exact: true }).selectOption(choices.status);
  if (choices.assignee)
    await dialog.getByRole("combobox", { name: "Assignee", exact: true }).selectOption({ label: choices.assignee });
  await dialog.getByRole("button", { name: /^Show \d+ tasks?$/ }).click();
  await expect(dialog).toBeHidden();
}

async function saveView(page: Page, name: string, shared: boolean) {
  await viewMenu(page).selectOption({ label: "Save current view…" });
  const dialog = page.getByRole("dialog", { name: "Save view" });
  await dialog.getByLabel("Name").fill(name);
  if (shared) await dialog.getByRole("checkbox", { name: "Share with the project's members" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

test("a shared view is the members' to open and the editors' to change; one's own is nobody else's", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const viewer = await people.create();
  const project = await api.createProject({ name: unique("E2E views shared") });
  await api.addMember(project.id, viewer.email, "viewer");
  const me = await myUserId(api);
  const done = await api.createTask(project.id, { title: unique("E2E done"), status: "done" });
  const mine = await api.createTask(project.id, { title: unique("E2E mine"), assigneeUserId: me });
  const open = await api.createTask(project.id, { title: unique("E2E open") });
  const sharedName = unique("E2E done ones");
  const ownName = unique("E2E my own");

  await app.gotoProjectPage(project, "tasks");
  await expect(row(page, open.title)).toBeVisible();
  await filter(page, { status: "done" });
  await expect(row(page, done.title)).toBeVisible();
  await expect(row(page, open.title)).toBeHidden();
  await saveView(page, sharedName, true);
  await app.expectToast(`Saved view “${sharedName}”`);
  await app.gotoProjectPage(project, "tasks");
  await filter(page, { assignee: "Me" });
  await expect(row(page, mine.title)).toBeVisible();
  await expect(row(page, open.title)).toBeHidden();
  await saveView(page, ownName, false);
  await app.expectToast(`Saved view “${ownName}”`);
  await savesFinished(page);

  // The viewer: the shared view, not your own; opened, it filters their list the same way.
  await viewer.actAs(page);
  await app.gotoProjectPage(project, "tasks");
  const menu = viewMenu(page);
  await expect(menu.locator("optgroup[label='Shared views'] option", { hasText: sharedName })).toBeAttached();
  await expect(menu.getByRole("option", { name: ownName })).toHaveCount(0);
  await menu.selectOption({ label: sharedName });
  await expect(row(page, done.title)).toBeVisible();
  await expect(row(page, open.title)).toBeHidden();
  await expect(row(page, mine.title)).toBeHidden();

  // They may not change it, but save their own (not offered to share).
  await menu.selectOption({ label: "Manage views…" });
  const manage = page.getByRole("dialog", { name: "Manage views" });
  await expect(manage.getByText(sharedName)).toBeVisible();
  await expect(manage.getByRole("button")).toHaveCount(1); // only closing it
  await manage.getByRole("button", { name: "Dismiss" }).click();
  await menu.selectOption({ label: "Save current view…" });
  const save = page.getByRole("dialog", { name: "Save view" });
  await expect(save.getByRole("checkbox", { name: "Share with the project's members" })).toHaveCount(0);
  const theirs = unique("E2E the viewer's");
  await save.getByLabel("Name").fill(theirs);
  await save.getByRole("button", { name: "Save" }).click();
  await app.expectToast(`Saved view “${theirs}”`);
  // Theirs is theirs: the API refuses them the shared one.
  const views = await viewer.request.get(`/api/projects/${project.id}/views`);
  const listed = (await views.json()) as { id: string; name: string }[];
  expect(listed.map((view) => view.name).sort()).toEqual([sharedName, theirs].sort());
  const shared = listed.find((view) => view.name === sharedName);
  const refused = await viewer.request.patch(`/api/projects/${project.id}/views/${shared?.id}`, {
    data: { name: "Renamed by a viewer" },
  });
  expect(refused.status()).toBe(403);
  await savesFinished(page);

  // And you do not see theirs.
  const yours = await api.get<{ name: string }[]>(`/api/projects/${project.id}/views`);
  expect(yours.map((view) => view.name).sort()).toEqual([ownName, sharedName].sort());
});

test("the list of views renames, overwrites with the current filters, reorders and deletes", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E views managed") });
  const done = await api.createTask(project.id, { title: unique("E2E done"), status: "done" });
  const review = await api.createTask(project.id, { title: unique("E2E in review"), status: "review" });
  const open = await api.createTask(project.id, { title: unique("E2E open") });
  const first = unique("E2E first view");
  const second = unique("E2E second view");

  await app.gotoProjectPage(project, "tasks");
  await filter(page, { status: "done" });
  await saveView(page, first, false);
  await app.gotoProjectPage(project, "tasks");
  await filter(page, { status: "review" });
  await saveView(page, second, false);
  const menu = viewMenu(page);
  const ownOrder = () => menu.locator("optgroup[label='My views'] option").allInnerTexts();
  await expect.poll(ownOrder).toEqual([first, second]);

  // Renamed.
  await menu.selectOption({ label: "Manage views…" });
  const manage = page.getByRole("dialog", { name: "Manage views" });
  await manage.getByRole("button", { name: `Edit ${first}` }).click();
  const edit = page.getByRole("dialog", { name: "Edit view" });
  const renamed = unique("E2E done view");
  await edit.getByLabel("Name").fill(renamed);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(manage.getByText(renamed)).toBeVisible();

  // Moved: the second first.
  await manage.getByRole("button", { name: `Move ${second} up` }).click();
  await expect.poll(ownOrder).toEqual([second, renamed]);

  // Overwritten with the filters shown now (review): the renamed view now gives the task in review.
  await manage.getByRole("button", { name: `Overwrite ${renamed} with the current view` }).click();
  await app.expectToast(`Overwrote view “${renamed}” with the current view`);
  await manage.getByRole("button", { name: "Dismiss" }).click();
  await app.gotoProjectPage(project, "tasks");
  await menu.selectOption({ label: renamed });
  await expect(row(page, review.title)).toBeVisible();
  await expect(row(page, done.title)).toBeHidden();
  await expect(row(page, open.title)).toBeHidden();

  // Deleted on the second press; leaving the first press undoes it.
  await menu.selectOption({ label: "Manage views…" });
  const remove = manage.getByRole("button", { name: `Delete ${second}` });
  await remove.click();
  await expect(manage.getByRole("button", { name: "Press again to delete" })).toBeVisible();
  await manage.getByRole("heading", { name: "Manage views" }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  await manage.getByRole("button", { name: "Press again to delete" }).click();
  await app.expectToast(`Deleted view “${second}”`);
  await expect(manage.getByText(second)).toHaveCount(0);
  await manage.getByRole("button", { name: "Dismiss" }).click();

  // Saved, not only shown.
  await savesFinished(page);
  await page.reload();
  await expect.poll(ownOrder).toEqual([renamed]);
  const views = await api.get<{ name: string; state: { params: Record<string, string> } }[]>(
    `/api/projects/${project.id}/views`,
  );
  expect(views).toHaveLength(1);
  expect(views[0]).toMatchObject({ name: renamed, state: { params: { filter: "review" } } });
});

test("a view keeps the list's sorting and grouping, and opening it brings them back", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E views sorted") });
  await api.createTask(project.id, { title: unique("E2E sorted") });
  const name = unique("E2E grouped by status");

  await app.gotoProjectPage(project, "tasks");
  const group = page.getByRole("combobox", { name: "Group" });
  await group.selectOption("status");
  await page.getByRole("button", { name: "Sort by Title" }).click();
  await expect(page).toHaveURL(/group=status/);
  await expect(page).toHaveURL(/sort=title/);
  await saveView(page, name, false);
  await app.expectToast(`Saved view “${name}”`);

  await app.gotoProjectPage(project, "tasks");
  await expect(group).toHaveValue("none");
  await viewMenu(page).selectOption({ label: name });
  await expect(group).toHaveValue("status");
  await expect(page).toHaveURL(/sort=title/);
  await expect(viewMenu(page).getByRole("option", { name, selected: true })).toBeAttached();
  // Another sort is no longer the view.
  await page.getByRole("button", { name: "Sort by Status" }).click();
  await expect(viewMenu(page)).toHaveValue("");
});
