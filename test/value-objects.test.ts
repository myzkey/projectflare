import { describe, expect, it } from "vitest";
import { checkDate, checkTextFields } from "../packages/core/src/domain/input-checks";
import {
  isBlank,
  type CalendarDate,
  maxPosition,
  maxTextBytes,
  type Name,
  parseBoolean,
  parseCalendarDate,
  parseDateRange,
  parseEmail,
  parseEnum,
  parseHexColor,
  parseHttpUrl,
  parseId,
  parseInteger,
  parseName,
  parseOptional,
  parsePosition,
  parseText,
  type Text,
  utf8ByteLength,
} from "../packages/core/src/domain/values";
import { createTaskDependencyUseCase } from "../packages/core/src/application/usecases/manage-task-collaboration";

/** The error a parse throws, as the API would send it. */
function failure(run: () => unknown) {
  try {
    run();
  } catch (error) {
    const { code, status, details } = error as { code: string; status: number; details?: Record<string, unknown> };
    return { code, status, ...details };
  }
  throw new Error("expected a failure");
}

describe("Text", () => {
  const text = (value: unknown, max = 10, maxBytes?: number) => parseText(value, { field: "title", max, maxBytes });

  it("takes any string within its limits as it is, tab and line breaks included", () => {
    expect(text("")).toBe("");
    expect(text(" a\tb\nc\r ")).toBe(" a\tb\nc\r ");
    expect(text("絵文字😀")).toBe("絵文字😀");
  });

  it("refuses what is not a string, with the field and the generic or given code", () => {
    for (const value of [1, true, null, undefined, {}, ["a"]]) {
      expect(failure(() => text(value))).toEqual({ code: "invalid_field", status: 400, field: "title" });
    }
    expect(failure(() => parseText(5, { field: "title", max: 5, codes: { type: "invalid_task_field" } }))).toEqual({
      code: "invalid_task_field",
      status: 400,
      field: "title",
    });
  });

  it("refuses NUL, other C0 control characters and lone surrogates", () => {
    for (const value of ["a\u0000b", "\u0001", "a\u001Bb", "\u000B", "\u000C", "\uD800", "a\uDC00", "\uDBFFx"]) {
      expect(
        failure(() => text(value)),
        JSON.stringify(value),
      ).toEqual({
        code: "invalid_text",
        status: 400,
        field: "title",
      });
    }
    // A pair is one character, not two broken halves.
    expect(text("\uD83D\uDE00")).toBe("😀");
  });

  it("counts characters as UTF-16 units and bytes as UTF-8", () => {
    expect(text("x".repeat(10))).toHaveLength(10);
    expect(failure(() => text("x".repeat(11)))).toMatchObject({ code: "value_too_long", field: "title" });
    expect(utf8ByteLength("aé漢😀")).toBe(1 + 2 + 3 + 4);
    // CJK: three bytes a character, so the byte limit is what refuses it.
    expect(text("漢".repeat(3), 10, 9)).toBe("漢漢漢");
    expect(failure(() => text("漢".repeat(4), 10, 9))).toMatchObject({ code: "value_too_long" });
  });

  it("never lets a value past the database's byte limit, whatever the character limit", () => {
    const cjk = "漢".repeat(Math.floor(maxTextBytes / 3) + 1);
    expect(failure(() => parseText(cjk, { field: "body", max: 1_000_000 }))).toMatchObject({ code: "value_too_long" });
    expect(parseText("a".repeat(1_000_000), { field: "body", max: 1_000_000 })).toHaveLength(1_000_000);
  });

  it("is a branded type: a plain string does not compile where Text is expected", () => {
    const takesText = (value: Text) => value;
    const name: Name = parseName(" A ", { field: "name", max: 5 });
    // A Name is a Text.
    expect(takesText(name)).toBe("A");
    // @ts-expect-error a string has not been checked
    takesText("raw");
  });
});

