import type { Runtime } from "./ports.ts";

export interface VersionInfo {
  name: string;
  version: string;
  node: string;
  platform: string;
}

/** The CLI's version and the runtime it runs on, as `projectflare --version` reports them. */
export function describeVersion(runtime: Runtime): VersionInfo {
  return {
    name: "projectflare",
    version: runtime.cliVersion,
    node: runtime.nodeVersion,
    platform: `${runtime.platform}-${runtime.arch}`,
  };
}
