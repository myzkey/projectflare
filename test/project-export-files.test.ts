import { describe, expect, it } from "vitest";
import {
  csvCell,
  csvTime,
  tasksCsv,
  wikiFiles,
} from "../apps/web/src/features/export-project/model/build-project-export";
import { crc32, createZip, safeEntryName, withSafeEntryNames } from "../apps/web/src/shared/lib/zip";

const text = (value: string) => new TextEncoder().encode(value);

describe("project export files", () => {
  it("computes the ZIP checksum", () => {
    expect(crc32(text("123456789"))).toBe(0xcbf43926);
  });

  it("writes a ZIP whose directory names each file in UTF-8 and points at its stored bytes", async () => {
    const files = [
      { name: "manifest.json", data: text('{"ok":true}') },
      { name: "wiki/設計/画面.md", data: text("# 画面\n") },
    ];
    const bytes = new Uint8Array(await createZip(files).arrayBuffer());
    const view = new DataView(bytes.buffer);
    const decoder = new TextDecoder();
    // The end record: the number of entries and where the directory starts.
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let at = view.getUint32(end + 16, true);
    for (const file of files) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      expect(view.getUint16(at + 8, true) & 0x0800).toBe(0x0800);
      expect(view.getUint32(at + 16, true)).toBe(crc32(file.data));
      const nameLength = view.getUint16(at + 28, true);
      expect(decoder.decode(bytes.slice(at + 46, at + 46 + nameLength))).toBe(file.name);
      const local = view.getUint32(at + 42, true);
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const start = local + 30 + view.getUint16(local + 26, true);
      expect(decoder.decode(bytes.slice(start, start + file.data.length))).toBe(decoder.decode(file.data));
      at += 46 + nameLength;
    }
  });

  it("lists tasks as CSV with names for ids, keys, and quoted cells", () => {
    const csv = tasksCsv({
      project: [{ id: "prj_a", key: "MOB" }],
      statuses: [{ id: "todo", name: "未着手" }],
      members: [{ user_id: "usr_1", name: "Dev" }],
      milestones: [],
      categories: [],
      tasks: [
        {
          id: "tsk_1",
          number: 1,
          title: 'Say "hi", then go',
          status: "todo",
          assignee_user_id: "usr_1",
          tags_json: '["a","b"]',
        },
        { id: "tsk_2", number: 2, title: "Child", status: "todo", parent_task_id: "tsk_1", tags_json: "[]" },
      ],
    });
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(lines[0]).toMatch(/^key,title,status,assignee/);
    expect(lines[1]).toMatch(/^MOB-1,"Say ""hi"", then go",未着手,Dev,/);
    expect(lines[1]).toContain('"a, b"');
    expect(lines[2]).toContain(",MOB-1,");
  });

  it("writes every time of tasks.csv as ISO 8601 in UTC, however the database or the app wrote it", () => {
    expect(
      [
        "2026-12-31 08:14:58",
        "2026-12-31T08:14:58.183Z",
        "2026-12-31 17:14:58+09",
        "2026-12-31T17:14:58.5+09:00",
        "2026-12-31 08:14:58+0000",
      ].map(csvTime),
    ).toEqual(Array(5).fill("2026-12-31T08:14:58Z"));
    expect(["", null, undefined, "2026-12-31", "soon"].map(csvTime)).toEqual(["", "", "", "2026-12-31", "soon"]);
    const csv = tasksCsv({
      project: [{ id: "prj_a", key: "MOB" }],
      statuses: [{ id: "done", name: "Done" }],
      tasks: [
        {
          id: "tsk_1",
          number: 1,
          title: "Shipped",
          status: "done",
          tags_json: "[]",
          created_at: "2026-12-31 08:14:58",
          updated_at: "2026-12-31 08:20:00",
          completed_at: "2026-12-31T08:20:00.183Z",
        },
      ],
    });
    expect(csv.trim().split("\r\n")[1]).toMatch(/,2026-12-31T08:14:58Z,2026-12-31T08:20:00Z,2026-12-31T08:20:00Z$/);
  });

  it("puts a ' before cells a spreadsheet would read as formulas", () => {
    expect(["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"].map(csvCell)).toEqual([
      "'=1+1",
      "'+1",
      "'-1",
      "'@SUM(A1)",
      "'\tx",
      `"'\rx"`,
    ]);
    expect(csvCell('=HYPERLINK("https://x.example","a")')).toBe(`"'=HYPERLINK(""https://x.example"",""a"")"`);
    expect(["a=1", "2026-01-02", "", null, 3].map(csvCell)).toEqual(["a=1", "2026-01-02", "", "", "3"]);
    const csv = tasksCsv({
      project: [{ id: "prj_a", key: "MOB" }],
      statuses: [{ id: "todo", name: "=status" }],
      members: [{ user_id: "usr_1", name: "@me" }],
      milestones: [{ id: "m1", name: "+m" }],
      categories: [{ id: "c1", name: "-c" }],
      tasks: [
        {
          id: "tsk_1",
          number: 1,
          title: "=cmd|' /C calc'!A0",
          status: "todo",
          assignee_user_id: "usr_1",
          milestone_id: "m1",
          category_id: "c1",
          tags_json: '["=x"]',
        },
      ],
    });
    const line = csv
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n")[1]!;
    expect(line.split(",").filter((cell) => /^[=+\-@]/.test(cell))).toEqual([]);
    expect(line).toContain("'=cmd|' /C calc'!A0,'=status,'@me,");
    expect(line).toContain(",'+m,'-c,'=x,");
  });

  it("puts wiki pages in folders by their parents, keeping same-named pages apart", () => {
    const files = wikiFiles([
      { id: "w1", title: "設計", slug: "design", body_markdown: "top" },
      { id: "w2", title: "画面/URL", slug: "urls", parent_page_id: "w1", body_markdown: "child" },
      { id: "w3", title: "設計", slug: "design-2", body_markdown: "again" },
    ]);
    expect(files.map((file) => file.name)).toEqual(["wiki/設計.md", "wiki/設計/画面_URL.md", "wiki/設計-w3.md"]);
  });

  it("names a page's file and its pages' folder after the same page, whatever order the rows come in", () => {
    const older = {
      id: "w9",
      title: "Handbook",
      slug: "handbook",
      body_markdown: "top",
      created_at: "2026-01-01 00:00:00",
    };
    const child = { id: "w5", title: "Setup", slug: "setup", parent_page_id: "w9", body_markdown: "child" };
    const newer = {
      id: "w1",
      title: "handbook",
      slug: "handbook-2",
      body_markdown: "again",
      created_at: "2026-02-01 00:00:00",
    };
    for (const rows of [
      [older, child, newer],
      [newer, child, older],
    ]) {
      const files = new Map(wikiFiles(rows).map((file) => [file.name, new TextDecoder().decode(file.data)]));
      expect(Object.fromEntries(files)).toEqual({
        "wiki/Handbook.md": "top",
        "wiki/Handbook/Setup.md": "child",
        "wiki/handbook-w1.md": "again",
      });
    }
    // The newer one's own pages go in its own folder.
    const under = wikiFiles([
      older,
      newer,
      { id: "w7", title: "Notes", slug: "n", parent_page_id: "w1", body_markdown: "x" },
    ]);
    expect(under.map((file) => file.name)).toContain("wiki/handbook-w1/Notes.md");
  });

  it("never names a wiki file outside wiki/, whatever the slug or id holds", () => {
    const files = wikiFiles([
      { id: "w1", title: ".", slug: "../../../../Documents/notes/README", body_markdown: "x" },
      { id: "w2", title: "..", slug: "..\\..\\evil", body_markdown: "y" },
      { id: "../w3", title: "", slug: "..", body_markdown: "z" },
      { id: "w4", title: "  ", slug: "", parent_page_id: "w1", body_markdown: "c" },
    ]);
    for (const file of files) {
      expect(file.name.startsWith("wiki/")).toBe(true);
      expect(file.name.split("/")).not.toContain("..");
      expect(file.name).not.toMatch(/[\\:]/);
    }
    expect(files.map((file) => file.name)).toEqual([
      "wiki/_.._.._.._Documents_notes_README.md",
      "wiki/_.._evil.md",
      "wiki/_w3.md",
      "wiki/_.._.._.._Documents_notes_README/w4.md",
    ]);
  });

  it("makes entry names safe to extract and keeps them apart", () => {
    expect(safeEntryName("wiki/../../../etc/x.md")).toBe("wiki/etc/x.md");
    expect(safeEntryName("/abs/x.md")).toBe("abs/x.md");
    expect(safeEntryName("C:\\Windows\\x.md")).toBe("C_/Windows/x.md");
    expect(safeEntryName("a/./b\u0000\u001f/c.md")).toBe("a/b/c.md");
    expect(safeEntryName("../..")).toBe("file");
    expect(safeEntryName("wiki/設計/画面.md")).toBe("wiki/設計/画面.md");
    const data = text("");
    expect(
      withSafeEntryNames([
        { name: "wiki/a.md", data },
        { name: "wiki/./a.md", data },
        { name: "/wiki/a.md", data },
        { name: "tasks.csv", data },
      ]).map((file) => file.name),
    ).toEqual(["wiki/a.md", "wiki/a-2.md", "wiki/a-3.md", "tasks.csv"]);
  });

  it("refuses to write an entry that could land outside the extraction folder", () => {
    for (const name of ["../x.md", "wiki/../../x.md", "/x.md", "a\\b.md", "C:/x.md", "a\u0000.md"]) {
      expect(() => createZip([{ name, data: text("") }])).toThrow(/Unsafe ZIP entry name/);
    }
  });
});