describe("Name", () => {
  const name = (value: unknown) => parseName(value, { field: "name", max: 5 });

  it("trims, refuses blank and counts its length once trimmed", () => {
    expect(name("  Todo  ")).toBe("Todo");
    expect(name(" 12345 ")).toBe("12345");
    expect(failure(() => name("   "))).toEqual({ code: "value_required", status: 400, field: "name" });
    expect(failure(() => name("123456"))).toMatchObject({ code: "value_too_long" });
    expect(failure(() => name(123))).toMatchObject({ code: "invalid_field" });
  });

  it("is one line: no line breaks or tabs inside", () => {
    expect(failure(() => name("a\nb"))).toMatchObject({ code: "invalid_text" });
    expect(failure(() => name("a\tb"))).toMatchObject({ code: "invalid_text" });
    expect(failure(() => name("a\u0000"))).toMatchObject({ code: "invalid_text" });
  });

  it("answers with the codes a caller already uses", () => {
    const codes = { required: "milestone_name_required", tooLong: "milestone_name_too_long" };
    expect(failure(() => parseName("", { field: "name", max: 3, codes }))).toMatchObject({
      code: "milestone_name_required",
    });
    expect(failure(() => parseName("abcd", { field: "name", max: 3, codes }))).toMatchObject({
      code: "milestone_name_too_long",
    });
  });
});

describe("HttpUrl", () => {
  const url = (value: unknown, max?: number) => parseHttpUrl(value, { field: "externalUrl", max });

  it("takes http and https URLs, trimmed", () => {
    expect(url(" https://example.com/a?b=1 ")).toBe("https://example.com/a?b=1");
    expect(url("http://localhost:8080/x")).toBe("http://localhost:8080/x");
  });

  it("refuses other schemes, relative and broken URLs", () => {
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,x",
      "file:///etc/passwd",
      "ftp://example.com",
      "/relative",
      "example.com",
      "https://",
      "https://exa mple.com",
      "https://example.com/\u0000",
    ]) {
      expect(
        failure(() => url(value)),
        value,
      ).toMatchObject({ code: expect.stringMatching(/invalid_url|invalid_text/) });
    }
    expect(failure(() => url(1))).toMatchObject({ code: "invalid_field" });
  });

  it("is bounded: 2,000 characters unless the field says less", () => {
    const long = `https://example.com/${"a".repeat(2_000)}`;
    expect(failure(() => url(long))).toMatchObject({ code: "value_too_long" });
    expect(failure(() => url("https://example.com/abc", 10))).toMatchObject({ code: "value_too_long" });
  });
});

describe("Email", () => {
  const email = (value: unknown) => parseEmail(value, { field: "email" });

  it("trims and lowers the case", () => {
    expect(email("  Ada.Lovelace@Example.COM ")).toBe("ada.lovelace@example.com");
  });

  it("refuses what is not an address, or past 254 characters", () => {
    for (const value of ["", "ada", "ada@", "@example.com", "ada@example", "a b@example.com", "ada@ex..com"]) {
      expect(
        failure(() => email(value)),
        value,
      ).toMatchObject({ code: "invalid_email", field: "email" });
    }
    expect(failure(() => email(`${"a".repeat(250)}@example.com`))).toMatchObject({ code: "invalid_email" });
    expect(failure(() => email("a\u0000@example.com"))).toMatchObject({ code: "invalid_email" });
    expect(failure(() => email(5))).toMatchObject({ code: "invalid_field" });
  });
});

describe("CalendarDate and DateRange", () => {
  const date = (value: unknown) => parseCalendarDate(value, { field: "dueOn" });

  it("takes real days, and the date of a date and time", () => {
    expect(date("2026-02-28")).toBe("2026-02-28");
    expect(date("2028-02-29")).toBe("2028-02-29");
    expect(date("2026-12-23T00:00:00Z")).toBe("2026-12-23");
    expect(date("2026-12-23 10:00:00+09:00")).toBe("2026-12-23");
    expect(date("2026-12-23T10:00:00.123+0900")).toBe("2026-12-23");
  });

  it("refuses days that do not exist instead of rolling them over", () => {
    for (const value of ["2026-02-31", "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-01-00"]) {
      expect(
        failure(() => date(value)),
        value,
      ).toEqual({ code: "invalid_date", status: 400, field: "dueOn" });
    }
  });

  it("refuses other shapes and types", () => {
    for (const value of ["tomorrow", "2026/01/01", "26-01-01", "2026-1-1", "2026-01-01junk", "", 20260101, null]) {
      expect(
        failure(() => date(value)),
        String(value),
      ).toMatchObject({ code: "invalid_date" });
    }
    expect(failure(() => parseCalendarDate("x", { field: "dueOn", code: "milestone_due_invalid" }))).toMatchObject({
      code: "milestone_due_invalid",
    });
  });

  it("keeps two dates in order", () => {
    const d = (value: string) => value as CalendarDate;
    expect(parseDateRange(d("2026-01-01"), d("2026-01-01"))).toEqual({ start: "2026-01-01", end: "2026-01-01" });
    expect(parseDateRange(null, d("2026-01-01"))).toEqual({ start: null, end: "2026-01-01" });
    expect(failure(() => parseDateRange(d("2026-01-02"), d("2026-01-01")))).toEqual({
      code: "due_before_start",
      status: 400,
      field: "dueOn",
    });
  });
});

