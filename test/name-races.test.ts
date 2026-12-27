import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import {
  createMilestoneUseCase,
  updateMilestoneUseCase,
} from "../packages/core/src/application/usecases/manage-milestones";
import {
  createTaskCategoryUseCase,
  updateTaskCategoryUseCase,
} from "../packages/core/src/application/usecases/manage-task-categories";
import { createWikiPageUseCase, updateWikiPageUseCase } from "../packages/core/src/application/usecases/manage-wiki";
import type { CalendarDate, Name } from "../packages/core/src/domain/values";
import type { WikiUseCasePorts } from "../packages/core/src/ports/wiki";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createMilestoneUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/milestone-repository";
import { createTaskCategoryUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-category-repository";
import { createTaskReferencePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-metadata";
import { createWikiUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/wiki-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * Two requests that make the same name at once: the use case's own check reads the project's names first, so a
 * request whose read is stale must still be refused (or, where it only needs one, get the one that won). A stale read
 * is simulated by a port whose list does not yet show the other request's row.
 */
describe.each(testDialects)("names made at the same time on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": "owner@example.com", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    `);
  });

  describe("categories and milestones", () => {
    it("refuses a category made under another case at the same time, over REST", async () => {
      const results = await Promise.all([
        api("POST", "/api/projects/prj_a/categories", { name: "design" }),
        api("POST", "/api/projects/prj_a/categories", { name: "Design" }),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(results.find((result) => result.status === 409)?.body.error).toBe("category_name_taken");
      expect(await db.all("SELECT name_key FROM task_categories WHERE project_id = 'prj_a'")).toEqual([
        { name_key: "design" },
      ]);
    });

    it("refuses a category whose list was read before the other was made, on create and on rename", async () => {
      const real = createTaskCategoryUseCasePorts(env);
      const stale = { ...real, categories: { ...real.categories, list: async () => [] } };
      await createTaskCategoryUseCase({ projectId: "prj_a", name: "Design" }, real);
      await expect(createTaskCategoryUseCase({ projectId: "prj_a", name: " DESIGN " }, stale)).rejects.toMatchObject({
        code: "category_name_taken",
        status: 409,
      });
      // Another project may have it.
      await createTaskCategoryUseCase({ projectId: "prj_b", name: "design" }, stale);

      const build = await createTaskCategoryUseCase({ projectId: "prj_a", name: "Build" }, real);
      const staleWithBuild = { ...real, categories: { ...real.categories, list: async () => [build] } };
      await expect(
        updateTaskCategoryUseCase({ projectId: "prj_a", categoryId: build.id, name: "design" }, staleWithBuild),
      ).rejects.toMatchObject({ code: "category_name_taken", status: 409 });
      expect(await db.get("SELECT name, name_key FROM task_categories WHERE id = ?", build.id)).toEqual({
        name: "Build",
        name_key: "build",
      });
    });

    it("refuses a milestone made or renamed under another case after the list was read", async () => {
      const results = await Promise.all([
        api("POST", "/api/projects/prj_a/milestones", { name: "beta" }),
        api("POST", "/api/projects/prj_a/milestones", { name: "Beta" }),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(results.find((result) => result.status === 409)?.body.error).toBe("milestone_name_taken");

      const real = createMilestoneUseCasePorts(env);
      const ga = await createMilestoneUseCase({ projectId: "prj_a", name: "GA" }, real);
      const stale = { ...real, milestones: { ...real.milestones, list: async () => [ga] } };
      await expect(createMilestoneUseCase({ projectId: "prj_a", name: "BETA" }, stale)).rejects.toMatchObject({
        code: "milestone_name_taken",
        status: 409,
      });
      await expect(
        updateMilestoneUseCase({ projectId: "prj_a", milestoneId: ga.id, name: "beta" }, stale),
      ).rejects.toMatchObject({ code: "milestone_name_taken", status: 409 });
      expect(await db.all("SELECT name FROM task_milestones WHERE project_id = 'prj_a' ORDER BY name")).toEqual([
        { name: "GA" },
        { name: expect.stringMatching(/^beta$/i) },
      ]);
    });

    it("gives a task naming a new category or milestone the one made at the same time under another case", async () => {
      const references = createTaskReferencePorts(env);
      const now = "2026-06-01T00:00:00.000Z";
      const [first, second] = await Promise.all([
        references.categoryIdByName("prj_a", "Ops" as Name, now),
        references.categoryIdByName("prj_a", "ops" as Name, now),
      ]);
      expect(first).toBe(second);
      expect(await db.all("SELECT name_key FROM task_categories WHERE project_id = 'prj_a'")).toEqual([
        { name_key: "ops" },
      ]);

      // A stale lookup (the use case found no "OPS") still gets the one there is, never a second one or an error.
      expect(await references.categoryIdByName("prj_a", "OPS" as Name, now)).toBe(first);
      const milestone = await references.milestoneIdByName("prj_a", "Beta" as Name, "2026-07-01" as CalendarDate, now);
      expect(await references.milestoneIdByName("prj_a", "beta" as Name, null, now)).toBe(milestone);
      expect(await db.all("SELECT name, due_on FROM task_milestones WHERE project_id = 'prj_a'")).toEqual([
        { name: "Beta", due_on: "2026-07-01" },
      ]);
    });

    it("finds a category from before name_key by its exact name", async () => {
      // Migration 0038 leaves name_key NULL for names SQL cannot fold as core does.
      await db.exec("INSERT INTO task_categories (id, project_id, name) VALUES ('cat_old', 'prj_a', 'Été')");
      const references = createTaskReferencePorts(env);
      expect(await references.categoryIdByName("prj_a", "Été" as Name, "2026-06-01T00:00:00.000Z")).toBe("cat_old");
      // Saving it again writes its key.
      await api("PATCH", "/api/projects/prj_a/categories/cat_old", { color: "#000000" });
      expect(await db.get("SELECT name_key FROM task_categories WHERE id = 'cat_old'")).toEqual({ name_key: "été" });
    });
  });

  describe("wiki slugs", () => {
    /** The wiki ports with `takenSlugs` answering none the first `times` times: a check made before the other page. */
    function staleSlugs(times: number): WikiUseCasePorts {
      const real = createWikiUseCasePorts(env);
      let calls = 0;
      return {
        ...real,
        wiki: {
          ...real.wiki,
          takenSlugs: async (...args) => (calls++ < times ? [] : real.wiki.takenSlugs(...args)),
        },
      };
    }
    const author = { projectId: "prj_a", authorUserId: "usr_x" };

    beforeEach(async () => {
      const me = (await api("GET", "/api/me")).body;
      author.authorUserId = me.id;
    });

    it("numbers a page made from its title when another page took the slug meanwhile", async () => {
      await createWikiPageUseCase({ ...author, title: "Notes" }, createWikiUseCasePorts(env));
      const page = await createWikiPageUseCase({ ...author, title: "Notes" }, staleSlugs(1));
      expect(page.slug).toBe("notes-2");
      expect(await db.all("SELECT slug FROM wiki_pages WHERE project_id = 'prj_a' ORDER BY slug")).toEqual([
        { slug: "notes" },
        { slug: "notes-2" },
      ]);

      // Over REST, two pages of the same title at once both get one.
      const results = await Promise.all([
        api("POST", "/api/projects/prj_a/wiki", { title: "Plan" }),
        api("POST", "/api/projects/prj_a/wiki", { title: "Plan" }),
      ]);
      expect(results.map((result) => result.status)).toEqual([201, 201]);
      expect(results.map((result) => result.body.slug).sort()).toEqual(["plan", "plan-2"]);
    });

    it("refuses a slug the request chose that another page took meanwhile with wiki_slug_taken", async () => {
      const notes = await createWikiPageUseCase({ ...author, title: "Notes" }, createWikiUseCasePorts(env));
      await expect(
        createWikiPageUseCase({ ...author, title: "Other", slug: "notes" }, staleSlugs(1)),
      ).rejects.toMatchObject({ code: "wiki_slug_taken", status: 409 });

      const other = await createWikiPageUseCase({ ...author, title: "Other" }, createWikiUseCasePorts(env));
      await expect(
        updateWikiPageUseCase(other.id, { authorUserId: author.authorUserId, slug: "notes" }, staleSlugs(1)),
      ).rejects.toMatchObject({ code: "wiki_slug_taken", status: 409 });
      expect(await db.get("SELECT slug, revision FROM wiki_pages WHERE id = ?", other.id)).toEqual({
        slug: "other",
        revision: 1,
      });
      expect(await db.get("SELECT slug FROM wiki_pages WHERE id = ?", notes.id)).toEqual({ slug: "notes" });
    });
  });
});
