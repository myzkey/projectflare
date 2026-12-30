/**
 * Remote MCP over Streamable HTTP, stateless: each POST carries one JSON-RPC message and gets one JSON answer.
 * No sessions and no server-sent events (GET answers 405), which the transport allows.
 */
import { ApplicationError } from "../domain/errors";
import { type McpToolDescriptor, projectFlareMcpTools } from "./schema";

export const supportedProtocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const latestProtocolVersion = supportedProtocolVersions[0];
/** A client that sends no MCP-Protocol-Version header speaks this version (per the specification). */
const defaultProtocolVersion = "2025-03-26";

export const rpcErrors = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

type JsonRpcId = string | number | null;

export type McpReply = { status: number; body: unknown | null };

export type McpContext = {
  protocolVersionHeader: string | null;
  serverVersion: string;
  /** Runs a tool and returns its data. Throws ApplicationError for refusals and invalid input. */
  callTool(tool: McpToolDescriptor, args: Record<string, unknown>): Promise<unknown>;
  /** The tools the caller may see (a read-only token does not list write tools). */
  tools: McpToolDescriptor[];
  /** The code a known tool the caller may not see is refused with: `token_read_only` unless said otherwise. */
  withheldCode?(tool: McpToolDescriptor): string;
  /**
   * Told of a write tool's call that is refused before callTool runs (not among the caller's tools, or arguments
   * that do not fit its schema), so that it can be audited like a write refused by callTool itself.
   */
  writeRefused?(tool: McpToolDescriptor, args: Record<string, unknown>, code: string, status: number): Promise<void>;
};

export function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown) {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } };
}

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

/** Handles one parsed JSON-RPC message. */
export async function handleMcpMessage(message: unknown, context: McpContext): Promise<McpReply> {
  if (Array.isArray(message)) {
    return { status: 400, body: rpcError(null, rpcErrors.invalidRequest, "Batching is not supported") };
  }
  if (!message || typeof message !== "object") {
    return { status: 400, body: rpcError(null, rpcErrors.invalidRequest, "Invalid request") };
  }
  const { jsonrpc, id, method, params } = message as Record<string, unknown>;
  const hasId = typeof id === "string" || typeof id === "number";
  if (jsonrpc !== "2.0" || typeof method !== "string") {
    return { status: 400, body: rpcError(hasId ? id : null, rpcErrors.invalidRequest, "Invalid request") };
  }
  // Notifications (no id) and responses get no answer.
  if (!hasId) return { status: 202, body: null };

  const version = context.protocolVersionHeader ?? defaultProtocolVersion;
  if (method !== "initialize" && !(supportedProtocolVersions as readonly string[]).includes(version)) {
    return {
      status: 400,
      body: rpcError(id, rpcErrors.invalidRequest, "Unsupported protocol version", {
        supported: supportedProtocolVersions,
      }),
    };
  }

  const args = (params && typeof params === "object" ? params : {}) as Record<string, unknown>;
  switch (method) {
    case "initialize": {
      const requested = typeof args.protocolVersion === "string" ? args.protocolVersion : null;
      const protocolVersion =
        requested && (supportedProtocolVersions as readonly string[]).includes(requested)
          ? requested
          : latestProtocolVersion;
      return {
        status: 200,
        body: rpcResult(id, {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "projectflare", title: "ProjectFlare", version: context.serverVersion },
          instructions:
            "ProjectFlare project management. Start with projectflare.projects.list, then work with tasks, comments and wiki pages of a project. Ids come from earlier results.",
        }),
      };
    }
    case "ping":
      return { status: 200, body: rpcResult(id, {}) };
    case "tools/list":
      return {
        status: 200,
        body: rpcResult(id, {
          tools: context.tools.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: { readOnlyHint: tool.access === "read", destructiveHint: false, openWorldHint: false },
          })),
        }),
      };
    case "tools/call":
      return { status: 200, body: rpcResult(id, await callTool(args, context)) };
    default:
      return { status: 404, body: rpcError(id, rpcErrors.methodNotFound, `Method not found: ${method}`) };
  }
}

const pageMark = Symbol("mcp page");
type McpPage = { items: unknown[]; hasMore: boolean; nextCursor: string | null; [pageMark]: true };

