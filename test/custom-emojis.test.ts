import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  checkCustomEmojiImage,
  customEmojiIdOf,
  customEmojiReaction,
  parseCustomEmojiName,
} from "../packages/core/src/domain/custom-emoji";
import { parseCommentReaction } from "../packages/core/src/domain/task-collaboration";
import { createApi, ownerEmail, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { seedMembers, seedProjects } from "./support/seed";

// An organization's own emoji (stamps): added by any member, deleted by its uploader or an admin, given as a
// reaction within its organization only, and gone with its reactions when deleted.

const png = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
};

describe("custom emoji in core", () => {
  it("takes a name with or without colons, in any case, and refuses others", () => {
    expect(parseCustomEmojiName(":Ship-It:")).toBe("ship-it");
    expect(parseCustomEmojiName("party_parrot2")).toBe("party_parrot2");
    for (const name of ["", "-x", "a b", "日本", "x".repeat(33), ":", null, 3]) {
      expect(() => parseCustomEmojiName(name), String(name)).toThrow(
        expect.objectContaining({ code: "invalid_custom_emoji_name" }),
      );
    }
  });

  it("takes a small PNG, GIF, WebP or JPEG by its content, never SVG", () => {
    expect(checkCustomEmojiImage(png())).toBe("image/png");
    expect(checkCustomEmojiImage(new TextEncoder().encode("GIF89a...."))).toBe("image/gif");
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
    expect(() => checkCustomEmojiImage(svg)).toThrow(
      expect.objectContaining({ code: "custom_emoji_type_not_allowed" }),
    );
    expect(() => checkCustomEmojiImage(new Uint8Array())).toThrow(
      expect.objectContaining({ code: "custom_emoji_image_required" }),
    );
    expect(() => checkCustomEmojiImage(png(256 * 1024 + 1))).toThrow(
      expect.objectContaining({ code: "custom_emoji_too_large", status: 413 }),
    );
  });

  it("is a reaction by its id", () => {
    expect(customEmojiReaction("emj_1")).toBe("custom:emj_1");
    expect(customEmojiIdOf("custom:emj_1")).toBe("emj_1");
    expect(customEmojiIdOf("heart")).toBeNull();
    expect(customEmojiIdOf("custom:../x")).toBeNull();
    expect(parseCommentReaction("custom:emj_1")).toBe("custom:emj_1");
    expect(() => parseCommentReaction("custom:")).toThrow(expect.objectContaining({ code: "invalid_reaction" }));
  });
});

