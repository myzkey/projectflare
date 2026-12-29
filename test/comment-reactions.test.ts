import { beforeEach, describe, expect, it } from "vitest";
import {
  commentReactions,
  parseCommentReaction,
  summarizeCommentReactions,
} from "../packages/core/src/domain/task-collaboration";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createApi, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { seedMembers, seedProjects } from "./support/seed";

// Reactions on task comments: core's fixed set, given and taken back through REST by anyone who may comment, read
// with the comments and the timeline, and kept in backups.

describe("comment reactions in core", () => {
  it("takes a quick reaction by name or emoji, and any other single emoji, but no text", () => {
    expect(commentReactions).toEqual(["+1", "-1", "laugh", "hooray", "confused", "heart", "rocket", "eyes"]);
    expect(parseCommentReaction("heart")).toBe("heart");
    // A quick one's emoji is stored by its name, with or without the emoji presentation selector.
    expect(parseCommentReaction("👍")).toBe("+1");
    expect(parseCommentReaction("❤️")).toBe("heart");
    expect(parseCommentReaction("❤")).toBe("heart");
    for (const emoji of ["👋", "👍🏽", "🇯🇵", "👨‍👩‍👧", "✅"]) expect(parseCommentReaction(emoji)).toBe(emoji);
    // A text-style emoji takes its emoji form.
    expect(parseCommentReaction("☺")).toBe("☺️");
    for (const value of ["HEART", "", null, 1, "smile", "a", "👍👍", "👍 ", "<b>", "1", "#"]) {
      expect(() => parseCommentReaction(value), String(value)).toThrow(
        expect.objectContaining({ code: "invalid_reaction" }),
      );
    }
  });

  it("summarizes each comment's reactions in the set's order, who reacted in the order they did", () => {
    const summaries = summarizeCommentReactions([
      { commentId: "c1", userId: "u2", userName: "Bo", content: "heart" },
      { commentId: "c1", userId: "u1", userName: "Al", content: "+1" },
      { commentId: "c2", userId: "u1", userName: null, content: "eyes" },
      { commentId: "c1", userId: "u3", content: "heart" },
      { commentId: "c1", userId: "u1", content: "unknown" },
      { commentId: "c1", userId: "u2", content: "👋" },
      { commentId: "c1", userId: "u1", content: "✅" },
      { commentId: "c1", userId: "u3", content: "👋" },
    ]);
    expect(summaries.get("c1")).toEqual([
      { content: "+1", count: 1, users: [{ id: "u1", name: "Al" }] },
      {
        content: "heart",
        count: 2,
        users: [
          { id: "u2", name: "Bo" },
          { id: "u3", name: null },
        ],
      },
      // The others after the quick ones, in the order they were first given.
      {
        content: "👋",
        count: 2,
        users: [
          { id: "u2", name: null },
          { id: "u3", name: null },
        ],
      },
      { content: "✅", count: 1, users: [{ id: "u1", name: null }] },
    ]);
    expect(summaries.get("c2")).toEqual([{ content: "eyes", count: 1, users: [{ id: "u1", name: null }] }]);
  });
});

describe.each(testDialects)("comment reactions on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  const api = createApi(() => env);
  let commentId: string;
  const reactions = (content: string) =>
    `/api/tasks/tsk_a/comments/${commentId}/reactions/${encodeURIComponent(content)}`;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" }, { id: "prj_b", name: "B", slug: "b" });
    await seedMembers(
      db,
      { id: "usr_e", email: "editor@example.com", name: "Eve", projects: { prj_a: "editor" } },
      { id: "usr_v", email: "viewer@example.com", name: "Vic", projects: { prj_a: "viewer" } },
    );
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
        VALUES ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0), ('todo', 'prj_b', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'A', 'todo'), ('tsk_b', 'prj_b', 'B', 'todo');
    `);
    const created = await api("POST", "/api/tasks/tsk_a/comments", { body: "Ship it?" }, "editor@example.com");
    if (created.status !== 201) throw new Error("comment not created");
    commentId = created.body.id;
  });

  it("gives and takes back a reaction, once per person, and answers the comment's reactions", async () => {
    expect((await api("GET", "/api/tasks/tsk_a/comments")).body[0].reactions).toEqual([]);
    const given = await api("PUT", reactions("+1"), undefined, "editor@example.com");
    expect(given).toMatchObject({
      status: 200,
      body: { id: commentId, reactions: [{ content: "+1", count: 1, users: [{ id: "usr_e", name: "Eve" }] }] },
    });
    // Twice is once.
    expect((await api("PUT", reactions("+1"), undefined, "editor@example.com")).body.reactions[0].count).toBe(1);
    await api("PUT", reactions("heart"), undefined, "editor@example.com");
    const both = await api("PUT", reactions("+1"));
    // Who reacted in the order they did; these two did in the same second, so only the set is the test's.
    expect(
      both.body.reactions.map((reaction: { content: string; count: number }) => [reaction.content, reaction.count]),
    ).toEqual([
      ["+1", 2],
      ["heart", 1],
    ]);
    expect(both.body.reactions[0].users.map((user: { name: string }) => user.name).sort()).toEqual(["Eve", "owner"]);
    const listed = await api("GET", "/api/tasks/tsk_a/comments", undefined, "viewer@example.com");
    expect(listed.body[0].reactions).toEqual(both.body.reactions);
    const timeline = await api("GET", "/api/tasks/tsk_a/timeline");
    const item = timeline.body.find((entry: { kind: string }) => entry.kind === "comment");
    expect(item.comment.reactions).toEqual(both.body.reactions);

    const taken = await api("DELETE", reactions("+1"), undefined, "editor@example.com");
    expect(taken.body.reactions).toEqual([
      { content: "+1", count: 1, users: [expect.objectContaining({ name: "owner" })] },
      { content: "heart", count: 1, users: [{ id: "usr_e", name: "Eve" }] },
    ]);
    // Any single emoji; a quick one's emoji is the same reaction as its name.
    const waved = await api("PUT", reactions("👋"), undefined, "editor@example.com");
    expect(waved.body.reactions.at(-1)).toMatchObject({ content: "👋", count: 1 });
    const same = await api("PUT", reactions("❤️"), undefined, "editor@example.com");
    expect(same.body.reactions.find((reaction: { content: string }) => reaction.content === "heart").count).toBe(1);
    expect((await api("DELETE", reactions("👋"), undefined, "editor@example.com")).body.reactions.at(-1).content).toBe(
      "heart",
    );
    // Taking back one never given changes nothing.
    expect((await api("DELETE", reactions("rocket"), undefined, "editor@example.com")).status).toBe(200);
  });

  it("refuses a viewer, a reaction outside the set, and a comment of another task", async () => {
    expect(await api("PUT", reactions("+1"), undefined, "viewer@example.com")).toMatchObject({ status: 403 });
    expect(await api("PUT", reactions("smile"))).toMatchObject({
      status: 400,
      body: { error: "invalid_reaction", field: "content" },
    });
    expect(await api("PUT", `/api/tasks/tsk_b/comments/${commentId}/reactions/heart`)).toMatchObject({
      status: 404,
      body: { error: "comment_not_found" },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM task_comment_reactions")).toEqual({ n: 0 });
  });

  it("removes a person's reactions with their account", async () => {
    await api("PUT", reactions("eyes"), undefined, "editor@example.com");
    await db.exec("DELETE FROM users WHERE id = 'usr_e'");
    expect((await api("GET", "/api/tasks/tsk_a/comments")).body[0].reactions).toEqual([]);
  });
});