/**
 * A page of a list tool's results. Its text is the items, as a list tool has always answered; its structured
 * content adds `hasMore` and `nextCursor` (pass it as `cursor` for the next page).
 */
export function mcpPage(page: { items: unknown[]; hasMore: boolean; nextCursor: string | null }): McpPage {
  return { ...page, [pageMark]: true };
}

function isPage(data: unknown): data is McpPage {
  return typeof data === "object" && data !== null && pageMark in data;
}

/**
 * Tool failures are results with isError, so the model can read and react to them;
 * only an unknown tool is a protocol error.
 */
async function callTool(params: Record<string, unknown>, context: McpContext) {
  const name = typeof params.name === "string" ? params.name : "";
  const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<
    string,
    unknown
  >;
  const refuse = async (tool: McpToolDescriptor, code: string, status: number) => {
    if (tool.access === "write") await context.writeRefused?.(tool, args, code, status);
    return toolError(code, status);
  };
  const tool = context.tools.find((candidate) => candidate.name === name);
  if (!tool) {
    const known = projectFlareMcpTools.find((candidate) => candidate.name === name);
    return known
      ? refuse(known, context.withheldCode?.(known) ?? "token_read_only", 403)
      : toolError("unknown_tool", 404);
  }
  const invalid = validateArguments(tool, args);
  if (invalid) return refuse(tool, invalid, 400);
  try {
    const data = await context.callTool(tool, args);
    if (isPage(data)) {
      const { items, hasMore, nextCursor } = data;
      return {
        content: [{ type: "text", text: JSON.stringify(items) }],
        structuredContent: { items, hasMore, nextCursor },
        isError: false,
      };
    }
    const structured = Array.isArray(data) ? { items: data } : (data ?? {});
    return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: structured, isError: false };
  } catch (error) {
    if (error instanceof ApplicationError) return toolError(error.code, error.status, error.details);
    throw error;
  }
}

function toolError(code: string, status: number, details?: Record<string, unknown>) {
  return {
    content: [{ type: "text", text: `Error: ${code}${details ? ` ${JSON.stringify(details)}` : ""}` }],
    structuredContent: { error: { code, status, ...(details ? { details } : {}) } },
    isError: true,
  };
}

/** Checks required properties, unknown properties and JSON types. Value rules are left to the use cases. */
export function validateArguments(tool: McpToolDescriptor, args: Record<string, unknown>): string | null {
  const schema = tool.inputSchema as {
    properties: Record<string, PropertySchema>;
    required?: string[];
  };
  for (const key of schema.required ?? []) {
    if (args[key] === undefined) return `missing_argument:${key}`;
  }
  for (const [key, value] of Object.entries(args)) {
    const property = schema.properties[key];
    if (!property) return `unknown_argument:${key}`;
    const types = Array.isArray(property.type) ? property.type : property.type ? [property.type] : [];
    if (types.length && !types.some((type) => matchesType(type, value))) return `invalid_argument:${key}`;
    if (
      property.items?.type &&
      Array.isArray(value) &&
      !value.every((item) => matchesType(property.items?.type ?? "", item))
    ) {
      return `invalid_argument:${key}`;
    }
    // The published schema's limits hold too: an enum, a range, a shortest length, a pattern.
    if (value !== null && !withinLimits(property, value)) return `invalid_argument:${key}`;
  }
  return null;
}

type PropertySchema = {
  type?: string | string[];
  items?: { type?: string };
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
};

function withinLimits(property: PropertySchema, value: unknown) {
  if (property.enum && !property.enum.includes(value)) return false;
  if (typeof value === "number") {
    if (property.minimum !== undefined && value < property.minimum) return false;
    if (property.maximum !== undefined && value > property.maximum) return false;
  }
  if (typeof value === "string") {
    if (property.minLength !== undefined && value.length < property.minLength) return false;
    if (property.maxLength !== undefined && value.length > property.maxLength) return false;
    if (property.pattern !== undefined && !new RegExp(property.pattern).test(value)) return false;
  }
  return true;
}

function matchesType(type: string, value: unknown) {
  switch (type) {
    case "null":
      return value === null;
    case "integer":
      return Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "array":
      return Array.isArray(value);
    case "object":
      return Boolean(value) && typeof value === "object" && !Array.isArray(value);
    default:
      return typeof value === type;
  }
}
