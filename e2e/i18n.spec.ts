import { expect, test } from "./support/fixtures";

test("switches locale to Japanese and Arabic RTL", async ({ page, projectPage: _project }) => {
  // The language is in the personal settings, opened from the signed-in card in the sidebar.
  await page.getByRole("button", { name: "Personal settings" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.getByLabel("Language").selectOption("ja");

  // The page and the app's navigation change language at once.
  await expect(page.getByRole("heading", { name: "個人設定", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "アプリのメニュー" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");

  await page.getByLabel("言語").selectOption("ar");

  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});
