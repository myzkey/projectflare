import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../packages/admin/src/api";

/** The client's rename before it was a loop with a cache: a regex per key. */
function regexSnakeCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(regexSnakeCaseKeys);
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
      regexSnakeCaseKeys(child),
    ]),
  );
}

/** What the client gives for an answer of `text`. */
async function answered(text: string) {
  vi.stubGlobal("fetch", async () => new Response(text, { headers: { "content-type": "application/json" } }));
  return api.task("tsk_1");
}

describe("the client's answer keys", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("are renamed to snake_case exactly as the regex did", async () => {
    const answers = [
      { id: "a", projectId: "p", assigneeUserId: null, tags: ["x"], statusPosition: 2, createdAt: "2026-01-01" },
      { nested: [{ deepKeyName: { ABC: 1, aB2c: [{ x1Y: true }] } }, [1, "two", null]], already_snake: 1 },
      { "": 0, _leading: 1, trailing_: 2, "with space Key": 3, ÄbcDé: 4, ключКлюч: 5, aBC: { Z: 6 } },
      { view: { state: { filters: { dueOn: "x", due_on: "y" } } } },
      [],
      "text",
      null,
      42,
    ];
    for (const answer of answers) {
      const text = JSON.stringify(answer);
      expect(await answered(text)).toEqual(regexSnakeCaseKeys(JSON.parse(text)));
    }
  });

  it("keep a __proto__ key as a key, not the object's prototype", async () => {
    const text = '{"__proto__":{"polluted":true},"safeKey":1}';
    const got = (await answered(text)) as Record<string, unknown>;
    expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
    expect(Object.keys(got)).toEqual(["__proto__", "safe_key"]);
    expect(got).toEqual(regexSnakeCaseKeys(JSON.parse(text)));
  });

  it("give the same keys the second time, from the cache", async () => {
    const text = JSON.stringify(Array.from({ length: 3 }, () => ({ milestoneDueOn: 1, categoryColor: 2 })));
    expect(await answered(text)).toEqual(await answered(text));
    expect(await answered(text)).toEqual(regexSnakeCaseKeys(JSON.parse(text)));
  });
});
