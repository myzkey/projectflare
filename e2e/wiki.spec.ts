import { expect, test } from "./support/fixtures";
import { pasteMedia, pngFile } from "./support/media";

test("saves wiki content with attachments and shows its history", async ({
  page,
  app,
  projectPage: _project,
  unique,
}) => {
  const wikiTitle = unique("E2E Wiki");
  const wikiSlug = wikiTitle.toLowerCase().replaceAll(" ", "-");
  const media = page.getByRole("region", { name: "Media" });

  // The wiki opens for reading; new pages and edits use a form.
  await app.nav("Wiki").click();
  await page.getByRole("button", { name: "New page" }).click();
  await page.getByLabel("Page title").fill(wikiTitle);
  // The slug is under "Advanced settings" (left empty, it is made from the title).
  await page.getByText("Advanced settings").click();
  await page.getByLabel("slug", { exact: true }).fill(wikiSlug);
  await page.getByLabel("Markdown body").fill("# E2E Wiki\n\nSaved by Playwright.");
  await page.getByRole("button", { name: "Save page" }).click();

  const article = page.getByRole("region", { name: wikiTitle });
  await expect(article.getByRole("heading", { name: "E2E Wiki", exact: true })).toBeVisible();
  await expect(article).toContainText("Saved by Playwright.");
  await expect(page.getByLabel("Markdown body")).toHaveCount(0);

  // Attaching while editing uploads the file and puts its Markdown into the page.
  await article.getByRole("button", { name: "Edit" }).click();
  await page.locator('form input[type="file"]').setInputFiles(pngFile("wiki-image.png"));
  await expect(page.getByLabel("Markdown body")).toContainText("wiki-image.png");
  await pasteMedia(page, page.getByLabel("Markdown body"), "pasted-wiki.png");
  await expect(page.getByLabel("Markdown body")).toContainText("pasted-wiki.png");
  await page.getByRole("button", { name: "Save page" }).click();

  await expect(media.getByRole("article").filter({ hasText: "wiki-image.png" }).first()).toBeVisible();
  await expect(media.getByRole("article").filter({ hasText: "pasted-wiki.png" }).first()).toBeVisible();
  // Attachments go in after the current block, so the heading stays intact.
  await expect(article.getByRole("heading", { name: "E2E Wiki", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^History/ }).click();
  await expect(page.getByRole("feed", { name: "Revisions" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Dismiss" }).click();
});
