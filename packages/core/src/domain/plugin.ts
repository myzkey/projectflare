import { type Brand, invalid, parseEnum, parseId, parseText } from "./values";

/** Every capability a plugin may ask for. */
export const pluginCapabilities = [
  "tasks:read",
  "tasks:write",
  "tasks:assign",
  "projects:read",
  "projects:write",
  "notifications:write",
  "webhooks:receive",
  "webhooks:send",
  "network:request",
  "storage:kv",
  "settings:read",
  "settings:write",
  "hooks.lifecycle:register",
  "hooks.tasks:register",
  "hooks.notifications:register",
  "routes:register",
] as const;

export type PluginCapability = (typeof pluginCapabilities)[number];

export type PluginHookName = "plugin:install" | "plugin:activate" | "plugin:deactivate" | "task:created";

export type PluginRouteMethod = "GET" | "POST";

export type PluginRouteDescriptor = {
  name: string;
  method: PluginRouteMethod;
  description: string;
};

export type PluginStorageCollectionDescriptor = {
  name: string;
  indexes?: string[];
};

export type PluginDescriptor = {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  entrypoint: string;
  capabilities: PluginCapability[];
  hooks?: PluginHookName[];
  routes?: PluginRouteDescriptor[];
  storage?: PluginStorageCollectionDescriptor[];
  settingsSchema?: Record<string, unknown>;
};

/** A plugin installed in an organization; its approved capabilities and settings are the JSON they were saved as. */
export type InstalledPlugin = {
  workspaceId: string;
  pluginId: string;
  version: string;
  enabled: boolean;
  capabilitiesJson: string;
  settingsJson: string | null;
  installedAt: string;
  updatedAt: string;
};

/** An install as asked for: the values as sent, checked by the use case against the plugin's descriptor. */
export type PluginInstallInput = {
  workspaceId: string;
  pluginId: unknown;
  approvedCapabilities?: unknown;
  settings?: unknown;
};

export type PluginContext = {
  workspaceId: string;
  pluginId: string;
  version: string;
  capabilities: PluginCapability[];
  settings: Record<string, unknown>;
};

export type PluginRouteInvocation = {
  workspaceId: string;
  pluginId: string;
  routeName: string;
  method: PluginRouteMethod;
  input: Record<string, unknown>;
};

export type PluginRouteResult = {
  ok: boolean;
  status?: number;
  data: unknown;
};

export type PluginHookEvent =
  | {
      name: "plugin:install" | "plugin:activate" | "plugin:deactivate";
      workspaceId: string;
      pluginId: string;
    }
  | {
      name: "task:created";
      workspaceId: string;
      pluginId?: string;
      projectId: string;
      taskId: string;
      title: string;
      source: string | null;
    };

export function assertValidPluginId(pluginId: string): void {
  if (!/^(@[a-z0-9][a-z0-9-_.]*\/)?[a-z0-9][a-z0-9-_.]*$/.test(pluginId)) {
    throw new Error("invalid_plugin_id");
  }
}

export function hasCapabilities(
  approvedCapabilities: PluginCapability[],
  requestedCapabilities: PluginCapability[],
): boolean {
  return requestedCapabilities.every((capability) => approvedCapabilities.includes(capability));
}

export function validatePluginDescriptor(descriptor: PluginDescriptor): void {
  assertValidPluginId(descriptor.id);
  if (!descriptor.name.trim()) throw new Error("plugin_name_required");
  if (!descriptor.version.trim()) throw new Error("plugin_version_required");
  if (!descriptor.entrypoint.trim()) throw new Error("plugin_entrypoint_required");
  const capabilities = new Set(descriptor.capabilities);
  for (const route of descriptor.routes ?? []) {
    if (!capabilities.has("routes:register")) throw new Error("plugin_route_capability_required");
    if (!route.name.trim()) throw new Error("plugin_route_name_required");
  }
  if ((descriptor.hooks ?? []).length && ![...capabilities].some((capability) => capability.startsWith("hooks."))) {
    throw new Error("plugin_hook_capability_required");
  }
}

/** A plugin id as a request names it: an Id that is a valid plugin id (`invalid_plugin_id`). */
export function parsePluginId(value: unknown): PluginId {
  const id = parseId(value, {
    field: "pluginId",
    codes: {
      type: "invalid_plugin_id",
      required: "invalid_plugin_id",
      invalid: "invalid_plugin_id",
      tooLong: "invalid_plugin_id",
    },
  });
  try {
    assertValidPluginId(id);
  } catch {
    invalid("invalid_plugin_id", "pluginId");
  }
  return id as string as PluginId;
}

