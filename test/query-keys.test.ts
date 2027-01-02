import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  projectKey,
  projectQueryKey,
  projectSegment,
  projectSegmentOf,
  sessionKey,
  taskTimelineKey,
  workspaceKey,
  workspaceQueryKey,
  workspaceSegment,
} from "../apps/web/src/shared/api/query-keys";
import { sourceFiles } from "./support/source-files";

// A project's query keys are ["projects", projectId, <segment>, ...]. A slice invalidates keys another slice owns, so
// the segments come from one table (shared/api/query-keys.ts): a name typed by hand would leave an invalidation that
// matches nothing, with no compile error.
const root = join(import.meta.dirname, "../apps/web/src");
const table = "shared/api/query-keys.ts";

const typedByHand: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\[\s*["']projects["']/, reason: 'a project key starts with projectKey(), not "projects"' },
  { pattern: /projectKey\([^)]*\)\s*,\s*["']/, reason: "a project key's segment comes from projectSegment" },
  { pattern: /queryKey\[2\]/, reason: "read a project key's segment with projectSegmentOf()" },
  { pattern: /\[\s*["']workspaces["']/, reason: 'an organization key starts with workspaceKey(), not "workspaces"' },
  { pattern: /workspaceKey\([^)]*\)\s*,\s*["']/, reason: "an organization key's segment comes from workspaceSegment" },
  {
    pattern: /\[\s*["']session["']\s*\]|queryKey\[0\] [!=]== ["']session["']/,
    reason: "the session's key is sessionKey",
  },
  { pattern: /projectSegment\.taskTimeline\)/, reason: "a task's timeline key is taskTimelineKey()" },
];

describe("project query keys", () => {
  it("are built from the segment table in every slice", () => {
    const violations = sourceFiles(root)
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

  it("keeps an organization's keys, the session's and a task timeline's as the cache already holds them", () => {
    expect(workspaceKey("wks_1")).toEqual(["workspaces", "wks_1"]);
    expect(Object.values(workspaceSegment).map((segment) => workspaceQueryKey("wks_1", segment))).toEqual([
      ["workspaces", "wks_1", "projects"],
      ["workspaces", "wks_1", "members"],
      ["workspaces", "wks_1", "invitations"],
      ["workspaces", "wks_1", "announcements"],
      ["workspaces", "wks_1", "api-tokens"],
      ["workspaces", "wks_1", "onboarding"],
      ["workspaces", "wks_1", "inbox"],
      ["workspaces", "wks_1", "github-repositories"],
      ["workspaces", "wks_1", "github-webhook"],
      ["workspaces", "wks_1", "custom-emojis"],
      ["workspaces", "wks_1", "plugins"],
    ]);
    expect(sessionKey).toEqual(["session"]);
    expect(taskTimelineKey("prj_1", "tsk_1")).toEqual(["projects", "prj_1", "task-timeline", "tsk_1"]);
  });
});
