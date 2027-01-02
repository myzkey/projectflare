import type { InstalledPlugin } from "@projectflare/core/domain/plugin";
import type { PluginRepository } from "@projectflare/core/ports/plugins";
import { database, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import {
  installedPluginColumns,
  installedPluginFromRow,
  type InstalledPluginRow,
  installedPluginToRow,
} from "./plugin-mapper";

export function createPluginRepository(env: Env): PluginRepository {
  const db = () => database(env).db;
  const findInstalled = async (workspaceId: string, pluginId: string): Promise<InstalledPlugin | null> => {
    const row = (await db()
      .selectFrom("installed_plugins")
      .select(installedPluginColumns)
      .where("workspace_id", "=", workspaceId)
      .where("plugin_id", "=", pluginId)
      .executeTakeFirst()) as InstalledPluginRow | undefined;
    return row ? installedPluginFromRow(row) : null;
  };

  return {
    async listInstalled(workspaceId) {
      const rows = (await db()
        .selectFrom("installed_plugins")
        .select(installedPluginColumns)
        .where("workspace_id", "=", workspaceId)
        .orderBy("installed_at", "desc")
        .orderBy("plugin_id", "asc")
        .execute()) as InstalledPluginRow[];
      return rows.map(installedPluginFromRow);
    },

    findInstalled,

    async install(input) {
      const at = sqlTimestamp(input.now);
      const plugin: InstalledPlugin = {
        workspaceId: input.workspaceId,
        pluginId: input.pluginId,
        version: input.version,
        enabled: input.enabled,
        capabilitiesJson: JSON.stringify(input.approvedCapabilities),
        settingsJson: input.settings ? JSON.stringify(input.settings) : null,
        installedAt: input.now,
        updatedAt: input.now,
      };

      await db()
        .insertInto("installed_plugins")
        // The use case's clock time, in the columns' own format (they no longer rely on the column default).
        .values({ ...installedPluginToRow(plugin), installed_at: at, updated_at: at })
        .onConflict((oc) =>
          oc.columns(["workspace_id", "plugin_id"]).doUpdateSet((eb) => ({
            version: eb.ref("excluded.version"),
            enabled: eb.ref("excluded.enabled"),
            capabilities_json: eb.ref("excluded.capabilities_json"),
            settings_json: eb.ref("excluded.settings_json"),
            updated_at: at,
          })),
        )
        .execute();

      const installed = await findInstalled(input.workspaceId, input.pluginId);
      return installed ?? plugin;
    },

    async setEnabled(workspaceId, pluginId, enabled, now) {
      await db()
        .updateTable("installed_plugins")
        .set({ enabled: enabled ? 1 : 0, updated_at: sqlTimestamp(now) })
        .where("workspace_id", "=", workspaceId)
        .where("plugin_id", "=", pluginId)
        .execute();

      return findInstalled(workspaceId, pluginId);
    },
  };
}
