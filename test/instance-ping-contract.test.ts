import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const contracts = new URL("../docs/contracts/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, contracts), "utf8")) as Record<string, any>;
const schema = json("instance-ping.v1.schema.json");
const example = () => json("instance-ping.v1.example.json");

/**
 * The part of JSON Schema this contract uses, and nothing more: a keyword it does not know is an error, so the
 * schema cannot grow a rule that this check silently skips.
 */
function violations(rule: Record<string, any>, value: unknown, path = "$"): string[] {
  const found: string[] = [];
  for (const [keyword, expected] of Object.entries(rule)) {
    if (["$schema", "$id", "title", "description", "properties", "additionalProperties"].includes(keyword)) continue;
    if (keyword === "type") {
      const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
      if (actual !== expected) found.push(`${path}: not ${expected}`);
    } else if (keyword === "const") {
      if (value !== expected) found.push(`${path}: not ${JSON.stringify(expected)}`);
    } else if (keyword === "enum") {
      if (!(expected as unknown[]).includes(value)) found.push(`${path}: not one of ${expected.join(", ")}`);
    } else if (keyword === "pattern") {
      if (typeof value === "string" && !new RegExp(expected, "u").test(value)) found.push(`${path}: bad format`);
    } else if (keyword === "maxLength") {
      if (typeof value === "string" && [...value].length > expected) found.push(`${path}: too long`);
    } else if (keyword === "required") {
      for (const field of expected as string[]) {
        if (!Object.hasOwn((value ?? {}) as object, field)) found.push(`${path}.${field}: missing`);
      }
    } else {
      throw new Error(`The contract test does not know the schema keyword "${keyword}"`);
    }
  }
  if (rule.properties && typeof value === "object" && value !== null && !Array.isArray(value)) {
    for (const [field, fieldValue] of Object.entries(value)) {
      const fieldRule = rule.properties[field];
      if (fieldRule) found.push(...violations(fieldRule, fieldValue, `${path}.${field}`));
      else if (rule.additionalProperties === false) found.push(`${path}.${field}: unknown field`);
    }
  }
  return found;
}

const refused = (change: (document: Record<string, any>) => void) => {
  const document = example();
  change(document);
  return violations(schema, document).length > 0;
};

describe("the instance ping contract", () => {
  it("accepts the published example", () => {
    expect(violations(schema, example())).toEqual([]);
  });

  it("is exactly the six fields of the report, all required, and allows no other", () => {
    const fields = ["build", "database", "instanceId", "releaseChannel", "schemaVersion", "version"];
    expect(Object.keys(schema.properties).sort()).toEqual(fields);
    expect([...schema.required].sort()).toEqual(fields);
    expect(Object.keys(example()).sort()).toEqual(fields);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.schemaVersion.const).toBe(1);
    expect(schema.properties.database.enum).toEqual(["d1", "postgresql"]);
    for (const field of fields) expect(refused((document) => delete document[field])).toBe(true);
    for (const field of ["hostname", "email", "url", "ip", "userCount", "diagnostics"]) {
      expect(refused((document) => (document[field] = "x"))).toBe(true);
    }
  });

  it("bounds every string and leaves no free text", () => {
    for (const [field, rule] of Object.entries<Record<string, any>>(schema.properties)) {
      if (rule.const !== undefined || rule.enum) continue;
      expect(rule.type, field).toBe("string");
      expect(rule.maxLength, field).toBeLessThanOrEqual(36);
      expect(rule.pattern, field).toMatch(/^\^.*\$$/);
    }
  });

  it("refuses values the contract does not allow", () => {
    expect(refused((document) => (document.schemaVersion = 2))).toBe(true);
    expect(refused((document) => (document.schemaVersion = "1"))).toBe(true);
    // Not a version 4 UUID, upper case, and something that only contains one.
    expect(refused((document) => (document.instanceId = "3f2b8c1e-5d47-1a9b-8e6f-0c1d2a3b4c5d"))).toBe(true);
    expect(refused((document) => (document.instanceId = "3F2B8C1E-5D47-4A9B-8E6F-0C1D2A3B4C5D"))).toBe(true);
    expect(refused((document) => (document.instanceId = `x${document.instanceId}`))).toBe(true);
    expect(refused((document) => (document.instanceId = 7))).toBe(true);
    expect(refused((document) => (document.version = "v0.1.2"))).toBe(true);
    expect(refused((document) => (document.version = "0.1.2-beta.1"))).toBe(true);
    expect(refused((document) => (document.version = "0.1.123456"))).toBe(true);
    expect(refused((document) => (document.build = "0123456789AB"))).toBe(true);
    expect(refused((document) => (document.build = "0123456789abc"))).toBe(true);
    expect(refused((document) => (document.build = "https://a.io"))).toBe(true);
    expect(refused((document) => (document.database = "mysql"))).toBe(true);
    expect(refused((document) => (document.database = null))).toBe(true);
    expect(refused((document) => (document.releaseChannel = "beta"))).toBe(true);
    expect(violations(schema, null).length).toBeGreaterThan(0);
    expect(violations(schema, [example()]).length).toBeGreaterThan(0);
  });
});
