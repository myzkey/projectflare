import type { Page } from "@playwright/test";
import type { Api, Project } from "./support/api";
import { expect, test } from "./support/fixtures";

type WikiPageJson = { id: string; title: string; slug: string; parentPageId: string | null; revision: number };

/** A slug for a title made by `unique`. */
const slugOf = (title: string) => title.toLowerCase().replaceAll(" ", "-");

/** A project of the test's own, so its wiki holds only the test's pages. */
async function wikiProject(api: Api, unique: (prefix: string) => string) {
  return api.createProject({ name: unique("E2E Wiki tree") });
}

async function createPage(api: Api, project: Project, title: string, extra: Record<string, unknown> = {}) {
  return (await api.createWikiPage(project.id, { title, slug: slugOf(title), ...extra })) as unknown as WikiPageJson;
}

function getPage(api: Api, pageId: string) {
  return api.get<WikiPageJson>(`/api/wiki/${pageId}`);
}

/** Opens a wiki page for reading and waits for its heading. */
async function openWikiPage(page: Page, project: Project, wikiPage: { id: string; title: string }) {
  await page.goto(`/projects/${project.slug}/wiki?wiki=${wikiPage.id}`);
  await expect(page.getByRole("heading", { name: wikiPage.title, exact: true })).toBeVisible();
}

/**
 * Opens the open page's editor once its code has loaded: until then a stand-in shows the same fields, and what is
 * typed into the slug there is lost when the editor replaces it (see the fixme test below).
 */
async function openEditor(page: Page) {
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
}

const pageList = (page: Page) => page.getByRole("navigation", { name: "Pages", exact: true });

test("adds child pages under a page from the page list", async ({ page, api, unique }) => {
  const project = await wikiProject(api, unique);
  const parent = await createPage(api, project, unique("Parent"));
  const first = unique("Child one");
  const second = unique("Child two");
  await openWikiPage(page, project, parent);

  for (const title of [first, second]) {
    await pageList(page)
      .getByRole("button", { name: `Add a page under ${parent.title}` })
      .click();
    await page.getByLabel("Page title").fill(title);
    await page.getByLabel("Markdown body").fill(`Written under ${parent.title}.`);
    await page.getByRole("button", { name: "Save page" }).click();
    // The new page opens, with where it is in the wiki above its title.
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Page location" })).toContainText(parent.title);
  }

  // The parent folds its children away, and they are saved under it.
  const toggle = pageList(page).getByRole("button", { name: `Pages under ${parent.title}` });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.reload();
  await expect(pageList(page).getByRole("button", { name: first, exact: true })).toBeVisible();
  await toggle.click();
  await expect(pageList(page).getByRole("button", { name: first, exact: true })).toHaveCount(0);
  await expect(pageList(page).getByRole("button", { name: second, exact: true })).toHaveCount(0);
  const pages = await api.get<WikiPageJson[]>(`/api/projects/${project.id}/wiki?fields=summary`);
  const children = pages.filter((item) => item.parentPageId === parent.id).map((item) => item.title);
  expect(children.sort()).toEqual([first, second].sort());
});

test("moves a page under another by dragging it, and never under its own child", async ({
  page,
  api,
  request,
  unique,
}) => {
  const project = await wikiProject(api, unique);
  const target = await createPage(api, project, unique("Target"));
  const moving = await createPage(api, project, unique("Moving"));
  const child = await createPage(api, project, unique("Child"), { parentPageId: moving.id });
  await openWikiPage(page, project, moving);
  const list = pageList(page);

  // Dropped on the middle of another page, it goes under that page, with its own child.
  await list
    .getByRole("listitem")
    .filter({ hasText: moving.title })
    .dragTo(list.getByRole("listitem").filter({ hasText: target.title }));
  await expect(page.getByRole("navigation", { name: "Page location" })).toContainText(target.title);
  await expect.poll(async () => (await getPage(api, moving.id)).parentPageId).toBe(target.id);
  expect((await getPage(api, child.id)).parentPageId).toBe(moving.id);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Page location" })).toContainText(target.title);

  // A page cannot go under its own child: the page list does not take the drop…
  await list
    .getByRole("listitem")
    .filter({ hasText: target.title })
    .first()
    .dragTo(list.getByRole("listitem").filter({ hasText: child.title }));
  await expect(page.getByRole("navigation", { name: "Page location" })).toContainText(target.title);
  expect((await getPage(api, target.id)).parentPageId).toBeNull();

  // …the editor does not offer it (nor the page itself)…
  await openWikiPage(page, project, moving);
  await openEditor(page);
  await page.getByText("Advanced settings").click();
  const parentSelect = page.getByLabel("Parent page");
  await expect(parentSelect).toHaveValue(target.id);
  await expect(parentSelect.getByRole("option", { name: target.title })).toBeAttached();
  await expect(parentSelect.getByRole("option", { name: child.title })).toHaveCount(0);
  await expect(parentSelect.getByRole("option", { name: moving.title })).toHaveCount(0);

  // …and the server refuses it.
  const refused = await request.patch(`/api/wiki/${moving.id}/parent`, { data: { parentPageId: child.id } });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).toContain("wiki_parent_loop");
  expect((await getPage(api, moving.id)).parentPageId).toBe(target.id);
});

