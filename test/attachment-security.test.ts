import { beforeEach, describe, expect, it } from "vitest";
import { attachmentFilename, attachmentHeaders, detectAttachmentType } from "../packages/core/src/domain/attachment";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { bodyCutOff, withLimitedBody } from "../packages/cloudflare/src/presentation/http/request-limits";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { seedProjects } from "./support/seed";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const text = (value: string) => new TextEncoder().encode(value);

describe("the type of a file by its content", () => {
  it.each([
    ["image/png", png],
    ["image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])],
    ["image/gif", text("GIF89a")],
    ["image/webp", text("RIFF\0\0\0\0WEBPVP8 ")],
    ["image/avif", text("\0\0\0\x1cftypavif")],
    ["image/heic", text("\0\0\0\x18ftypheic")],
    ["video/mp4", text("\0\0\0\x18ftypisom")],
    ["video/quicktime", text("\0\0\0\x14ftypqt  ")],
    ["video/webm", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])],
    [null, text("<svg xmlns='http://www.w3.org/2000/svg'/>")],
    [null, text("<!doctype html><script>1</script>")],
    [null, new Uint8Array()],
  ])("is %s", (type, bytes) => {
    expect(detectAttachmentType(bytes)).toBe(type);
  });
});

describe("the headers of a stored file", () => {
  const file = (filename: string) => ({ id: "att_1", filename });

  it("opens an allowed type in the browser, sandboxed and never sniffed", () => {
    expect(attachmentHeaders(file("a.png"), "image/png")).toMatchObject({
      "content-type": "image/png",
      "content-disposition": `inline; filename="a.png"; filename*=UTF-8''a.png`,
      "content-security-policy": expect.stringContaining("sandbox"),
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-cache",
    });
  });

  it("downloads a file whose stored type is not one that can be attached, as bytes", () => {
    const svg = attachmentHeaders(file("a.svg"), "image/svg+xml; charset=utf-8");
    expect(svg["content-type"]).toBe("application/octet-stream");
    expect(svg["content-disposition"]).toMatch(/^attachment;/);
    expect(attachmentHeaders(file("a"), "text/html")["content-type"]).toBe("application/octet-stream");
    expect(attachmentHeaders(file("a"), "image/x-unknown")["content-disposition"]).toMatch(/^attachment;/);
  });

  it("lets no quote, line break or character outside ASCII out of the file name", () => {
    const value = attachmentHeaders(file('画面 "1"\r\nset-cookie: x=1;%0a.png'), "image/png")["content-disposition"];
    expect(value).toMatch(/^[\x20-\x7e]+$/);
    expect(value).toBe(
      `inline; filename="__ _1___set-cookie: x=1;_0a.png"; ` +
        `filename*=UTF-8''%E7%94%BB%E9%9D%A2%20%221%22%0D%0Aset-cookie%3A%20x%3D1%3B%250a.png`,
    );
    expect(() => new Headers({ "content-disposition": value })).not.toThrow();
    expect(() => attachmentHeaders(file("\ud800.png"), "image/png")).not.toThrow();
  });
});

describe("the filename an upload is stored under", () => {
  it("keeps a name within 255 characters as it is, and names a blank one upload", () => {
    expect(attachmentFilename(" 画面 1.png ")).toBe("画面 1.png");
    expect(attachmentFilename("\u0000\n ")).toBe("upload");
    expect(attachmentFilename("x".repeat(255))).toBe("x".repeat(255));
  });

  it("cuts a longer one at the end of its name, keeping a short extension and whole characters", () => {
    expect(attachmentFilename(`${"a".repeat(300)}.jpeg`)).toBe(`${"a".repeat(250)}.jpeg`);
    expect(attachmentFilename("b".repeat(300))).toBe("b".repeat(255));
    // An "extension" too long to be one is cut with the rest.
    expect(attachmentFilename(`a.${"c".repeat(300)}`)).toHaveLength(255);
    // 😀 is two code units: it is not split in half at the cut.
    expect(attachmentFilename(`${"a".repeat(249)}${"😀".repeat(10)}.png`)).toBe(`${"a".repeat(249)}😀.png`);
    expect(attachmentFilename(`${"a".repeat(250)}${"😀".repeat(10)}.png`)).toBe(`${"a".repeat(250)}.png`);
  });
});

