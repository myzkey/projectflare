import { expect, test } from "./support/fixtures";
import { dayFromToday } from "./support/projects";
import { savesFinished } from "./support/app";

test("the Gantt chart puts each scheduled task's bar in its own row", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Gantt") });
  const first = await api.createTask(project.id, {
    title: unique("E2E design"),
    startsOn: dayFromToday(-2),
    dueOn: dayFromToday(5),
  });
  const second = await api.createTask(project.id, {
    title: unique("E2E build"),
    startsOn: dayFromToday(6),
    dueOn: dayFromToday(20),
  });
  const unscheduled = await api.createTask(project.id, { title: unique("E2E someday") });
  const chart = page.getByRole("figure", { name: "Gantt chart" });
  const row = (title: string) =>
    chart.getByRole("listitem").filter({ has: page.getByRole("button", { name: title, exact: true }) });

  await app.openProject(project, "gantt");
  await expect(page.getByRole("main")).toContainText("2 of 3 scheduled");
  await expect(
    row(first.title).getByRole("button", { name: `${first.title}: ${dayFromToday(-2)} – ${dayFromToday(5)}` }),
  ).toBeVisible();
  await expect(
    row(second.title).getByRole("button", { name: `${second.title}: ${dayFromToday(6)} – ${dayFromToday(20)}` }),
  ).toBeVisible();
  // A row has its own task's bar only.
  await expect(row(first.title).getByRole("button", { name: new RegExp(`^${second.title}:`) })).toHaveCount(0);
  await expect(row(unscheduled.title)).toHaveCount(0);

  // Unscheduled tasks are shown on request, without a bar.
  await page.getByRole("checkbox", { name: "Show unscheduled" }).check();
  await expect(row(unscheduled.title)).toBeVisible();
  await expect(row(unscheduled.title).getByRole("button", { name: new RegExp(`^${unscheduled.title}:`) })).toHaveCount(
    0,
  );
});

test("a due date changed in the task moves its bar in the Gantt chart", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Gantt edit") });
  const start = dayFromToday(1);
  const task = await api.createTask(project.id, {
    title: unique("E2E reschedule"),
    startsOn: start,
    dueOn: dayFromToday(4),
  });
  const newDue = dayFromToday(12);
  const chart = page.getByRole("figure", { name: "Gantt chart" });

  await app.openProject(project, "gantt");
  await expect(chart.getByRole("button", { name: `${task.title}: ${start} – ${dayFromToday(4)}` })).toBeVisible();

  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Due", exact: true }).click();
  const calendar = page.getByRole("dialog", { name: "Due" });
  await calendar.getByRole("textbox").fill(newDue);
  await calendar.getByRole("textbox").press("Enter");
  await expect(calendar).toBeHidden();
  await expect
    .poll(async () => (await api.get<{ dueOn: string | null }>(`/api/tasks/${task.id}`)).dueOn?.slice(0, 10))
    .toBe(newDue);

  await app.nav("Gantt").click();
  await expect(chart.getByRole("button", { name: `${task.title}: ${start} – ${newDue}` })).toBeVisible();
  await savesFinished(page);
  await page.reload();
  await expect(chart.getByRole("button", { name: `${task.title}: ${start} – ${newDue}` })).toBeVisible();
});