test("renames a page and changes its slug under Advanced settings", async ({ page, api, unique }) => {
  const project = await wikiProject(api, unique);
  const original = await createPage(api, project, unique("Old name"), { bodyMarkdown: "Kept across the rename." });
  const renamed = unique("New name");
  const slug = slugOf(unique("new-slug"));
  await openWikiPage(page, project, original);

  await openEditor(page);
  await page.getByLabel("Page title").fill(renamed);
  await page.getByText("Advanced settings").click();
  await expect(page.getByLabel("slug", { exact: true })).toHaveValue(original.slug);
  await page.getByLabel("slug", { exact: true }).fill(slug);
  await page.getByRole("button", { name: "Save page" }).click();

  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  await expect(pageList(page).getByRole("button", { name: renamed, exact: true })).toBeVisible();
  await expect(pageList(page).getByRole("button", { name: original.title, exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: renamed, exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Kept across the rename.");
  const saved = await getPage(api, original.id);
  expect(saved).toMatchObject({ title: renamed, slug });
});

test("refuses a slug another page of the wiki has", async ({ page, api, app, unique }) => {
  const project = await wikiProject(api, unique);
  const taken = await createPage(api, project, unique("Has the slug"));
  const editing = await createPage(api, project, unique("Wants the slug"));
  await openWikiPage(page, project, editing);

  await openEditor(page);
  await page.getByText("Advanced settings").click();
  await page.getByLabel("slug", { exact: true }).fill(taken.slug);
  await page.getByRole("button", { name: "Save page" }).click();

  await app.expectToast("Another page in this wiki uses this slug.");
  // The edit stays open, and nothing was saved.
  await expect(page.getByLabel("slug", { exact: true })).toHaveValue(taken.slug);
  expect((await getPage(api, editing.id)).slug).toBe(editing.slug);
});

test("lists a page's revisions and shows what one changed", async ({ page, api, unique }) => {
  const project = await wikiProject(api, unique);
  const wikiPage = await createPage(api, project, unique("Revised"), { bodyMarkdown: "First draft line." });
  await api.patch(`/api/wiki/${wikiPage.id}`, { bodyMarkdown: "First draft line.\n\nSecond draft line." });
  await api.patch(`/api/wiki/${wikiPage.id}`, { bodyMarkdown: "Third draft line." });
  await openWikiPage(page, project, wikiPage);

  await page.getByRole("button", { name: "History 3" }).click();
  const dialog = page.getByRole("dialog");
  const revisions = dialog.getByRole("feed", { name: "Revisions" });
  await expect(revisions.getByRole("article")).toHaveCount(3);
  // Newest first; the newest is the page as it is, so only earlier versions can be put back.
  const versionTwo = revisions.getByRole("article").filter({ hasText: "Version 2" });
  await expect(revisions.getByRole("article").first()).toContainText("Version 3");
  await expect(
    revisions.getByRole("article").first().getByRole("button", { name: "Restore this version" }),
  ).toHaveCount(0);
  await expect(versionTwo.getByRole("button", { name: "Restore this version" })).toBeVisible();

  // Opening a version shows what it changed from the one before.
  await versionTwo.getByRole("button", { name: "Changes" }).click();
  const diff = versionTwo.getByLabel("Changes from the previous version");
  await expect(diff).toContainText("Second draft line.");
  await versionTwo.getByRole("button", { name: "Changes" }).click();
  await expect(diff).toHaveCount(0);
});

test("restores an older revision as a new version", async ({ page, app, api, unique }) => {
  const project = await wikiProject(api, unique);
  const wikiPage = await createPage(api, project, unique("Restored"), { bodyMarkdown: "The original text." });
  await api.patch(`/api/wiki/${wikiPage.id}`, { bodyMarkdown: "A later rewrite." });
  await openWikiPage(page, project, wikiPage);
  await expect(page.getByRole("main")).toContainText("A later rewrite.");

  await page.getByRole("button", { name: "History 2" }).click();
  const revisions = page.getByRole("feed", { name: "Revisions" });
  page.once("dialog", (dialog) => void dialog.accept());
  await revisions
    .getByRole("article")
    .filter({ hasText: "Version 1" })
    .getByRole("button", { name: "Restore this version" })
    .click();
  await app.expectToast("Version restored.");
  // Restoring adds a version on top; the history is kept.
  await expect(revisions.getByRole("article")).toHaveCount(3);
  await page.getByRole("dialog").getByRole("button", { name: "Dismiss" }).click();

  await expect(page.getByRole("main")).toContainText("The original text.");
  await expect(page.getByRole("main")).not.toContainText("A later rewrite.");
  await expect(page.getByRole("button", { name: "History 3" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main")).toContainText("The original text.");
});

test("shows the differences when someone saved the page while it was being edited", async ({ page, api, unique }) => {
  const project = await wikiProject(api, unique);
  const wikiPage = await createPage(api, project, unique("Contested"), { bodyMarkdown: "Shared starting text." });
  await openWikiPage(page, project, wikiPage);
  await openEditor(page);
  const editor = page.getByLabel("Markdown body");
  await expect(editor).toContainText("Shared starting text.");

  // Someone else saves while the editor is open.
  await api.patch(`/api/wiki/${wikiPage.id}`, { bodyMarkdown: "Their saved text.", expectedRevision: 1 });
  await editor.fill("My unsaved text.");
  await page.getByRole("button", { name: "Save page" }).click();

  const conflict = page.getByRole("dialog", { name: "Someone saved first" });
  await expect(conflict).toBeVisible();
  const diff = conflict.getByLabel("Latest version → your edit");
  await expect(diff).toContainText("Their saved text.");
  await expect(diff).toContainText("My unsaved text.");
  // Their version was not overwritten.
  expect((await getPage(api, wikiPage.id)).revision).toBe(2);

  // Loading theirs puts it in the editor; saving mine on top of it then goes through.
  await conflict.getByRole("button", { name: "Load the latest version" }).click();
  await expect(conflict).toBeHidden();
  await expect(editor).toContainText("Their saved text.");
  await editor.fill("My text, written on theirs.");
  await page.getByRole("button", { name: "Save page" }).click();
  await expect(page.getByLabel("Markdown body")).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("My text, written on theirs.");
  expect((await getPage(api, wikiPage.id)).revision).toBe(3);
});

// Bug: until the editor's code has loaded, WikiPageForm's fields are drawn by LazyMarkdownEditor's stand-in
// (packages/ui/src/markdown-editor/lazy-markdown-editor.tsx, EditorFallback renders `header`); when the editor
// arrives it draws `header` again in another place, so the uncontrolled slug and parent fields go back to their
// saved values and "Advanced settings" closes. On a slow connection what was typed there is lost.
test.fixme("keeps a slug typed before the editor has loaded", async ({ page, api, unique }) => {
  const project = await wikiProject(api, unique);
  const wikiPage = await createPage(api, project, unique("Slow editor"));
  const slug = slugOf(unique("typed-early"));
  // Holds the editor's code back until the slug has been typed.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/assets\/markdown-editor-[^/]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await openWikiPage(page, project, wikiPage);

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByText("Advanced settings").click();
  await page.getByLabel("slug", { exact: true }).fill(slug);
  release();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await expect(page.getByLabel("slug", { exact: true })).toHaveValue(slug);
});