export type PluginId = Brand<string, "Text" | "Id" | "PluginId">;

/**
 * The capabilities a workspace admin approves: a list (left out: none) of known capabilities (`invalid_plugin_capability`)
 * that the plugin asks for (`plugin_capability_not_requested`), each once. Every one it asks for must be there
 * (`plugin_capability_consent_required`).
 */
export function parseApprovedCapabilities(value: unknown, descriptor: PluginDescriptor): PluginCapability[] {
  const field = "approvedCapabilities";
  if (value === undefined || value === null) value = [];
  if (!Array.isArray(value) || value.length > pluginCapabilities.length) invalid("invalid_plugin_capability", field);
  const approved = new Set<PluginCapability>();
  for (const capability of value as unknown[]) {
    const known = parseEnum(capability, pluginCapabilities, { field, code: "invalid_plugin_capability" });
    if (!descriptor.capabilities.includes(known)) invalid("plugin_capability_not_requested", field);
    approved.add(known);
  }
  if (!hasCapabilities([...approved], descriptor.capabilities)) invalid("plugin_capability_consent_required", field);
  return [...approved];
}

/** The most a plugin's settings may take, as JSON (docs/limits.md), and the longest string setting by default. */
export const pluginSettingsLimits = { jsonChars: 16_000, stringChars: 2_000 } as const;

/**
 * One setting in a descriptor's `settingsSchema` (a small part of JSON Schema): `{ type, enum?, maxLength?,
 * minimum?, maximum? }`, the schema itself being `{ properties: { name: setting }, required?: [names] }`.
 */
type PluginSettingSchema = {
  type?: "string" | "number" | "integer" | "boolean";
  enum?: unknown[];
  maxLength?: number;
  minimum?: number;
  maximum?: number;
};

/**
 * A plugin's settings as sent: left out (or null) is none; else a plain object of at most 16,000 characters as JSON,
 * holding only the settings the descriptor's `settingsSchema` lists, each of its type (and within its enum, length
 * and range), and every one it requires. A plugin without a schema takes no settings. 400 `invalid_plugin_settings`
 * with the setting as field (`settings.name`).
 */
export function parsePluginSettings(value: unknown, descriptor: PluginDescriptor): Record<string, unknown> | null {
  const fail = (field: string): never => invalid("invalid_plugin_settings", field);
  if (value === undefined || value === null) value = {};
  if (typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    return fail("settings");
  }
  const settings = value as Record<string, unknown>;
  if (JSON.stringify(settings).length > pluginSettingsLimits.jsonChars) fail("settings");
  const schema = (descriptor.settingsSchema ?? {}) as {
    properties?: Record<string, PluginSettingSchema>;
    required?: unknown;
  };
  const properties = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  for (const name of required) if (typeof name === "string" && !(name in settings)) fail(`settings.${name}`);
  for (const [name, setting] of Object.entries(settings)) {
    const field = `settings.${name}`;
    if (!Object.hasOwn(properties, name)) fail(field);
    const rule = properties[name] ?? {};
    if (setting === null && !required.includes(name)) continue;
    switch (rule.type) {
      case "string":
        try {
          parseText(setting, {
            field,
            max: Math.min(rule.maxLength ?? pluginSettingsLimits.stringChars, pluginSettingsLimits.stringChars),
          });
        } catch {
          fail(field);
        }
        break;
      case "number":
      case "integer":
        if (typeof setting !== "number" || !Number.isFinite(setting)) fail(field);
        if (rule.type === "integer" && !Number.isInteger(setting)) fail(field);
        if (typeof rule.minimum === "number" && (setting as number) < rule.minimum) fail(field);
        if (typeof rule.maximum === "number" && (setting as number) > rule.maximum) fail(field);
        break;
      case "boolean":
        if (typeof setting !== "boolean") fail(field);
        break;
      default:
        // A setting of no type the schema can say is refused: it would be stored unchecked.
        fail(field);
    }
    if (Array.isArray(rule.enum) && !rule.enum.includes(setting)) fail(field);
  }
  return Object.keys(settings).length ? settings : null;
}
