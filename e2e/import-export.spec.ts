import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import type { Project } from "./support/api";
import { pngFile } from "./support/media";
import { expect, test } from "./support/people";
import { openTask } from "./support/task-detail";
import { storedZipEntries } from "./support/zip";

/**
 * Import and export (#309), end to end: the export ZIP holds what the project holds, each file as its manifest lists
 * it; the project's own tasks.csv imports into another project with every field it carries, and back into the same
 * one as "already here"; a file that cannot be imported says why.
 */

/** The export ZIP of a project, by file name (with its attachments when `withFiles`). */
async function exportZip(
  page: Page,
  app: { gotoProjectPage(project: Project, path: string): Promise<void> },
  project: Project,
  withFiles = false,
) {
  await app.gotoProjectPage(project, "settings?tab=export");
  await expect(page.getByRole("button", { name: "Download ZIP" })).toBeVisible();
  if (withFiles) await page.getByRole("checkbox", { name: "Include attachments" }).check();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  return storedZipEntries(await readFile(await (await downloading).path()));
}

/** Chooses `csv` on the import tab of the project open there. */
async function chooseCsv(page: Page, name: string, csv: Buffer | string) {
  await page
    .getByLabel("Choose a CSV file")
    .and(page.locator("input"))
    .setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.isBuffer(csv) ? csv : Buffer.from(csv) });
}

type ApiTask = {
  title: string;
  status: string;
  priority: string;
  assigneeUserId: string | null;
  startsOn: string | null;
  dueOn: string | null;
  categoryId: string | null;
  milestoneId: string | null;
  tags: string[];
  parentTaskId: string | null;
};

test("the export holds what the project holds, every file as its manifest lists it", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E export whole") });
  const task = await api.createTask(project.id, { title: unique("E2E exported"), description: "Kept **whole**" });
  const comment = unique("E2E exported comment");
  await api.post(`/api/tasks/${task.id}/comments`, { body: comment });
  const top = await api.createWikiPage(project.id, { title: "Handbook", slug: "handbook", bodyMarkdown: "# Top" });
  await api.createWikiPage(project.id, {
    title: "Setup",
    slug: "setup",
    bodyMarkdown: "Under it",
    parentPageId: top.id,
  });
  await api.createWikiPage(project.id, { title: "Handbook", slug: "handbook-2", bodyMarkdown: "Same title" });
  await openTask(page, app, project, task);
  await page
    .getByRole("region", { name: "Add" })
    .getByLabel("Attachment")
    .last()
    .setInputFiles(pngFile("exported.png"));
  await expect(
    page.getByRole("region", { name: "Attachments" }).getByRole("article").filter({ hasText: "exported.png" }),
  ).toBeVisible();

  const zip = await exportZip(page, app, project, true);

  // Every file but the manifest is listed in it, with its size and SHA-256.
  const manifest = JSON.parse(zip.get("manifest.json")!.toString("utf8")) as {
    counts: Record<string, number>;
    files: { path: string; bytes: number; sha256: string }[];
  };
  expect(manifest.files.map((file) => file.path).sort()).toEqual(
    [...zip.keys()].filter((name) => name !== "manifest.json").sort(),
  );
  for (const file of manifest.files) {
    const bytes = zip.get(file.path)!;
    expect({ path: file.path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }).toEqual(
      file,
    );
  }
  expect(manifest.counts).toMatchObject({ tasks: 1, comments: 1, wiki_pages: 3, attachments: 1 });
  // The rows as stored, the wiki in its tree, the attachment as uploaded.
  const json = (name: string) => JSON.parse(zip.get(name)!.toString("utf8")) as Record<string, unknown>[];
  expect(json("data/tasks.json")).toEqual([
    expect.objectContaining({ title: task.title, description: "Kept **whole**" }),
  ]);
  expect(json("data/comments.json")).toEqual([expect.objectContaining({ body: comment })]);
  // Two pages named "Handbook" at the top: the folder of the pages under one sits beside that one's own file.
  const wiki = [...zip.entries()].filter(([name]) => name.startsWith("wiki/"));
  expect(wiki.map(([name]) => name).filter((name) => /^wiki\/Handbook(-[^/]+)?\.md$/.test(name))).toHaveLength(2);
  const topFile = wiki.find(([, bytes]) => bytes.toString("utf8") === "# Top")?.[0];
  expect(topFile).toBeDefined();
  expect(zip.get(topFile!.replace(/\.md$/, "/Setup.md"))?.toString("utf8")).toBe("Under it");
  const attachment = [...zip.entries()].find(([name]) => /^attachments\/.+-exported\.png$/.test(name));
  expect(attachment?.[1].equals(pngFile("exported.png").buffer)).toBe(true);
});

