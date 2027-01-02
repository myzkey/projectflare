import { describe, expect, it } from "vitest";
import {
  instancePingExample as example,
  instancePingSchema as schema,
  violations,
} from "./support/instance-ping-contract";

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
