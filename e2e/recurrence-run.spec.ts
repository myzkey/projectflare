import { makeRecurrenceDue } from "./support/database";
import { expect, test } from "./support/fixtures";

type Task = {
  id: string;
  title: string;
  source: string;
  priority: string;
  startsOn: string | null;
  dueOn: string | null;
};
type Run = { occurrenceDate: string; status: string; taskId: string | null };

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * A recurring task end to end (docs/recurring-tasks.md): the cron finds the occurrence that is due, the queue's
 * consumer makes its task from the template, once. The cron is the whole instance's (it also runs every other
 * project's scheduled work), so this spec runs in the `instance` project, after the others (playwright.config.ts).
 */
test("a recurring task that is due is made once by the cron, from its template", async ({
  page,
  app,
  api,
  request,
  baseURL,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E recurring run") });
  const title = unique("E2E weekly report");
  const template = await api.createTemplate(project.id, { name: unique("E2E report"), title, priority: "high" });
  const recurrence = await api.createRecurrence(project.id, {
    templateId: template.id,
    startsOn: addDays(new Date().toISOString().slice(0, 10), -7),
    dueOffsetDays: 2,
  });
  const tasks = () => api.get<Task[]>(`/api/projects/${project.id}/tasks`);
  const cron = async () => expect((await request.get("/cdn-cgi/handler/scheduled")).ok()).toBe(true);

  // Nothing is due yet: a new recurrence's first run is ahead, and the cron makes nothing.
  expect(Date.parse(recurrence.nextRunAt ?? "")).toBeGreaterThan(Date.now());
  await cron();
  await app.gotoProjectPage(project, "settings?tab=recurrences");
  const row = page.getByText(template.name, { exact: true }).locator("xpath=ancestor::*[.//button][1]");
  await expect(row.getByText(/Next: /)).toBeVisible();
  expect(await tasks()).toEqual([]);

  // Its day comes.
  const occurrence = await makeRecurrenceDue(baseURL ?? "", recurrence.id);
  await cron();
  await expect.poll(async () => (await tasks()).map((task) => task.title)).toEqual([title]);
  expect((await tasks())[0]).toMatchObject({
    source: "recurrence",
    priority: "high",
    startsOn: occurrence,
    dueOn: addDays(occurrence, 2),
  });
  // The cron again, as an hour later: the occurrence is not made twice, and the next one is ahead again.
  await cron();
  const [made] = await tasks();
  const runs = await api.get<Run[]>(`/api/projects/${project.id}/recurrences/${recurrence.id}/runs`);
  expect(runs).toMatchObject([{ occurrenceDate: occurrence, status: "created", taskId: made?.id }]);
  await expect
    .poll(async () => {
      const [after] = await api.get<{ nextRunAt: string }[]>(`/api/projects/${project.id}/recurrences`);
      return Date.parse(after?.nextRunAt ?? "");
    })
    .toBeGreaterThan(Date.now());

  // The settings tell of the run, and the task is in the project's list.
  await page.reload();
  await expect(row.getByText(/Last: .+ Created/)).toBeVisible();
  await row.getByRole("button", { name: `Runs of ${template.name}` }).click();
  const history = page.getByRole("dialog", { name: `Runs: ${template.name}` });
  await expect(history.getByText("Created")).toBeVisible();
  await history.getByRole("button", { name: "Dismiss" }).click();
  await app.openProject(project, "tasks");
  await page.getByRole("main").getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expect(page.getByLabel("Priority")).toHaveValue("high");
  // Still the one task, whatever the second cron run sent to the queue.
  expect(await tasks()).toHaveLength(1);
});