describe("numbers, booleans, enums and ids", () => {
  it("takes whole numbers in range only", () => {
    const int = (value: unknown) => parseInteger(value, { field: "n", min: 0, max: 10 });
    expect(int(0)).toBe(0);
    expect(int(10)).toBe(10);
    for (const value of [Number.NaN, Infinity, 1.5, -1, 11, 1e20, "3", null, true]) {
      expect(
        failure(() => int(value)),
        String(value),
      ).toEqual({ code: "invalid_field", status: 400, field: "n" });
    }
    expect(parsePosition(1, { field: "position" })).toBe(1);
    expect(failure(() => parsePosition(0, { field: "position" }))).toMatchObject({ code: "invalid_field" });
    expect(failure(() => parsePosition(maxPosition + 1, { field: "position" }))).toMatchObject({
      field: "position",
    });
    expect(failure(() => parsePosition(3e9, { field: "position" }))).toMatchObject({ field: "position" });
  });

  it("takes only real booleans: the string false is not true", () => {
    expect(parseBoolean(true, { field: "isDone" })).toBe(true);
    expect(parseBoolean(false, { field: "isDone" })).toBe(false);
    for (const value of ["false", "true", 0, 1, null, "", {}]) {
      expect(
        failure(() => parseBoolean(value, { field: "isDone" })),
        String(value),
      ).toMatchObject({
        code: "invalid_field",
        field: "isDone",
      });
    }
  });

  it("takes a colour as #rrggbb only, in lower case", () => {
    expect(parseHexColor("#16A34A", { field: "color" })).toBe("#16a34a");
    for (const value of ["red", "#fff", "16a34a", "#16a34a ", "#16a34g", "", 5, null, {}]) {
      expect(
        failure(() => parseHexColor(value, { field: "color" })),
        String(value),
      ).toMatchObject({ code: "invalid_field", field: "color", status: 400 });
    }
    expect(failure(() => parseHexColor("red", { field: "color", code: "category_color_invalid" }))).toMatchObject({
      code: "category_color_invalid",
    });
  });

  it("tells a field sent blank from one sent", () => {
    expect([undefined, null, "", "  ", "\n"].map(isBlank)).toEqual([true, true, true, true, true]);
    expect([" a ", 0, false, [], {}].map(isBlank)).toEqual([false, false, false, false, false]);
  });

  it("takes one of the allowed values exactly", () => {
    expect(parseEnum("board", ["board", "list"], { field: "layout" })).toBe("board");
    expect(failure(() => parseEnum("Board", ["board", "list"], { field: "layout" }))).toMatchObject({
      code: "invalid_field",
    });
    expect(failure(() => parseEnum(1, ["board"], { field: "layout", code: "view_layout_invalid" }))).toMatchObject({
      code: "view_layout_invalid",
    });
  });

  it("takes a short id, trimmed", () => {
    expect(parseId(" tsk_a ", { field: "taskId" })).toBe("tsk_a");
    expect(failure(() => parseId(" ", { field: "taskId" }))).toMatchObject({ code: "value_required" });
    expect(failure(() => parseId(1, { field: "taskId" }))).toMatchObject({ code: "invalid_field" });
    expect(failure(() => parseId("x".repeat(201), { field: "taskId" }))).toMatchObject({ code: "value_too_long" });
    expect(failure(() => parseId("a\u0000", { field: "taskId" }))).toMatchObject({ code: "invalid_text" });
  });

  it("tells left out from cleared", () => {
    const parse = (value: unknown) => parseCalendarDate(value, { field: "dueOn" });
    expect(parseOptional(undefined, parse)).toBeUndefined();
    expect(parseOptional(null, parse)).toBeNull();
    expect(parseOptional("", parse)).toBeNull();
    expect(parseOptional("2026-01-02", parse)).toBe("2026-01-02");
  });
});

