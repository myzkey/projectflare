import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1TaskRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { containsPattern } from "../packages/cloudflare/src/infrastructure/database/text-match";
import { gitHubCommentBody, gitHubIssueClaimMs } from "../packages/core/src/domain/github";
import { isProjectSlug, projectSlugPatternSource } from "../packages/core/src/domain/project";
import { createApiToken, createSecretToken, secretTokenPrefixes } from "../packages/core/src/domain/security";
import { defaultTaskStatuses } from "../packages/core/src/domain/task";
import { taskSortDefaults, textQueryOf } from "../packages/core/src/domain/task-query";
import {
  genericWebhookLimits,
  isClaimableWebhookStatus,
  isFinishedWebhookStatus,
  storedGenericWebhookPayload,
  webhookEventPurgeCutoffs,
  webhookEventStatuses,
} from "../packages/core/src/domain/webhook";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe("domain constants and value objects in core", () => {
  it("starts a project with Todo, In Progress, Review, Done and Archived", () => {
    expect(
      defaultTaskStatuses().map((status) => [status.id, status.position, status.isDone, status.isArchived]),
    ).toEqual([
      ["todo", 1, false, false],
      ["in_progress", 2, false, false],
      ["review", 3, false, false],
      ["done", 4, true, false],
      ["archived", 5, false, true],
    ]);
    // A fresh list each time: a caller changing one does not change the next project's.
    expect(defaultTaskStatuses()).not.toBe(defaultTaskStatuses());
  });

  it("tells a secret's kind by its prefix", () => {
    expect(secretTokenPrefixes).toEqual({ generic: "pfl_", apiToken: "pft_", invitation: "pfi_" });
    expect(createSecretToken("apiToken")).toMatch(/^pft_[0-9a-f]{48}$/);
    expect(createSecretToken("invitation")).toMatch(/^pfi_[0-9a-f]{48}$/);
    expect(createApiToken()).toMatch(/^pfl_[0-9a-f]{48}$/);
    expect(createSecretToken("apiToken")).not.toBe(createSecretToken("apiToken"));
  });

  it("names the webhook event statuses, which are finished and which a consumer may take", () => {
    expect(webhookEventStatuses.filter(isFinishedWebhookStatus)).toEqual(["processed", "skipped"]);
    expect(webhookEventStatuses.filter(isClaimableWebhookStatus)).toEqual(["received", "queued", "failed"]);
    expect(isFinishedWebhookStatus(undefined)).toBe(false);
    expect(isClaimableWebhookStatus("processing")).toBe(false);
  });

  it("purges finished events after 30 days and the others after 7", () => {
    const now = new Date("2026-12-31T00:00:00.000Z");
    expect(webhookEventPurgeCutoffs(now)).toEqual({
      finishedBefore: new Date("2026-12-01T00:00:00.000Z"),
      unfinishedBefore: new Date("2026-12-24T00:00:00.000Z"),
    });
  });

  it("keeps a short generic webhook body whole and the start of a long one", () => {
    expect(JSON.parse(storedGenericWebhookPayload("whe_1", { title: "Hi" }))).toEqual({
      endpointId: "whe_1",
      payload: { title: "Hi" },
    });
    const long = { body: "x".repeat(genericWebhookLimits.storedPayloadChars) };
    const kept = JSON.parse(storedGenericWebhookPayload("whe_1", long));
    expect(kept).toMatchObject({ endpointId: "whe_1", truncated: true, length: JSON.stringify(long).length });
    expect(kept.preview).toHaveLength(genericWebhookLimits.storedPayloadChars);
  });

  it("formats a synced GitHub comment and holds an issue claim five minutes", () => {
    expect(gitHubCommentBody("octocat", "Looks good")).toBe("[GitHub:octocat] Looks good");
    expect(gitHubIssueClaimMs).toBe(5 * 60 * 1000);
  });

  it("keeps the text sought neutral in core, the LIKE pattern in the infrastructure", () => {
    expect(textQueryOf("  ")).toBeNull();
    expect(textQueryOf(42)).toBeNull();
    const query = textQueryOf("100%_Done\\");
    expect(query).toBe("100%_Done\\");
    expect(containsPattern(query!)).toBe("%100\\%\\_done\\\\%");
    expect(containsPattern("Café デプロイ")).toBe("%café デプロイ%");
  });
});

const webRoot = join(import.meta.dirname, "../apps/web/src");

function webSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return webSources(path);
    return /\.tsx?$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("the web forms take their limits from core", () => {
  it("writes no field length as a number literal", () => {
    // A form's maxLength is core's limit (packages/core/src/domain), so the form and the server cannot drift apart.
    const literals = webSources(webRoot).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) => (/maxLength=\{\s*\d/.test(line) ? [`${relative(webRoot, file)}:${index + 1}`] : [])),
    );
    expect(literals).toEqual([]);
  });

  it("gives the slug form the server's rule as a pattern an HTML attribute takes", () => {
    // Browsers compile the pattern attribute with the v flag, where a bare "-" in a class is a syntax error.
    const asBrowsersDo = new RegExp(`^(?:${projectSlugPatternSource})$`, "v");
    for (const slug of ["launch", "web-2", "a", "x".repeat(50), "-a", "a-", "A", "x".repeat(51), "new"]) {
      expect(asBrowsersDo.test(slug) && slug !== "new").toBe(isProjectSlug(slug));
    }
  });
});

describe.each(testDialects)("new projects and the task order on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...owner, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
  });

  it("stores the default statuses core gives, its creator as admin", async () => {
    const created = await api("POST", "/api/workspaces/ws_demo/projects", { name: "Launch" });
    expect(created.status).toBe(201);
    const projectId = created.body.id;
    const statuses = await db.all(
      "SELECT id, name, color, position, is_done, is_archived FROM task_statuses WHERE project_id = ? ORDER BY position",
      projectId,
    );
    expect(statuses.map((status) => ({ ...status, position: Number(status.position) }))).toEqual(
      // Stored with their flags as 0/1.
      defaultTaskStatuses().map(({ isDone, isArchived, ...status }) => ({
        ...status,
        is_done: isDone ? 1 : 0,
        is_archived: isArchived ? 1 : 0,
      })),
    );
    const members = await db.all(
      "SELECT u.email, m.role FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ?",
      projectId,
    );
    expect(members).toEqual([{ email: "owner@example.com", role: "admin" }]);
  });

  it("sorts a task without a defined status or a due date last, by core's sort defaults", async () => {
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_o', 'ws_demo', 'O', 'o');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_o', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status, due_on, created_at) VALUES
        ('tsk_gone', 'prj_o', 'Gone status', 'removed', NULL, '2026-12-01T00:00:00Z'),
        ('tsk_late', 'prj_o', 'No due date', 'todo', NULL, '2026-12-01T00:00:01Z'),
        ('tsk_due', 'prj_o', 'Due', 'todo', '2027-01-10', '2026-12-01T00:00:02Z');
    `);
    const tasks = createD1TaskRepository(env);
    expect((await tasks.listByProjectId("prj_o")).map((task) => task.id)).toEqual(["tsk_due", "tsk_late", "tsk_gone"]);
    // A cursor at the last task with a status carries the defaults and finds the one after it.
    const after = await tasks.search("prj_o", {
      query: null,
      status: null,
      assigneeUserId: null,
      dueBefore: null,
      limit: 10,
      after: { statusPosition: 1, dueOn: taskSortDefaults.dueOn, createdAt: "2026-12-01T00:00:01Z", id: "tsk_late" },
    });
    expect(after.map((task) => task.id)).toEqual(["tsk_gone"]);
  });
});
