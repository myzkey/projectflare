import { describe, expect, it } from "vitest";
import { validateArguments } from "../packages/core/src/mcp-api/protocol";
import { projectFlareMcpTools } from "../packages/core/src/mcp-api/schema";

const tool = (name: string) => {
  const found = projectFlareMcpTools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(name);
  return found;
};

describe("MCP arguments", () => {
  const update = tool("projectflare.tasks.update");

  it("holds the published schema's enums, ranges and lengths", () => {
    expect(validateArguments(update, { taskId: "tsk_1", priority: "P0" })).toBe("invalid_argument:priority");
    expect(validateArguments(update, { taskId: "tsk_1", progress: 101 })).toBe("invalid_argument:progress");
    expect(validateArguments(update, { taskId: "tsk_1", progress: -1 })).toBe("invalid_argument:progress");
    expect(validateArguments(update, { taskId: "", title: "x" })).toBe("invalid_argument:taskId");
    expect(validateArguments(update, { taskId: "tsk_1", expectedVersion: 0 })).toBe("invalid_argument:expectedVersion");
    expect(validateArguments(tool("projectflare.comments.create"), { taskId: "tsk_1", body: "" })).toBe(
      "invalid_argument:body",
    );
  });

  it("takes values inside them, and null where the schema allows it", () => {
    expect(validateArguments(update, { taskId: "tsk_1", priority: "urgent", progress: 100, dueOn: null })).toBeNull();
    expect(validateArguments(tool("projectflare.tasks.assign"), { taskId: "tsk_1", assigneeUserId: null })).toBeNull();
  });
});
