import { describe, expect, it } from "vitest";
import { parseRoute, routePath } from "../apps/web/src/shared/routing";

describe("routes", () => {
  it.each([
    ["/", { view: "overview", projectId: null, taskId: null }],
    ["/projects", { view: "projects", projectId: null, taskId: null }],
    ["/projects/prj_1", { view: "overview", projectId: "prj_1", taskId: null }],
    ["/projects/prj_1/tasks", { view: "tasks", projectId: "prj_1", taskId: null }],
    ["/projects/prj_1/gantt", { view: "plan", projectId: "prj_1", taskId: null }],
    ["/projects/prj_1/tasks/tsk_9", { view: "task", projectId: "prj_1", taskId: "tsk_9" }],
    ["/projects/prj_1/unknown", { view: "overview", projectId: "prj_1", taskId: null }],
  ])("parses %s", (path, route) => {
    expect(parseRoute(path)).toEqual(route);
  });

  it("builds paths that parse back to the same route", () => {
    for (const path of ["/projects", "/projects/prj_1", "/projects/prj_1/board", "/projects/prj_1/tasks/tsk_9"]) {
      expect(routePath(parseRoute(path))).toBe(path);
    }
  });
});
