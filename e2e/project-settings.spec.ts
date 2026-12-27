import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import type { Project } from "./support/api";
import { expect, test } from "./support/fixtures";

type Status = { id: string; name: string; position: number };
type Named = { id: string; name: string };
type Task = { title: string; priority: string | null; tags: string[]; categoryId: string | null };

/** The line of controls a button with this name is on (a status, category or milestone of the settings). */
function rowWith(page: Page, buttonName: string) {
  return page.getByRole("button", { name: buttonName, exact: true }).locator("xpath=..");
}

/** The board's column names, left to right. */
async function boardColumns(page: Page, project: Project) {
  await page.goto(`/projects/${project.slug}/board`);
  const columns = page.getByRole("main").locator("section[aria-label]");
  await expect(columns.first()).toBeVisible();
  return columns.evaluateAll((sections) => sections.map((section) => section.getAttribute("aria-label")));
}

test("adds, renames and reorders statuses, and the board follows", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Workflow") });
  const added = unique("QA");
  const renamed = unique("Waiting");
  const statuses = () => api.get<Status[]>(`/api/projects/${project.id}/statuses`);
  const before = (await statuses()).map((status) => status.name);
  expect(before.slice(0, 3)).toEqual(["Todo", "In Progress", "Review"]);
  await app.gotoProjectPage(project, "settings?tab=statuses");

  // Added at the end.
  await page.getByLabel("New status").fill(added);
  await page.getByRole("button", { name: "Add status" }).click();
  await expect(rowWith(page, `Move ${added} up`)).toBeVisible();
  await expect(page.getByLabel("New status")).toHaveValue("");

  // Renamed in place: saved when the field is left.
  const reviewName = rowWith(page, "Move Review up").getByLabel("Status name");
  await reviewName.fill(renamed);
  await reviewName.press("Tab");
  await expect(rowWith(page, `Move ${renamed} up`)).toBeVisible();

  // Moved one place to the left, before the last of the others.
  await page.getByRole("button", { name: `Move ${added} up` }).click();
  const expected = [...before.slice(0, -1), added, before.at(-1)].map((name) => (name === "Review" ? renamed : name));
  await expect
    .poll(async () => (await statuses()).sort((a, b) => a.position - b.position).map((status) => status.name))
    .toEqual(expected);

  // The board has a column for each status, in that order, and a card can be dragged into the new one.
  const task = await api.createTask(project.id, { title: unique("E2E in QA") });
  // Wide enough for every column, so the drag does not have to scroll the board.
  await page.setViewportSize({ width: 2200, height: 900 });
  expect(await boardColumns(page, project)).toEqual(expected);
  const card = (column: string) =>
    page.getByRole("region", { name: column, exact: true }).getByRole("article").filter({ hasText: task.title });
  await card("Todo").dragTo(page.getByRole("region", { name: added, exact: true }));
  await expect(card(added)).toBeVisible();
  await page.reload();
  await expect(card(added)).toBeVisible();
  const addedId = (await statuses()).find((status) => status.name === added)?.id;
  expect((await api.get<{ status: string }>(`/api/tasks/${task.id}`)).status).toBe(addedId);
});

test("refuses a status name another status has", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Workflow names") });
  await app.gotoProjectPage(project, "settings?tab=statuses");
  const reviewName = rowWith(page, "Move Review up").getByLabel("Status name");
  await reviewName.fill("todo");
  await reviewName.press("Tab");
  await app.expectToast("Another status has this name. Choose another one.");
  // The field gets its name back, and nothing changed.
  await expect(reviewName).toHaveValue("Review");
  const names = (await api.get<Status[]>(`/api/projects/${project.id}/statuses`)).map((status) => status.name);
  expect(names).toContain("Review");
});

