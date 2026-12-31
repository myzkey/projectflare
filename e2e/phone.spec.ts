import { expect, test } from "./support/fixtures";

/**
 * The main flows at a phone's width (#298), end to end: the bottom tabs and the project switcher lead around, the
 * task list's controls open their sheets, and a task is created, opened, edited and commented on, all without the
 * page growing wider than the screen.
 */

const phone = { width: 390, height: 844 };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(phone);
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/** Nothing on the page reaches past the screen's right edge (only what scrolls sideways inside its own box). */
async function expectFits(page: import("@playwright/test").Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBe(0);
}

test("the bottom tabs and the project switcher lead around the app", async ({ page, app, api, unique }) => {
  const first = await api.createProject({ name: unique("E2E phone first") });
  const second = await api.createProject({ name: unique("E2E phone second") });

  await app.gotoProjectPage(first, "tasks");
  const tabs = page.getByRole("navigation", { name: "Main menu" });
  await tabs.getByRole("button", { name: "My tasks" }).click();
  await expect(page).toHaveURL(/\/my-tasks$/);
  await expectFits(page);
  await tabs.getByRole("button", { name: /^Inbox/ }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expectFits(page);
  await tabs.getByRole("button", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expectFits(page);

  // A project, then another from the switcher in its header.
  await page.getByRole("button", { name: new RegExp(first.name) }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${first.slug}`));
  await page.getByRole("button", { name: "Switch project" }).click();
  const switcher = page.getByRole("dialog", { name: "Switch project" });
  await switcher.getByRole("button", { name: new RegExp(second.name) }).click();
  await expect(switcher).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/projects/${second.slug}`));
  // Its pages are tabs along the header.
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${second.slug}/board$`));
  await expectFits(page);

  // Search opens the command palette.
  await tabs.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("dialog").getByRole("combobox")).toBeVisible();
});

test("a task is created, found by its sorting, opened, edited and commented on", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E phone tasks") });
  await api.createTask(project.id, { title: `Zz ${unique("E2E last by title")}` });
  const title = `Aa ${unique("E2E made on a phone")}`;

  await app.gotoProjectPage(project, "tasks");
  await expectFits(page);
  // The sort is a button whose text gives way to its icon on a phone: named either way.
  const sort = page.getByRole("button", { name: "Sort: Default" });
  await expect(sort).toBeVisible();
  const box = await sort.boundingBox();
  expect(box?.height).toBe(44);
  // Its text is shown whole or not at all, never cut down to a letter.
  const textShown = await sort.evaluate((button) => {
    const text = [...button.querySelectorAll("span")].find((span) => span.textContent === "Sort: Default");
    if (!text) return "missing";
    const outer = button.getBoundingClientRect();
    const inner = text.getBoundingClientRect();
    if (inner.top >= outer.bottom - 0.5) return "none";
    return inner.right <= outer.right + 0.5 && text.scrollWidth <= text.clientWidth ? "whole" : "cut";
  });
  expect(["whole", "none"]).toContain(textShown);

  // Created from the header's "+".
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expectFits(page);

  // Sorted by title in the sort sheet: it comes first.
  await app.gotoProjectPage(project, "tasks");
  await sort.click();
  const sheet = page.getByRole("dialog", { name: "Sort" });
  // Over everything on the page: the rows after the toolbar and the bottom tabs do not show through it.
  await expect
    .poll(() =>
      sheet.evaluate((panel) => {
        const box = panel.getBoundingClientRect();
        const points = [0.1, 0.5, 0.9].flatMap((y) =>
          [0.1, 0.5, 0.9].map((x) => [box.left + box.width * x, box.top + box.height * y]),
        );
        return points.every(([x, y]) => panel.contains(document.elementFromPoint(x as number, y as number)));
      }),
    )
    .toBe(true);
  // The radios are drawn as their labels.
  await sheet.getByText("Title", { exact: true }).click();
  await expect(sheet.getByRole("radio", { name: "Title" })).toBeChecked();
  await expect(page).toHaveURL(/sort=title/);
  await sheet.getByRole("button", { name: /^Show/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Sort: Title" })).toBeVisible();
  const rows = page.getByRole("link").filter({ hasText: /E2E (made on a phone|last by title)/ });
  await expect(rows.first()).toHaveText(new RegExp(title));

  // Opened, edited, commented on.
  await rows.first().click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const renamed = `${title} edited`;
  await page.getByLabel("Task title").fill(renamed);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  const comment = unique("E2E written on a phone");
  const write = page.getByRole("textbox", { name: "Write a comment" });
  await write.click();
  await write.pressSequentially(comment);
  await page.getByRole("button", { name: "Send comment" }).click();
  await expect(
    page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: comment }),
  ).toBeVisible();
  await expect(write).toHaveText("");
  await expectFits(page);
});
