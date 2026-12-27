/**
 * An installed plugin's row and core's InstalledPlugin, both ways, for D1 and PostgreSQL alike (the same columns): the
 * one place that knows `installed_plugins`' columns (snake_case, `enabled` as 0/1).
 */
import type { InstalledPlugin } from "@projectflare/core/domain/plugin";
import type { Insertable } from "kysely";
import type { Database } from "../database";

type InstalledPluginColumns = Database["installed_plugins"];

export type InstalledPluginRow = {
  workspace_id: string;
  plugin_id: string;
  version: string;
  enabled: number | string | boolean;
  capabilities_json: string;
  settings_json: string | null;
  installed_at: string;
  updated_at: string;
};

export const installedPluginColumns = [
  "workspace_id",
  "plugin_id",
  "version",
  "enabled",
  "capabilities_json",
  "settings_json",
  "installed_at",
  "updated_at",
] as const;

export function installedPluginFromRow(row: InstalledPluginRow): InstalledPlugin {
  return {
    workspaceId: row.workspace_id,
    pluginId: row.plugin_id,
    version: row.version,
    enabled: row.enabled === true || Number(row.enabled) === 1,
    capabilitiesJson: row.capabilities_json,
    settingsJson: row.settings_json,
    installedAt: row.installed_at,
    updatedAt: row.updated_at,
  };
}

/** An install's columns; its times are the database's, as they have always been. */
export function installedPluginToRow(plugin: InstalledPlugin): Insertable<InstalledPluginColumns> {
  return {
    workspace_id: plugin.workspaceId,
    plugin_id: plugin.pluginId,
    version: plugin.version,
    enabled: plugin.enabled ? 1 : 0,
    capabilities_json: plugin.capabilitiesJson,
    settings_json: plugin.settingsJson,
  };
}