for (const kind of [
  {
    name: "categories",
    tab: "categories",
    newName: "New category (e.g. Design)",
    add: "Add category",
    taken: "Another category has this name.",
  },
  {
    name: "milestones",
    tab: "milestones",
    newName: "New milestone (e.g. Beta release)",
    add: "Add milestone",
    taken: "Another milestone has this name.",
  },
] as const) {
  test(`creates and renames ${kind.name}, and refuses a name that differs only in case`, async ({
    page,
    app,
    api,
    unique,
  }) => {
    const project = await api.createProject({ name: unique(`E2E Naming ${kind.name.length}`) });
    const first = unique("Design");
    const renamed = unique("Release");
    const other = unique("Docs");
    const saved = async () =>
      (await api.get<Named[]>(`/api/projects/${project.id}/${kind.name}`)).map((item) => item.name).sort();
    await app.gotoProjectPage(project, `settings?tab=${kind.tab}`);
    const newName = page.getByPlaceholder(kind.newName);

    for (const name of [first, other]) {
      await newName.fill(name);
      await page.getByRole("button", { name: kind.add }).click();
      await expect(rowWith(page, `Delete ${name}`)).toBeVisible();
      await expect(newName).toHaveValue("");
    }

    // Renamed in place: saved when the field is left.
    const firstName = rowWith(page, `Delete ${first}`).getByLabel("Name", { exact: true });
    await firstName.fill(renamed);
    await firstName.press("Tab");
    await expect(rowWith(page, `Delete ${renamed}`)).toBeVisible();
    await expect.poll(saved).toEqual([other, renamed].sort());

    // A new one whose name differs only in case is refused, with the message in the page's language.
    await newName.fill(renamed.toUpperCase());
    await page.getByRole("button", { name: kind.add }).click();
    await app.expectToast(kind.taken);
    await expect(newName).toHaveValue(renamed.toUpperCase());
    // So is renaming one to it (that the field then keeps the refused name is the fixme test below).
    const otherName = rowWith(page, `Delete ${other}`).getByLabel("Name", { exact: true });
    await otherName.fill(renamed.toLowerCase());
    await otherName.press("Tab");
    await app.expectToast(kind.taken);

    await page.reload();
    await expect(rowWith(page, `Delete ${renamed}`)).toBeVisible();
    await expect(rowWith(page, `Delete ${other}`)).toBeVisible();
    expect(await saved()).toEqual([other, renamed].sort());
  });

  // Bug: a refused rename leaves the refused name in the field, as if it were saved, until the page is reloaded
  // (apps/web/src/features/manage-categories/ui/category-settings.tsx and
  // manage-milestones/ui/milestone-settings.tsx: the row is keyed by its saved values, which did not change, so it is
  // not drawn again; the statuses' settings put the name back themselves).
  test.fixme(`puts a ${kind.name.slice(0, -1).replace(/ie$/, "y")}'s saved name back after a refused rename`, async ({
    page,
    app,
    api,
    unique,
  }) => {
    const project = await api.createProject({ name: unique(`E2E Naming ${kind.name.length}`) });
    const taken = unique("Taken");
    const other = unique("Other");
    for (const name of [taken, other]) await api.post(`/api/projects/${project.id}/${kind.name}`, { name });
    await app.gotoProjectPage(project, `settings?tab=${kind.tab}`);
    const otherName = rowWith(page, `Delete ${other}`).getByLabel("Name", { exact: true });
    await otherName.fill(taken);
    await otherName.press("Tab");
    await app.expectToast(kind.taken);
    await expect(otherName).toHaveValue(other);
  });
}

test("creates a task template and makes a task from it", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Templates") });
  const category = await api.post<Named>(`/api/projects/${project.id}/categories`, { name: unique("Bugs") });
  const templateName = unique("Bug report");
  const taskTitle = unique("Bug:");
  await app.gotoProjectPage(project, "settings?tab=templates");
  await expect(page.getByText("No templates yet.")).toBeVisible();

  await page.getByRole("button", { name: "Add template" }).click();
  const dialog = page.getByRole("dialog", { name: "New template" });
  await dialog.getByLabel("Template name").fill(templateName);
  await dialog.getByLabel("Task title to start with").fill(taskTitle);
  await dialog.getByLabel("Priority").selectOption({ label: "high" });
  await dialog.getByLabel("Category").selectOption({ label: category.name });
  await dialog.getByLabel("Tags").fill("bug, triage");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await app.expectToast(`Saved the template “${templateName}”`);
  await expect(dialog).toBeHidden();
  const row = rowWith(page, `Edit ${templateName}`);
  await expect(row).toContainText(`Priority: high · Category: ${category.name} · Tags: bug, triage`);

  // The new task form offers it, and it fills the task in.
  await app.gotoProjectPage(project, "tasks/new");
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
  await page.getByRole("combobox", { name: "Template", exact: true }).selectOption({ label: templateName });
  await expect(page.getByLabel("Task title")).toHaveValue(taskTitle);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: taskTitle, exact: true })).toBeVisible();

  const tasks = await api.get<Task[]>(`/api/projects/${project.id}/tasks`);
  const made = tasks.find((task) => task.title === taskTitle);
  expect(made).toMatchObject({ priority: "high", categoryId: category.id });
  expect(made?.tags.sort()).toEqual(["bug", "triage"]);
});

test("exports the project as a ZIP named after it", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Export") });
  const task = await api.createTask(project.id, { title: unique("E2E exported") });
  await app.gotoProjectPage(project, "settings?tab=export");

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(new RegExp(`^${project.slug}-export-\\d{8}\\.zip$`));
  await app.expectToast(`Downloaded ${download.suggestedFilename()}`);

  // A ZIP (stored, so its JSON can be read as text) with the manifest, the project and its tasks.
  const zip = await readFile(await download.path());
  expect(zip.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const content = zip.toString("utf8");
  for (const name of ["manifest.json", "data/project.json", "data/tasks.json", "tasks.csv"])
    expect(content).toContain(name);
  expect(content).toContain(project.name);
  expect(content).toContain(task.title);
});
