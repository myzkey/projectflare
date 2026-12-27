import { expect, test } from "./support/fixtures";
import { dayFromToday, myUserId } from "./support/projects";
import { savesFinished } from "./support/app";

test("lists my open tasks across projects, without done, archived or other people's", async ({ page, api, unique }) => {
  const me = await myUserId(api);
  const first = await api.createProject({ name: unique("E2E Mine A") });
  const second = await api.createProject({ name: unique("E2E Mine B") });
  const tanaka = await api.addMember(first.id, "tanaka@example.com");
  const mineA = await api.createTask(first.id, { title: unique("E2E mine A"), assigneeUserId: me });
  const mineB = await api.createTask(second.id, {
    title: unique("E2E mine B"),
    status: "in_progress",
    assigneeUserId: me,
  });
  const done = await api.createTask(first.id, { title: unique("E2E my done"), status: "done", assigneeUserId: me });
  const archived = await api.createTask(second.id, {
    title: unique("E2E my archived"),
    status: "archived",
    assigneeUserId: me,
  });
  const unassigned = await api.createTask(first.id, { title: unique("E2E nobody's") });
  const theirs = await api.createTask(first.id, { title: unique("E2E Tanaka's"), assigneeUserId: tanaka.userId });
  const main = page.getByRole("main");
  const group = (name: string) => main.getByRole("region", { name: new RegExp(`^${name} \\d+$`) });
  const row = (title: string) => main.getByRole("row").filter({ hasText: title });

  // Grouped by project, each project's group has only its own tasks.
  await page.goto("/my-tasks?group=project");
  await expect(main.getByRole("group", { name: "Status" }).getByRole("button", { name: "Open" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(group(first.name).getByRole("row").filter({ hasText: mineA.title })).toBeVisible();
  await expect(group(second.name).getByRole("row").filter({ hasText: mineB.title })).toBeVisible();
  await expect(group(first.name)).toHaveAccessibleName(`${first.name} 1`);
  await expect(group(second.name)).toHaveAccessibleName(`${second.name} 1`);
  await expect(row(done.title)).toHaveCount(0);
  await expect(row(archived.title)).toHaveCount(0);
  await expect(row(unassigned.title)).toHaveCount(0);
  await expect(row(theirs.title)).toHaveCount(0);

  // "All" brings the done task back; it is still only mine.
  await main.getByRole("group", { name: "Status" }).getByRole("button", { name: "All" }).click();
  await expect(row(done.title)).toBeVisible();
  await expect(row(unassigned.title)).toHaveCount(0);

  // Anyone's tasks include the others (in one project: the whole demo organization may have too many to list).
  await main.getByRole("combobox", { name: "Project" }).selectOption({ label: first.name });
  await main.getByRole("combobox", { name: "Assignee" }).selectOption({ label: "Anyone" });
  await expect(row(unassigned.title)).toBeVisible();
  await expect(row(theirs.title)).toBeVisible();
});

test("marking a task done takes it off my open tasks", async ({ page, api, unique }) => {
  const me = await myUserId(api);
  const project = await api.createProject({ name: unique("E2E Complete") });
  const overdue = await api.createTask(project.id, {
    title: unique("E2E overdue mine"),
    dueOn: dayFromToday(-2),
    assigneeUserId: me,
  });
  const later = await api.createTask(project.id, {
    title: unique("E2E later mine"),
    dueOn: dayFromToday(40),
    assigneeUserId: me,
  });
  const main = page.getByRole("main");

  // One project, grouped by due date.
  await page.goto("/my-tasks");
  await main.getByRole("combobox", { name: "Project" }).selectOption({ label: project.name });
  const overdueGroup = main.getByRole("region", { name: /^Overdue \d+$/ });
  await expect(overdueGroup).toHaveAccessibleName("Overdue 1");
  await expect(overdueGroup.getByRole("row").filter({ hasText: overdue.title })).toBeVisible();
  await expect(
    main
      .getByRole("region", { name: /^Later \d+$/ })
      .getByRole("row")
      .filter({ hasText: later.title }),
  ).toBeVisible();

  await main.getByRole("checkbox", { name: `Mark done: ${overdue.title}` }).check();
  await expect.poll(async () => (await api.get<{ status: string }>(`/api/tasks/${overdue.id}`)).status).toBe("done");
  await savesFinished(page);
  await page.reload();
  await expect(main.getByRole("row").filter({ hasText: later.title })).toBeVisible();
  await expect(main.getByRole("row").filter({ hasText: overdue.title })).toHaveCount(0);
  await expect(overdueGroup).toHaveCount(0);
});
