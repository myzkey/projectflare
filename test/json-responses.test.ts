import { describe, expect, it } from "vitest";
import { json, jsonError } from "../packages/cloudflare/src/presentation/http/responses";

// The implementation before the loop-and-cache rewrite, kept as the oracle.
function oldCamelCaseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(oldCamelCaseKeys);
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [oldToCamelCase(key), oldCamelCaseKeys(child)]),
  );
}

function oldToCamelCase(key: string): string {
  return key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

class Point {
  x_pos = 1;
  y_pos = 2;
  get hidden_getter() {
    return "on prototype";
  }
}

const inherited = Object.create({ inherited_key: 1 }) as Record<string, unknown>;
inherited.own_key = 2;

const sparse: unknown[] = [1];
sparse[3] = { late_key: true };

const cases: Record<string, unknown> = {
  "task-like row": {
    id: "t1",
    project_id: "p1",
    task_key: "PF-1",
    status_id: null,
    due_date: "2026-12-28",
    estimate_minutes: 30,
    is_archived: false,
    labels: [{ label_id: "l1", color_hex: "#fff" }],
    custom_fields: { field_one: { nested_value: [1, "two", null] } },
  },
  "keys already camelCase": { projectId: "p", taskKey: "PF-1", alreadyDone: { innerKey: 1 } },
  "leading and trailing underscores": { _id: 1, __private: 2, trailing_: 3, _: 4, __: 5, a__b: 6, a___b: 7 },
  digits: { a_1: 1, a_1b: 2, field_2_name: 3, "1_a": 4, "0": 5, "10": 6 },
  "upper case after underscore": { a_B: 1, A_b: 2, API_key: 3, x_Y_z: 4 },
  "non-ascii and symbols": { 日本_語: 1, a_é: 2, "a-b_c": 3, "a.b_c": 4, "": 5, " _a": 6 },
  "colliding keys": { a_b: 1, aB: 2, c_d: 3 },
  "colliding keys reversed": { aB: 2, a_b: 1 },
  "__proto__ key from JSON": JSON.parse('{"__proto__": {"polluted_key": 1}, "safe_key": 2}'),
  "null, undefined, booleans and numbers": {
    a_null: null,
    an_undefined: undefined,
    zero_value: 0,
    empty_text: "",
    f: false,
    n: Number.NaN,
  },
  "dates stay dates": { created_at: new Date("2026-12-28T00:00:00.000Z"), nested_dates: [new Date(0)] },
  "class instance": { point_value: new Point() },
  "inherited enumerable keys": { holder_key: inherited },
  "sparse array": { items_list: sparse },
  "top-level array": [{ row_id: 1 }, [{ deep_row: [{ deeper_key: 2 }] }], null, "text_value", 3],
  "top-level primitives": "snake_case_string",
  "top-level null": null,
  "map and set": { a_map: new Map([["map_key", 1]]), a_set: new Set([1]) },
  "object with toJSON": { custom_json: { inner_key: 1, toJSON: () => "x" } },
  "nested deep": { level_one: { level_two: { level_three: { level_four: [{ level_five: "end" }] } } } },
};

describe("REST JSON responses", () => {
  it.each(Object.entries(cases))("match the old camelCase conversion: %s", async (_name, value) => {
    const response = json(value);
    const text = await response.text();
    expect(text).toBe(JSON.stringify(oldCamelCaseKeys(value)));
  });

  it("match the old conversion on generated keys, past the key cache limit", async () => {
    const letters = "ab_Z1é_";
    const value: Record<string, number> = {};
    let seed = 7;
    for (let index = 0; index < 6000; index++) {
      let key = "";
      const length = 1 + (index % 9);
      for (let at = 0; at < length; at++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        key += letters[seed % letters.length];
      }
      value[`${key}_${index}`] = index;
    }
    // Twice, so the second pass reads keys from the cache.
    for (let pass = 0; pass < 2; pass++) {
      expect(await json([value]).text()).toBe(JSON.stringify(oldCamelCaseKeys([value])));
    }
  });

  it("are compact, not indented", async () => {
    const text = await json({ project_id: "p1", task_list: [{ task_key: "PF-1" }] }).text();
    expect(text).toBe('{"projectId":"p1","taskList":[{"taskKey":"PF-1"}]}');
    expect(await jsonError("not_found", 404, { resource_id: "x" }).json()).toEqual({
      error: "not_found",
      resourceId: "x",
    });
  });

  it("do not let a __proto__ key change the prototype", async () => {
    const parsed = JSON.parse(await json(JSON.parse('{"__proto__": {"polluted_key": 1}}')).text()) as object;
    expect(parsed).toEqual({ _Proto__: { pollutedKey: 1 } });
    expect(({} as Record<string, unknown>).pollutedKey).toBeUndefined();
  });
});
