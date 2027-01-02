import { expect, test } from "./support/fixtures";

test("creates a generic webhook endpoint and a Slack channel", async ({ page, app, api, unique }) => {
  const endpointName = unique("E2E intake");
  const channelName = unique("E2E Slack");
  // A project of its own: the channel would otherwise be sent every change other tests make to the demo project.
  const project = await api.createProject({ name: unique("E2E integrations") });
  await app.openProject(project);

  // Integrations are a tab of the project's settings.
  await app.nav("Settings").click();
  await page.getByRole("button", { name: "Integrations", exact: true }).click();
  await page.getByRole("button", { name: "Webhooks", exact: true }).click();
  await page.getByLabel("Endpoint name").fill(endpointName);
  await page.getByLabel("Source").fill("playwright");
  await page.getByRole("button", { name: "Create endpoint" }).click();

  await expect(page.getByRole("list", { name: "Endpoints" }).getByText(endpointName)).toBeVisible();
  // The token is given once, so it stays on the page (not in a notice that goes by itself) until it is dismissed.
  await expect(page.getByText(`New token: ${endpointName}`)).toBeVisible();
  await expect(page.getByText("this token is not shown again")).toBeVisible();
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await app.expectToast("Copied.");
  const token = await page.evaluate(() => navigator.clipboard.readText());
  expect(token.length).toBeGreaterThan(20);
  // The notice goes, and the token is still there to read.
  await app.toast.getByRole("button", { name: "Dismiss" }).click();
  await expect(app.toast).toBeHidden();
  await expect(page.getByText(token, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByText(token, { exact: true })).toBeHidden();

  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByLabel("Channel name").fill(channelName);
  await page.getByLabel("Target URL").fill("https://hooks.slack.com/services/T000/B000/XXXX");
  await page.getByRole("button", { name: "Add channel" }).click();

  await expect(page.getByText(channelName)).toBeVisible();
  await expect(page.getByRole("list", { name: "Channels" }).getByRole("listitem", { name: channelName })).toContainText(
    "slack",
  );
});

test("a sender posts to a webhook endpoint and the task shows in the project", async ({
  page,
  app,
  api,
  playwright,
  baseURL,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E intake") });
  const endpoint = await api.createWebhookEndpoint(project.id, { name: unique("E2E alerts"), source: "monitoring" });
  const title = unique("E2E checkout is failing");
  // The sender is another system: it knows the endpoint's URL and token, nothing else.
  const sender = await playwright.request.newContext({ baseURL });
  const send = (token: string, key: string) =>
    sender.post(`/api/webhooks/generic/${endpoint.id}`, {
      headers: { authorization: `Bearer ${token}`, "idempotency-key": key },
      data: { title, description: "From the monitor", priority: "urgent", dueDate: "2027-03-04" },
    });

  const refused = await send("pfl_not-the-token", "e2e-1");
  expect(refused.status()).toBe(401);
  const accepted = await send(endpoint.token, "e2e-1");
  expect(accepted.status()).toBe(202);
  expect(await accepted.json()).toMatchObject({ accepted: true, duplicate: false, task: { title } });
  // Sent again with the same key, it is the same task, not a second one.
  const again = await send(endpoint.token, "e2e-1");
  expect(await again.json()).toMatchObject({ accepted: true, duplicate: true });
  await sender.dispose();

  await app.openProject(project, "tasks");
  const row = page.getByRole("main").getByRole("link", { name: title });
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("From the monitor");
  await expect(page.getByLabel("Priority")).toHaveValue("urgent");
  await expect(page.getByRole("button", { name: "Due", exact: true })).toContainText("Mar 4");
  // No person made it: the activity names the webhook, not an unknown user.
  const activity = page.getByRole("region", { name: "Activity" });
  await expect(activity).toContainText("Webhook created the task");
  await expect(activity).not.toContainText("Unknown user");
});
