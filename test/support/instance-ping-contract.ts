/**
 * The instance ping contract (docs/contracts/instance-ping.v1.schema.json) and the check of a document against it,
 * shared by the contract's own test and by the tests of what ProjectFlare builds and sends.
 */
import { readFileSync } from "node:fs";

const contracts = new URL("../../docs/contracts/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, contracts), "utf8")) as Record<string, any>;
export const instancePingSchema = json("instance-ping.v1.schema.json");
export const instancePingExample = () => json("instance-ping.v1.example.json");

/**
 * The part of JSON Schema this contract uses, and nothing more: a keyword it does not know is an error, so the
 * schema cannot grow a rule that this check silently skips.
 */
export function violations(rule: Record<string, any>, value: unknown, path = "$"): string[] {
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