describe.each(testDialects)("custom emoji on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  const api = createApi(() => env);
  const base = "/api/workspaces/ws_demo/custom-emojis";

  async function upload(name: string, bytes: Uint8Array = png(), email = ownerEmail, type = "image/png") {
    const form = new FormData();
    form.set("name", name);
    form.set("file", new File([bytes as Uint8Array<ArrayBuffer>], `${name}.png`, { type }));
    const response = await worker.fetch(
      new Request(`http://pf.test${base}`, {
        method: "POST",
        headers: { "CF-Access-Authenticated-User-Email": email },
        body: form,
      }),
      env,
    );
    return { status: response.status, body: (await response.json()) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" });
    await seedMembers(
      db,
      { id: "usr_m", email: "member@example.com", name: "Mia", projects: { prj_a: "editor" } },
      { id: "usr_n", email: "other@example.com", name: "Noa", projects: { prj_a: "editor" } },
    );
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived)
        VALUES ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
      INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_a', 'prj_a', 'A', 'todo');
    `);
  });

  it("takes up to 500 an organization, and refuses the next with 409", async () => {
    const values = Array.from(
      { length: 499 },
      (_unused, index) =>
        `('emj_${index}', 'ws_demo', 'e${index}', 'ws_demo/custom-emojis/emj_${index}', 'image/png', 64)`,
    );
    await db.exec(
      `INSERT INTO custom_emojis (id, workspace_id, name, object_key, content_type, byte_size) VALUES ${values.join(", ")}`,
    );
    // Another organization's do not count.
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_full', 'Full');
      INSERT INTO custom_emojis (id, workspace_id, name, object_key, content_type, byte_size)
        VALUES ('emj_far', 'ws_full', 'far', 'ws_full/custom-emojis/emj_far', 'image/png', 64);
    `);
    expect((await upload("last")).status).toBe(201);
    expect(await upload("one_more")).toEqual({
      status: 409,
      body: { error: "custom_emoji_limit_reached", limit: 500 },
    });
    // Also for a name already taken: the limit is what the caller is told.
    expect((await upload("last")).body.error).toBe("custom_emoji_limit_reached");
    expect(await db.get("SELECT COUNT(*) AS n FROM custom_emojis WHERE workspace_id = 'ws_demo'")).toEqual({ n: 500 });
  });

  it("lets any member add one, lists them by name, and serves the image to members", async () => {
    const made = await upload(":Ship-It:", png(), "member@example.com");
    expect(made).toMatchObject({
      status: 201,
      body: { name: "ship-it", createdByUserId: "usr_m", createdByName: "Mia", contentType: "image/png", byteSize: 64 },
    });
    expect(made.body.reaction).toBe(`custom:${made.body.id}`);
    expect(made.body).not.toHaveProperty("objectKey");
    await upload("alpha");
    const listed = await api("GET", base, undefined, "other@example.com");
    expect(listed.body.map((emoji: { name: string }) => emoji.name)).toEqual(["alpha", "ship-it"]);
    expect(listed.body[1]).toMatchObject({ createdByName: "Mia", imageUrl: `${base}/${made.body.id}/image` });
    // What adding answers is the emoji as listed, so the list it goes into shows it the same (uploader, time).
    expect(listed.body[1]).toEqual(made.body);

    const image = await worker.fetch(
      new Request(`http://pf.test${made.body.imageUrl}`, {
        headers: { "CF-Access-Authenticated-User-Email": ownerEmail },
      }),
      env,
    );
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png());
    // Someone outside the organization does not see them.
    expect((await api("GET", base, undefined, "stranger@example.com")).status).toBe(404);
  });

  it("refuses a name taken, a bad name, an image of another kind and one too large", async () => {
    expect((await upload("party")).status).toBe(201);
    expect(await upload("PARTY")).toMatchObject({ status: 409, body: { error: "custom_emoji_name_taken" } });
    expect(await upload("a b")).toMatchObject({ status: 400, body: { error: "invalid_custom_emoji_name" } });
    expect(await upload("svg", new TextEncoder().encode("<svg/>"), ownerEmail, "image/svg+xml")).toMatchObject({
      status: 400,
      body: { error: "custom_emoji_type_not_allowed" },
    });
    expect(await upload("big", png(300 * 1024))).toMatchObject({
      status: 413,
      body: { error: "custom_emoji_too_large" },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM custom_emojis")).toEqual({ n: 1 });
  });

  it("is given as a reaction, only in its organization, and deleting it takes its reactions", async () => {
    const { body: emoji } = await upload("ship-it", png(), "member@example.com");
    const created = await api("POST", "/api/tasks/tsk_a/comments", { body: "Done" }, "member@example.com");
    const reactions = (content: string) =>
      `/api/tasks/tsk_a/comments/${created.body.id}/reactions/${encodeURIComponent(content)}`;
    const given = await api("PUT", reactions(emoji.reaction), undefined, "other@example.com");
    expect(given.body.reactions).toEqual([
      { content: emoji.reaction, count: 1, users: [{ id: "usr_n", name: "Noa" }] },
    ]);

    // One of another organization, or one that does not exist, is no reaction here.
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other');
      INSERT INTO custom_emojis (id, workspace_id, name, object_key, content_type, byte_size)
        VALUES ('emj_far', 'ws_other', 'far', 'ws_other/custom-emojis/emj_far', 'image/png', 10);
    `);
    for (const content of ["custom:emj_far", "custom:emj_none"]) {
      expect(await api("PUT", reactions(content))).toMatchObject({ status: 400, body: { error: "invalid_reaction" } });
    }
    // Nor is its image reached through this organization.
    expect((await api("GET", `${base}/emj_far/image`)).status).toBe(404);

    // Only its uploader or an admin deletes it.
    expect(await api("DELETE", `${base}/${emoji.id}`, undefined, "other@example.com")).toMatchObject({
      status: 403,
      body: { error: "custom_emoji_not_yours" },
    });
    expect((await api("DELETE", `${base}/${emoji.id}`, undefined, "member@example.com")).status).toBe(200);
    expect((await api("GET", "/api/tasks/tsk_a/comments")).body[0].reactions).toEqual([]);
    expect((await api("GET", `${base}/${emoji.id}/image`)).status).toBe(404);

    const { body: second } = await upload("second", png(), "member@example.com");
    expect((await api("DELETE", `${base}/${second.id}`)).status).toBe(200);
    expect((await api("GET", base)).body).toEqual([]);
  });
});
