import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { projectKey, projectQueryKey, projectSegment, projectSegmentOf } from "../apps/web/src/shared/api/query-keys";

// A project's query keys are ["projects", projectId, <segment>, ...]. A slice invalidates keys another slice owns, so
// the segments come from one table (shared/api/query-keys.ts): a name typed by hand would leave an invalidation that
// matches nothing, with no compile error.
const root = join(import.meta.dirname, "../apps/web/src");
const table = "shared/api/query-keys.ts";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [],
  );
}

const typedByHand: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\[\s*["']projects["']/, reason: 'a project key starts with projectKey(), not "projects"' },
  { pattern: /projectKey\([^)]*\)\s*,\s*["']/, reason: "a project key's segment comes from projectSegment" },
  { pattern: /queryKey\[2\]/, reason: "read a project key's segment with projectSegmentOf()" },
];

describe("project query keys", () => {
  it("are built from the segment table in every slice", () => {
    const violations = files(root)
      .filter((file) => relative(root, file) !== table)
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            typedByHand
              .filter(({ pattern }) => pattern.test(line))
              .map(({ reason }) => `${relative(root, file)}:${index + 1} ${reason}`),
          ),
      );
    expect(violations).toEqual([]);
  });

  it("names each kind of data once", () => {
    const names = Object.values(projectSegment);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps the keys the cache already holds", () => {
    expect(projectKey("prj_1")).toEqual(["projects", "prj_1"]);
    expect(projectQueryKey("prj_1", projectSegment.taskTimeline)).toEqual(["projects", "prj_1", "task-timeline"]);
    expect(projectSegmentOf(["projects", "prj_1", "members"])).toBe(projectSegment.members);
    expect(projectSegmentOf(["workspaces", "wks_1", "members"])).toBeUndefined();
  });
});