test("a project's tasks.csv imports into another project with every field it carries", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const source = await api.createProject({ name: unique("E2E export from") });
  const target = await api.createProject({ name: unique("E2E import into") });
  const person = await people.create();
  for (const project of [source, target]) await api.addMember(project.id, person.email, "editor");
  const category = await api.post<{ id: string }>(`/api/projects/${source.id}/categories`, { name: "Design, UX" });
  const milestone = await api.post<{ id: string }>(`/api/projects/${source.id}/milestones`, { name: 'v1 "beta"' });
  const parent = await api.createTask(source.id, { title: "親タスク" });
  // Titles a spreadsheet would read as formulas, or that need quoting.
  const titles = ["=SUM(A1)", "-dash", "+plus", "@at", 'comma, and "quotes"', "日本語のタイトル"];
  for (const [index, title] of titles.entries()) {
    await api.createTask(source.id, {
      title,
      status: index % 2 ? "review" : "done",
      priority: ["low", "medium", "high", "urgent"][index % 4],
      assigneeUserId: index === 0 ? person.userId : null,
      startsOn: "2026-03-01",
      dueOn: `2026-03-1${index}`,
      categoryId: category.id,
      milestoneId: milestone.id,
      tags: ["a-tag", "タグ"],
      parentTaskId: index === 1 ? parent.id : null,
    });
  }
  const sourceTasks = await api.get<ApiTask[]>(`/api/projects/${source.id}/tasks`);

  const zip = await exportZip(page, app, source);
  const csv = zip.get("tasks.csv")!;
  // Every time in one form: ISO 8601 in UTC.
  const lines = csv
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trim()
    .split("\r\n");
  for (const line of lines.slice(1)) {
    expect(line).toMatch(
      /,\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z,\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z,(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)?$/,
    );
  }

  await app.gotoProjectPage(target, "settings?tab=import");
  await chooseCsv(page, "tasks.csv", csv);
  await expect(page.getByText("tasks.csv (7 rows)")).toBeVisible();
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("7 to import · 0 possible duplicates · 0 already here · 0 errors")).toBeVisible();
  await expect(page.getByText("New categories: Design, UX")).toBeVisible();
  await expect(page.getByText('New milestones: v1 "beta"')).toBeVisible();
  await page.getByRole("button", { name: "Import 7 tasks" }).click();
  await expect(page.getByText("Imported 7 tasks.").last()).toBeVisible();

  const imported = await api.get<ApiTask[]>(`/api/projects/${target.id}/tasks`);
  const [targetCategory] = await api.get<{ id: string; name: string }[]>(`/api/projects/${target.id}/categories`);
  const [targetMilestone] = await api.get<{ id: string; name: string }[]>(`/api/projects/${target.id}/milestones`);
  expect([targetCategory?.name, targetMilestone?.name]).toEqual(["Design, UX", 'v1 "beta"']);
  const comparable = (tasks: ApiTask[], categoryId: string | undefined, milestoneId: string | undefined) =>
    tasks
      .map((task) => ({
        title: task.title,
        status: task.status,
        priority: task.priority,
        assigned: task.assigneeUserId === person.userId,
        startsOn: task.startsOn,
        dueOn: task.dueOn,
        category: task.categoryId === null ? null : task.categoryId === categoryId,
        milestone: task.milestoneId === null ? null : task.milestoneId === milestoneId,
        tags: task.tags,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  expect(comparable(imported, targetCategory?.id, targetMilestone?.id)).toEqual(
    comparable(sourceTasks, category.id, milestone.id),
  );
  // Parents are not imported (docs/csv-import.md, 7).
  expect(imported.every((task) => task.parentTaskId === null)).toBe(true);
});

test("a project's tasks.csv imported back into it finds its tasks already here, and a look-alike a duplicate", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E import back") });
  const kept = await api.createTask(project.id, { title: unique("E2E already here"), dueOn: "2026-05-01" });
  const zip = await exportZip(page, app, project);
  const csv = `${zip.get("tasks.csv")!.toString("utf8")}NEW-1,${kept.title},,,,,2026-05-01\r\n`;

  await app.gotoProjectPage(project, "settings?tab=import");
  await chooseCsv(page, "tasks.csv", csv);
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("0 to import · 1 possible duplicates · 1 already here · 0 errors")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Import \d+ tasks?$/ })).toBeDisabled();
  await page.getByLabel("Also import possible duplicates").check();
  await page.getByRole("button", { name: "Import 1 task" }).click();
  await expect(page.getByText("Imported 1 task.").last()).toBeVisible();
  const titles = (await api.get<ApiTask[]>(`/api/projects/${project.id}/tasks`)).map((task) => task.title);
  expect(titles).toEqual([kept.title, kept.title]);
});

