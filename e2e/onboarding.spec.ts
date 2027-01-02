import { demoWorkspaceId } from "./support/api";
import { e2ePostgres } from "../scripts/e2e/postgres.ts";
import { expect, test } from "./support/fixtures";

/**
 * The first owner's walk-through of an installation nobody has set up (the `fresh` project of playwright.config.ts: a
 * server of its own, where the global setup has not completed the onboarding). It can be done once, so this is the
 * only test there, and it leaves that instance renamed and without its sample project.
 */
test.skip(
  e2ePostgres,
  "A new PostgreSQL installation has no sample project (only D1's first migration makes one), so the walk-through has no step that removes it.",
);

test("the first owner names the organization, removes the sample, makes a project and invites someone", async ({
  page,
  api,
  unique,
}) => {
  const organization = unique("E2E Acme");
  const ownerName = unique("E2E Owner");
  const projectName = unique("E2E First");
  const email = `${unique("e2e-teammate").replace(" ", "-")}@example.com`;
  const state = () => api.get<{ onboarded: boolean; sampleProjectId: string | null }>(onboardingPath);
  const onboardingPath = `/api/workspaces/${demoWorkspaceId}/onboarding`;
  expect(await state()).toMatchObject({ onboarded: false, sampleProjectId: "prj_launch" });

  // Any address opens the walk-through until it is finished.
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Welcome to ProjectFlare" })).toBeVisible();
  await expect(page.getByText("Step 1 of 4")).toBeVisible();
  // The organization still has the name it was installed with, which is not offered as its name.
  await expect(page.getByLabel("Organization name")).toHaveValue("");
  await page.getByLabel("Organization name").fill(organization);
  await page.getByLabel("Your display name").fill(ownerName);
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByRole("heading", { name: "The sample project" })).toBeVisible();
  await expect(page.getByText("“Cloudflare Native MVP” has example tasks")).toBeVisible();
  await page.getByText("Remove it and start empty").click();
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByRole("heading", { name: "Create your first project" })).toBeVisible();
  await expect(page.getByText("Step 3 of 4")).toBeVisible();
  await page.getByLabel("Project name").fill(projectName);
  await page.getByRole("button", { name: "Next" }).click();

  await expect(page.getByRole("heading", { name: "Invite your team" })).toBeVisible();
  await page.getByLabel("Email address to invite").fill(email);
  // An address typed and not sent holds the last step back.
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByText("The address you typed has not been invited yet.")).toBeVisible();
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invited (1): ${email}`)).toBeVisible();
  await page.getByRole("button", { name: "Get started" }).click();

  // The app opens on the project made on the way, under the new names.
  await expect(page.getByRole("heading", { name: projectName })).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/e2e-first-[0-9a-f]+$/);
  expect(await state()).toMatchObject({ onboarded: true, sampleProjectId: null });
  const projects = await api.get<{ id: string; name: string }[]>(`/api/workspaces/${demoWorkspaceId}/projects`);
  expect(projects.map((project) => project.name)).toEqual([projectName]);
  expect(await api.get<{ name: string }>("/api/me")).toMatchObject({ name: ownerName });
  const invitations = await api.get<{ email: string; projectName: string | null }[]>(
    `/api/workspaces/${demoWorkspaceId}/invitations`,
  );
  expect(invitations.find((invitation) => invitation.email === email)).toMatchObject({ projectName });

  // And stays open: the walk-through does not come back.
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Welcome to ProjectFlare" })).toHaveCount(0);
  await expect(page.getByLabel("Organization name")).toHaveValue(organization);
});
