import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./support/people";
import { savesFinished } from "./support/app";

test("changes the display name, up to 80 characters", async ({ page, people, unique }) => {
  // Someone new: your own name ("local") is what other tests pick assignees by.
  const person = await people.create();
  const name = unique("Renamed");
  const longName = `${name} ${"x".repeat(80)}`;
  await person.actAs(page);
  await page.goto("/account");
  const field = page.getByLabel("Display name");
  await expect(field).toHaveValue(person.name);

  // The field takes at most 80 characters.
  await field.fill(longName);
  await expect(field).toHaveValue(longName.slice(0, 80));
  await field.fill(name);
  await page.getByRole("form", { name: "Profile" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Personal settings" })).toContainText(name);

  await savesFinished(page);
  await page.reload();
  await expect(field).toHaveValue(name);
  // The server refuses a longer name too.
  const refused = await person.request.patch("/api/me", { data: { name: longName } });
  expect(refused.status()).toBe(400);
  expect(await refused.json()).toMatchObject({ error: "invalid_name" });
});

test("offers every language but Pseudo and keeps the choice after a reload", async ({ page }) => {
  await page.goto("/account");
  const language = page.getByLabel("Language");
  await expect(language.getByRole("option", { name: "日本語" })).toBeAttached();
  await expect(language.getByRole("option", { name: "Deutsch" })).toBeAttached();
  await expect(language.getByRole("option", { name: "Pseudo" })).toHaveCount(0);

  await language.selectOption("de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await savesFinished(page);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByLabel("Sprache")).toHaveValue("de");
});

/** Lists the MCP tools with `token`: the status, 200 while the token is valid. */
async function mcpToolsStatus(request: APIRequestContext, token: string) {
  const response = await request.post("/mcp", {
    headers: { authorization: `Bearer ${token}` },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  return response.status();
}

test("creates an API token, shown once, that works on the MCP endpoint until it is revoked", async ({
  page,
  request,
  unique,
}) => {
  const tokenName = unique("E2E token");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/account");
  const tokens = page.getByRole("list", { name: "API tokens (Remote MCP)" });

  await page.getByRole("button", { name: "Create token" }).click();
  const form = page.getByRole("form", { name: "Create token" });
  await form.getByLabel("Name").fill(tokenName);
  await form.getByRole("button", { name: "Create token" }).click();
  const shown = page.getByRole("textbox", { name: "New token" });
  await expect(shown).toHaveValue(/^pft_/);
  const token = await shown.inputValue();
  const row = tokens.getByRole("listitem").filter({ hasText: tokenName });
  await expect(row).toContainText(`${token.slice(0, 8)}`);
  await expect(row).toContainText("Never used");

  expect(await mcpToolsStatus(request, token)).toBe(200);

  // Shown once: after "Done" (or a reload) only its start is left.
  await page.getByRole("button", { name: "Done" }).click();
  await expect(shown).toBeHidden();
  await savesFinished(page);
  await page.reload();
  await expect(row).toBeVisible();
  await expect(page.getByText(token)).toHaveCount(0);
  await expect(row).toContainText(/Last used/);

  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Token revoked.")).toBeVisible();
  await expect(row).toContainText("Revoked");
  await expect(row.getByRole("button", { name: "Revoke" })).toHaveCount(0);
  expect(await mcpToolsStatus(request, token)).toBe(401);
});