test("the roadmap shows whether each project is late, at risk or done", async ({ page, api, unique }) => {
  // Past its end date with work left.
  const late = await api.createProject({ name: unique("E2E Late") });
  await api.patch(`/api/projects/${late.id}`, { startsOn: dayFromToday(-30), dueOn: dayFromToday(-1) });
  await api.createTask(late.id, { title: unique("E2E unfinished") });
  // Within its period, with an overdue task (an archived overdue task does not count, see the on-track project).
  const atRisk = await api.createProject({ name: unique("E2E At risk") });
  await api.patch(`/api/projects/${atRisk.id}`, { startsOn: dayFromToday(-10), dueOn: dayFromToday(30) });
  const overdue = await api.createTask(atRisk.id, {
    title: unique("E2E overdue"),
    status: "in_progress",
    dueOn: dayFromToday(-2),
  });
  // Every task done (or archived).
  const done = await api.createProject({ name: unique("E2E Finished") });
  await api.patch(`/api/projects/${done.id}`, { startsOn: dayFromToday(-20), dueOn: dayFromToday(-5) });
  await api.createTask(done.id, { title: unique("E2E shipped"), status: "done", dueOn: dayFromToday(-6) });
  await api.createTask(done.id, { title: unique("E2E dropped"), status: "archived", dueOn: dayFromToday(-6) });
  // Started, nothing overdue but an archived task.
  const onTrack = await api.createProject({ name: unique("E2E Fine") });
  await api.patch(`/api/projects/${onTrack.id}`, { startsOn: dayFromToday(-3), dueOn: dayFromToday(30) });
  await api.createTask(onTrack.id, { title: unique("E2E working"), status: "done", dueOn: dayFromToday(-1) });
  await api.createTask(onTrack.id, { title: unique("E2E next"), dueOn: dayFromToday(3) });
  await api.createTask(onTrack.id, { title: unique("E2E put away"), status: "archived", dueOn: dayFromToday(-2) });

  await page.goto("/roadmap");
  const roadmap = page.getByRole("figure", { name: "Roadmap" });
  const row = (name: string) =>
    roadmap.getByRole("listitem").filter({ has: page.getByRole("button", { name, exact: true }) });
  await expect(row(late.name)).toContainText("Late");
  await expect(row(atRisk.name)).toContainText("At risk");
  await expect(row(done.name)).toContainText("Done");
  // Progress is done tasks out of all of them, archived ones included, with the archived ones counted beside it
  // (docs/architecture.md).
  await expect(row(done.name)).toContainText("50% · 1 archived");
  await expect(row(late.name)).not.toContainText("archived");
  await expect(row(onTrack.name)).toContainText("On track");
  // The bar spans the project's own period.
  await expect(
    row(late.name).getByRole("button", { name: `${late.name}: ${dayFromToday(-30)} – ${dayFromToday(-1)}` }),
  ).toBeVisible();

  // Finishing the overdue task takes the project out of "at risk".
  await api.updateTask(overdue.id, { status: "done" });
  await page.reload();
  await expect(row(atRisk.name)).toContainText("Done");
  // A project row expands to its scheduled tasks.
  await expect(row(overdue.title)).toHaveCount(0);
  await row(atRisk.name).getByRole("button", { name: atRisk.name, exact: true }).click();
  await expect(row(overdue.title)).toBeVisible();
});

test("the phone Gantt draws only the rows near the screen as the page scrolls", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E phone Gantt") });
  const count = 80;
  const titles = Array.from({ length: count }, (_, index) => unique(`E2E row ${String(index).padStart(2, "0")}`));
  for (let index = 0; index < count; index += 10)
    await Promise.all(
      titles.slice(index, index + 10).map((title, offset) =>
        api.createTask(project.id, {
          title,
          startsOn: dayFromToday(index + offset),
          dueOn: dayFromToday(index + offset),
        }),
      ),
    );
  await page.setViewportSize({ width: 390, height: 844 });
  await app.openProject(project, "gantt");
  const chart = page.getByRole("figure", { name: "Gantt chart" });
  const rows = chart.getByRole("listitem");
  const row = (title: string) => rows.filter({ has: page.getByRole("button", { name: new RegExp(title) }) });

  await expect(row(titles[0] as string)).toBeVisible();
  await expect(rows.first()).toHaveAttribute("aria-setsize", String(count));
  expect(await rows.count()).toBeLessThan(count);
  await expect(row(titles[count - 1] as string)).toHaveCount(0);
  // The fixed heights the windowing counts on match the drawn rows (a dated task is 65px).
  expect((await rows.first().boundingBox())?.height).toBe(65);

  // At the bottom of the page the last rows are drawn, in their places, and the first ones are not.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(row(titles[count - 1] as string)).toBeVisible();
  await expect(row(titles[count - 1] as string)).toHaveAttribute("aria-posinset", String(count));
  await expect(row(titles[0] as string)).toHaveCount(0);
  await expect(row(titles[count - 1] as string)).toBeInViewport();

  // An undated row is 60px.
  const someday = await api.createTask(project.id, { title: unique("E2E someday") });
  await page.reload();
  await page.getByRole("checkbox", { name: "Show unscheduled" }).check();
  // Scrolled once the undated row is in the list: before, the page is not yet its full height.
  await expect(rows.first()).toHaveAttribute("aria-setsize", String(count + 1));
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(row(someday.title)).toBeInViewport();
  expect((await row(someday.title).boundingBox())?.height).toBe(60);
});
