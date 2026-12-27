import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("seed script", () => {
  // `pnpm db:seed:local` and the end-to-end server run it with plain Node, which resolves neither directory imports
  // nor extensionless ones as Vitest does: what it imports from packages/core must not import anything itself.
  it("builds the seed SQL in plain Node", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        'const { buildSeedSql } = await import("./scripts/seed/build-seed-sql.ts"); process.stdout.write(String(buildSeedSql().length));',
      ],
      { encoding: "utf8" },
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(Number(result.stdout)).toBeGreaterThan(0);
  });
});