describe("the older checks delegate to the value objects", () => {
  it("checkTextFields refuses control characters and broken text for every caller", () => {
    expect(() => checkTextFields({ body: "ok\n" }, { body: 10 })).not.toThrow();
    expect(failure(() => checkTextFields({ body: "a\u0000" }, { body: 10 }))).toMatchObject({
      code: "invalid_text",
      field: "body",
    });
    expect(failure(() => checkTextFields({ body: "\uD800" }, { body: null }))).toMatchObject({ code: "invalid_text" });
    expect(failure(() => checkTextFields({ body: 1 }, { body: null }))).toMatchObject({ code: "invalid_field" });
  });

  it("checkDate is the strict calendar date, passing empty values through", () => {
    expect(checkDate(undefined, "dueOn")).toBeUndefined();
    expect(checkDate(null, "dueOn")).toBeNull();
    expect(checkDate("", "dueOn")).toBe("");
    expect(checkDate("2026-12-23T00:00:00Z", "dueOn")).toBe("2026-12-23");
    expect(failure(() => checkDate("2026-02-31", "dueOn"))).toMatchObject({ code: "invalid_date" });
  });
});

describe("task dependencies", () => {
  const ports = (dependencies: { taskId: string; dependsOnTaskId: string }[]) => {
    const created: unknown[] = [];
    return {
      created,
      ports: {
        clock: { now: () => "2026-12-27T00:00:00.000Z" },
        ids: { create: () => "id" },
        collaboration: {
          findTaskProjectId: async () => "prj_a",
          listProjectDependencies: async () =>
            dependencies.map((item) => ({ ...item, createdAt: "2026-12-27T00:00:00.000Z" })),
          dependencyVersion: async () => 0,
          createDependency: async (dependency: unknown) => {
            created.push(dependency);
            return true;
          },
        },
      } as unknown as Parameters<typeof createTaskDependencyUseCase>[1],
    };
  };

  it("refuses a link that closes a loop, directly or through other tasks", async () => {
    const chain = ports([
      { taskId: "a", dependsOnTaskId: "b" },
      { taskId: "b", dependsOnTaskId: "c" },
    ]);
    await expect(createTaskDependencyUseCase({ taskId: "b", dependsOnTaskId: "a" }, chain.ports)).rejects.toMatchObject(
      { code: "dependency_cycle", status: 400 },
    );
    await expect(createTaskDependencyUseCase({ taskId: "c", dependsOnTaskId: "a" }, chain.ports)).rejects.toMatchObject(
      { code: "dependency_cycle" },
    );
    // Not a loop: another branch.
    await createTaskDependencyUseCase({ taskId: "a", dependsOnTaskId: "c" }, chain.ports);
    expect(chain.created).toHaveLength(1);
  });

  it("refuses an id that is not a string, and a new link past the project's limit", async () => {
    const empty = ports([]);
    await expect(createTaskDependencyUseCase({ taskId: "a", dependsOnTaskId: 1 }, empty.ports)).rejects.toMatchObject({
      code: "invalid_field",
      details: { field: "dependsOnTaskId" },
    });
    await expect(createTaskDependencyUseCase({ taskId: "a", dependsOnTaskId: " " }, empty.ports)).rejects.toMatchObject(
      { code: "depends_on_task_id_required" },
    );
    const full = ports(Array.from({ length: 5_000 }, (_, i) => ({ taskId: `t${i}`, dependsOnTaskId: `u${i}` })));
    await expect(createTaskDependencyUseCase({ taskId: "a", dependsOnTaskId: "b" }, full.ports)).rejects.toMatchObject({
      code: "dependency_limit_reached",
      status: 409,
      details: { limit: "dependenciesPerProject", max: 5_000 },
    });
    // The same link again is not a new one: answered as made, with nothing to write.
    await expect(
      createTaskDependencyUseCase({ taskId: "t1", dependsOnTaskId: "u1" }, full.ports),
    ).resolves.toMatchObject({ taskId: "t1", dependsOnTaskId: "u1" });
    expect(full.created).toHaveLength(0);
  });
});
