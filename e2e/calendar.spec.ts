import { savesFinished } from "./support/app";
import { expect, test } from "./support/fixtures";

/** A day of this month as YYYY-MM-DD (local time, the app's "today"). */
function dayOfThisMonth(day: number) {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

test("the calendar shows a task on the day it is due, and on its new day once the date is changed", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E Calendar") });
  // The 12th and the 19th are in every month, and no day of the months before and after shown beside it has them.
  const task = await api.createTask(project.id, { title: unique("E2E review"), dueOn: dayOfThisMonth(12) });
  const undated = await api.createTask(project.id, { title: unique("E2E someday") });
  const grid = page.getByRole("table");
  // A day's button shows its number and is named "List the tasks of <date> (<count>)".
  const dayButton = (number: number) =>
    page.getByRole("button", { name: /^List the tasks of / }).getByText(String(number), { exact: true });
  const day = (number: number) => grid.getByRole("cell").filter({ has: dayButton(number) });
  const entry = (number: number) => day(number).getByRole("button", { name: task.title, exact: true });

  await app.openProject(project, "calendar");
  await expect(entry(12)).toBeVisible();
  await expect(grid.getByRole("button", { name: task.title, exact: true })).toHaveCount(1);
  await expect(grid.getByRole("button", { name: undated.title, exact: true })).toHaveCount(0);
  await expect(page.getByText("1 task with neither a due date nor a start date is not shown.")).toBeVisible();

  // The task opens over the calendar, and its due date is changed there.
  await entry(12).click();
  await expect(page).toHaveURL(/[?&]task=/);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Due", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Due" });
  await picker.getByRole("textbox").fill(dayOfThisMonth(19));
  await picker.getByRole("textbox").press("Enter");
  await expect(picker).toBeHidden();

  await expect(entry(19)).toBeVisible();
  await expect(entry(12)).toHaveCount(0);
  await expect
    .poll(async () => (await api.get<{ dueOn: string | null }>(`/api/tasks/${task.id}`)).dueOn?.slice(0, 10))
    .toBe(dayOfThisMonth(19));

  // Still there after a reload, and the day's own list names it.
  await savesFinished(page);
  await app.openProject(project, "calendar");
  await expect(entry(19)).toBeVisible();
  await expect(day(19).getByRole("button", { name: /^List the tasks of .+ \(1\)$/ })).toBeVisible();
  await day(19)
    .getByRole("button", { name: /^List the tasks of / })
    .click();
  await expect(page).toHaveURL(new RegExp(`[?&]day=${dayOfThisMonth(19)}`));
  await expect(page.getByRole("main").getByRole("link", { name: task.title })).toBeVisible();
});
