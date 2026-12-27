/**
 * How HTTP shows an installed plugin: core's InstalledPlugin as the JSON clients have always read (snake_case keys,
 * which `json()` turns into camelCase on the way out, as it does for every answer; `enabled` as 0 or 1, the approved
 * capabilities and settings as the JSON text they were saved as). The one place that knows this shape.
 */
import type { InstalledPlugin, PluginDescriptor } from "@projectflare/core/domain/plugin";

export type InstalledPluginJson = {
  workspace_id: string;
  plugin_id: string;
  version: string;
  enabled: 0 | 1;
  capabilities_json: string;
  settings_json: string | null;
  installed_at: string;
  updated_at: string;
};

export function presentInstalledPlugin(plugin: InstalledPlugin): InstalledPluginJson {
  return {
    workspace_id: plugin.workspaceId,
    plugin_id: plugin.pluginId,
    version: plugin.version,
    enabled: plugin.enabled ? 1 : 0,
    capabilities_json: plugin.capabilitiesJson,
    settings_json: plugin.settingsJson,
    installed_at: plugin.installedAt,
    updated_at: plugin.updatedAt,
  };
}

/** The organization's plugins, each with its catalog entry (null once the catalog no longer has it). */
export function presentInstalledPlugins(plugins: Array<InstalledPlugin & { descriptor: PluginDescriptor | null }>) {
  return plugins.map((plugin) => ({ ...presentInstalledPlugin(plugin), descriptor: plugin.descriptor }));
}