test("a file that cannot be imported says why", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E import refused") });
  await app.gotoProjectPage(project, "settings?tab=import");

  // "件名\nテスト\n" in Shift_JIS, as older Excel saves it.
  await chooseCsv(
    page,
    "sjis.csv",
    Buffer.from([0x8c, 0x8f, 0x96, 0xbc, 0x0a, 0x83, 0x65, 0x83, 0x58, 0x83, 0x67, 0x0a]),
  );
  await expect(
    page.getByText("This file is not UTF-8. In Excel, save it again as “CSV UTF-8 (Comma delimited)”."),
  ).toBeVisible();
  await chooseCsv(page, "header.csv", "title\r\n");
  await expect(page.getByText("There are no rows after the header.")).toBeVisible();
  await chooseCsv(
    page,
    "big.csv",
    `title\n${Array.from({ length: 5001 }, (_, index) => `Task ${index}`).join("\n")}\n`,
  );
  await expect(page.getByText("The file has 5001 rows; at most 5000 can be imported at once.")).toBeVisible();

  // Rows checked one by one: a quoted cell over two lines, and the line each error is on.
  await chooseCsv(
    page,
    "rows.csv",
    'title,description,due,priority\nTwo lines,"one\ntwo",2026/4/1,高\n"  ",x,,\nBad date,,2026-13-01,\nBad priority,,,weird\n',
  );
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("1 to import · 0 possible duplicates · 0 already here · 3 errors")).toBeVisible();
  for (const issue of ["No title", "Cannot read the date “2026-13-01”", "Unknown priority “weird”"]) {
    await expect(page.getByText(issue)).toBeVisible();
  }
  await page.getByRole("button", { name: "Import 1 task" }).click();
  await expect(page.getByText("Imported 1 task.").last()).toBeVisible();
  const [made] = await api.get<(ApiTask & { description: string })[]>(`/api/projects/${project.id}/tasks`);
  expect(made).toMatchObject({ title: "Two lines", dueOn: "2026-04-01", priority: "high" });
  expect(
    (await api.get<{ description: string }>(`/api/tasks/${(made as unknown as { id: string }).id}`)).description,
  ).toBe("one\ntwo");
});