describe("a request's body", () => {
  const chunked = (size: number) =>
    new Request("http://pf.test/", {
      method: "POST",
      body: new ReadableStream({
        start(controller) {
          for (let sent = 0; sent < size; sent += 10) controller.enqueue(new Uint8Array(10));
          controller.close();
        },
      }),
      duplex: "half",
    } as RequestInit);

  it("is refused by its declared size before it is read", async () => {
    const request = new Request("http://pf.test/", {
      method: "POST",
      body: "x",
      headers: { "content-length": "101" },
    });
    await expect(withLimitedBody(request, 100)).rejects.toMatchObject({ code: "request_too_large", status: 413 });
    expect(request.bodyUsed).toBe(false);
  });

  it("is cut off at the limit as it is read when it declares no size", async () => {
    // Not read before the route asks for it: the caller may not be known yet.
    const limited = await withLimitedBody(chunked(110), 100);
    await expect(limited.arrayBuffer()).rejects.toBeDefined();
    expect(bodyCutOff(limited)).toMatchObject({ code: "request_too_large", status: 413, details: { limit: 100 } });
    const whole = await withLimitedBody(chunked(100), 100);
    expect((await whole.arrayBuffer()).byteLength).toBe(100);
    expect(bodyCutOff(whole)).toBeUndefined();
  });

  it("is dropped when it is empty and declares no size", async () => {
    expect((await withLimitedBody(chunked(0), 100)).body).toBeNull();
  });
});

describe.each(testDialects)("attachments on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const call = (email: string, method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}) =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        body,
        headers: { "CF-Access-Authenticated-User-Email": email, ...headers },
      }),
      env,
    );
  const upload = (name: string, type: string, content: Uint8Array) => {
    const form = new FormData();
    form.set("file", new File([content as BlobPart], name, { type }));
    return call("owner@example.com", "POST", "/api/tasks/t1/attachments", form);
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await call("owner@example.com", "GET", "/api/me");
    await call("out@example.com", "GET", "/api/me");
    await seedProjects(db, { id: "p1", name: "P", slug: "p1" });
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES ('t1', 'p1', 'T', 'todo');
    `);
  });

  it("refuses an empty file, and an image past 8 MiB, before anything is stored", async () => {
    const empty = await upload("x.png", "image/png", new Uint8Array(0));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: "attachment_empty" });

    const pngOf = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      return bytes;
    };
    const large = await upload("x.png", "image/png", pngOf(8 * 1024 * 1024 + 1));
    expect(large.status).toBe(413);
    expect(await large.json()).toEqual({ error: "attachment_too_large" });
    // The limit is the image's: the same bytes said to be a video are refused for what they are, not their size.
    const asVideo = await upload("x.mp4", "video/mp4", pngOf(8 * 1024 * 1024 + 1));
    expect(await asVideo.json()).toEqual({ error: "attachment_type_not_allowed" });
    // At the limit the size is not what is wrong.
    const atLimit = await upload("x.png", "image/png", pngOf(8 * 1024 * 1024));
    expect(((await atLimit.json()) as { error?: string }).error).not.toBe("attachment_too_large");
    expect(await db.all("SELECT id FROM attachments WHERE byte_size > 8388608 OR byte_size = 0")).toEqual([]);
  });

  it.each([
    ["an SVG", "x.svg", "image/svg+xml", text("<svg><script>1</script></svg>")],
    ["HTML named as an image", "x.png", "image/png", text("<html><script>1</script></html>")],
    ["a video said to be an image", "x.png", "image/png", text("\0\0\0\x18ftypisom")],
  ])("refuses %s", async (_what, name, type, content) => {
    const response = await upload(name, type, content);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "attachment_type_not_allowed" });
    expect(await db.all("SELECT id FROM attachments")).toEqual([]);
  });

  it("stores the type of the content and serves a file with a name in any language", async () => {
    const response = await upload("画面.jpg", "image/jpeg", png);
    expect(response.status).toBe(201);
    const { id, contentType } = (await response.json()) as { id: string; contentType: string };
    expect(contentType).toBe("image/png");
    const content = await call("owner@example.com", "GET", `/api/attachments/${id}/content`);
    expect(content.status).toBe(200);
    expect(content.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await content.arrayBuffer())).toEqual(png);
  });

  it("cuts a long filename to 255 characters, keeping its extension, and drops control characters", async () => {
    const response = await upload(`${"a".repeat(300)}\u0007.png`, "image/png", png);
    expect(response.status).toBe(201);
    const { filename } = (await response.json()) as { filename: string };
    expect(filename).toBe(`${"a".repeat(251)}.png`);
    expect(await db.all("SELECT filename FROM attachments")).toEqual([{ filename }]);
  });

  it("answers a kept copy with 304 only while the caller may still see it", async () => {
    const { id } = (await (await upload("a.png", "image/png", png)).json()) as { id: string };
    const path = `/api/attachments/${id}/content`;
    const etag = (await call("owner@example.com", "GET", path)).headers.get("etag") as string;
    const again = await call("owner@example.com", "GET", path, undefined, { "if-none-match": etag });
    expect(again.status).toBe(304);
    const outsider = await call("out@example.com", "GET", path, undefined, { "if-none-match": etag });
    expect(outsider.status).toBe(404);
  });
});
