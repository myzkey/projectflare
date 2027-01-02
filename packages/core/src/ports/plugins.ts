import type {
  InstalledPlugin,
  PluginCapability,
  PluginDescriptor,
  PluginHookEvent,
  PluginRouteInvocation,
  PluginRouteResult,
} from "../domain/plugin";
import type { Clock } from "./clock";

export type PluginRepository = {
  listInstalled(workspaceId: string): Promise<InstalledPlugin[]>;
  findInstalled(workspaceId: string, pluginId: string): Promise<InstalledPlugin | null>;
  /**
   * Stores the plugin as installed in the workspace, with what is given: an installed one is replaced (version,
   * capabilities, settings and whether it is enabled), keeping when it was first installed.
   */
  install(input: {
    workspaceId: string;
    pluginId: string;
    version: string;
    approvedCapabilities: PluginCapability[];
    settings: Record<string, unknown> | null;
    enabled: boolean;
    /** The use case's clock time: when it was installed, or replaced. */
    now: string;
  }): Promise<InstalledPlugin>;
  /**
   * The plugin as changed, `now` (the use case's clock time) as when it was last changed; null when the workspace
   * does not have it installed.
   */
  setEnabled(workspaceId: string, pluginId: string, enabled: boolean, now: string): Promise<InstalledPlugin | null>;
};

export type PluginRuntime = {
  invokeRoute(
    descriptor: PluginDescriptor,
    plugin: InstalledPlugin,
    invocation: PluginRouteInvocation,
  ): Promise<PluginRouteResult>;
  dispatchHook(descriptor: PluginDescriptor, plugin: InstalledPlugin, event: PluginHookEvent): Promise<void>;
};

export type PluginUseCasePorts = {
  catalog: {
    list(): Promise<PluginDescriptor[]>;
    findById(pluginId: string): Promise<PluginDescriptor | null>;
  };
  plugins: PluginRepository;
  runtime: PluginRuntime;
  clock: Clock;
};
