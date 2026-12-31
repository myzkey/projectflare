import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

/**
 * The browser's back, forward and reload (#296), end to end: each brings back what the page showed, from its address
 * (a search, a settings tab, a wiki page) and not from what the app last held. Back undoes a step the reader took
 * (a task opened, a tab, a page, a form), and not what saving shows after a form.
 */

const path = (page: Page) => {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
};

test("a search, the task opened from it and back again survive back, forward and reload", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E history tasks") });
  const word = unique("Findme").replace(" ", "");
  const found = await api.createTask(project.id, { title: `${word} found` });
  const other = await api.createTask(project.id, { title: unique("E2E not found") });

  await app.gotoProjectPage(project, "tasks");
  const search = page.getByRole("searchbox", { name: "Search tasks" });
  await search.fill(word);
  await expect(page.getByRole("link", { name: other.title })).toBeHidden();
  await expect(page).toHaveURL(/\?q=/);
  await page.getByRole("link", { name: found.title }).click();
  const heading = page.getByRole("heading", { name: found.title, exact: true });
  await expect(heading).toBeVisible();

  await page.goBack();
  await expect(search).toHaveValue(word);
  await expect(page.getByRole("link", { name: found.title })).toBeVisible();
  await expect(page.getByRole("link", { name: other.title })).toBeHidden();
  await page.goForward();
  await expect(heading).toBeVisible();
  await page.goBack();
  await page.reload();
  await expect(search).toHaveValue(word);
  await expect(page.getByRole("link", { name: found.title })).toBeVisible();
  await expect(page.getByRole("link", { name: other.title })).toBeHidden();
});

test("the settings' tabs are steps of back and forward, and a reload keeps the tab", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E history settings") });
  await app.gotoProjectPage(project, "settings");
  const tab = (name: string) => page.getByRole("button", { name, exact: true });
  await tab("Statuses").click();
  await expect(tab("Statuses")).toHaveAttribute("aria-current", "true");
  await tab("Members").click();
  await expect(tab("Members")).toHaveAttribute("aria-current", "true");

  await page.goBack();
  await expect(page).toHaveURL(/tab=statuses/);
  await expect(tab("Statuses")).toHaveAttribute("aria-current", "true");
  await page.goForward();
  await expect(tab("Members")).toHaveAttribute("aria-current", "true");
  await page.reload();
  await expect(tab("Members")).toHaveAttribute("aria-current", "true");
});

test("wiki pages opened one after another, and a page's form, are steps of back; saving is not", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E history wiki") });
  const first = await api.createWikiPage(project.id, {
    title: unique("E2E first page"),
    slug: unique("e2e-first").replace(" ", "-"),
    bodyMarkdown: "The first page's body",
  });
  const second = await api.createWikiPage(project.id, {
    title: unique("E2E second page"),
    slug: unique("e2e-second").replace(" ", "-"),
    bodyMarkdown: "The second page's body",
  });
  const firstBody = page.getByText("The first page's body");
  const secondBody = page.getByText("The second page's body");

  await app.gotoProjectPage(project, `wiki?wiki=${first.id}`);
  await expect(firstBody).toBeVisible();
  await page.getByRole("button", { name: second.title }).first().click();
  await expect(secondBody).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`wiki=${second.id}`));

  // Back to the page read before, and forward to the one after.
  await page.goBack();
  await expect(firstBody).toBeVisible();
  await expect(secondBody).toBeHidden();
  await page.goForward();
  await expect(secondBody).toBeVisible();

  // Back from the form shows the page; after saving, back does not open the form again.
  const title = page.getByLabel("Page title");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(title).toHaveValue(second.title);
  // The address follows the screen a moment later (nuqs' throttle): back is pressed once it has.
  await expect(page).toHaveURL(/mode=edit/);
  await page.goBack();
  await expect(title).toHaveCount(0);
  await expect(secondBody).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const renamed = unique("E2E second renamed");
  await title.fill(renamed);
  await page.getByRole("button", { name: "Save page" }).click();
  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  await page.goBack();
  await expect(title).toHaveCount(0);
  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  // And a reload reads the page in the address.
  await page.reload();
  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  expect(path(page)).toContain(`wiki=${second.id}`);
});

test("back from another project's board shows the first project's tasks, not the other's", async ({
  page,
  app,
  api,
  unique,
}) => {
  const first = await api.createProject({ name: unique("E2E history first") });
  const second = await api.createProject({ name: unique("E2E history second") });
  const ours = await api.createTask(first.id, { title: unique("E2E first's task") });
  const theirs = await api.createTask(second.id, { title: unique("E2E second's task") });

  await app.gotoProjectPage(first, "board");
  await expect(page.getByText(ours.title)).toBeVisible();
  await app.gotoProjectPage(second, "board");
  await expect(page.getByText(theirs.title)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/projects/${first.slug}/board$`));
  await expect(page.getByText(ours.title)).toBeVisible();
  await expect(page.getByText(theirs.title)).toBeHidden();
  await page.goForward();
  await expect(page.getByText(theirs.title)).toBeVisible();
  await expect(page.getByText(ours.title)).toBeHidden();
});
