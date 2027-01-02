import {
  type RawReleaseMetadata,
  releaseMetadataAsset,
  releaseMetadataMaxBytes,
  upstreamRepository,
} from "@projectflare/core/domain/release-metadata";
import { isDeployHookUrl, type Release } from "@projectflare/core/domain/system-update";
import type { SystemUpdatePorts } from "@projectflare/core/ports/system-update";
import { type Env, isUpdateCheckEnabled } from "../env";
import { createAuditLog } from "../../database/repositories/audit-log-repository";
import { createSystemUpdateRepository } from "../../database/repositories/system-update-repository";
import { systemClock } from "../../clock";

const githubHeaders = { accept: "application/vnd.github+json", "user-agent": "projectflare" };

/** Why GitHub did not answer, as the codes the System screen explains. */
function githubFailure(response: Response): Error {
  const limited =
    response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
  return new Error(limited ? "github_rate_limited" : "github_unavailable");
}

async function askGithub(fetcher: typeof fetch, url: string, headers: Record<string, string>): Promise<Response> {
  try {
    return await fetcher(url, { headers });
  } catch {
    throw new Error("github_unreachable");
  }
}

/**
 * What the release's metadata asset holds. It is read from the upstream repository's own release download address
 * only, whatever address the API's answer names, and is not validated here.
 */
async function fetchReleaseMetadata(
  tag: string,
  assets: Array<{ name?: string; size?: number }> | undefined,
  fetcher: typeof fetch,
): Promise<RawReleaseMetadata> {
  const asset = assets?.find((item) => item.name === releaseMetadataAsset);
  if (!asset) return { state: "missing" };
  if (typeof asset.size === "number" && asset.size > releaseMetadataMaxBytes) return { state: "invalid" };
  const url = `https://github.com/${upstreamRepository}/releases/download/${encodeURIComponent(tag)}/${releaseMetadataAsset}`;
  let text: string;
  try {
    const response = await fetcher(url, { headers: { "user-agent": "projectflare" } });
    if (!response.ok) return { state: "unavailable" };
    text = await response.text();
  } catch {
    return { state: "unavailable" };
  }
  if (text.length > releaseMetadataMaxBytes) return { state: "invalid" };
  try {
    return { state: "fetched", value: JSON.parse(text) };
  } catch {
    return { state: "invalid" };
  }
}

/**
 * The latest published release of the upstream repository, the commit its tag points to and its metadata asset
 * (null: none yet). These requests carry nothing about the installation: no id, no version, no data.
 */
async function fetchLatestRelease(
  fetcher: typeof fetch = fetch,
): Promise<{ release: Release; metadata: RawReleaseMetadata } | null> {
  const api = `https://api.github.com/repos/${upstreamRepository}`;
  const response = await askGithub(fetcher, `${api}/releases/latest`, githubHeaders);
  if (response.status === 404) return null;
  if (!response.ok) throw githubFailure(response);
  const release = (await response.json()) as {
    tag_name?: string;
    name?: string | null;
    body?: string | null;
    html_url?: string;
    published_at?: string | null;
    assets?: Array<{ name?: string; size?: number }>;
  };
  if (!release.tag_name) throw new Error("GitHub sent a release without a tag");
  // The commit the tag points to (an annotated tag is followed to its commit).
  const commit = await askGithub(fetcher, `${api}/commits/${encodeURIComponent(release.tag_name)}`, {
    ...githubHeaders,
    accept: "application/vnd.github.sha",
  });
  if (!commit.ok) throw githubFailure(commit);
  return {
    release: {
      tag: release.tag_name,
      commitSha: (await commit.text()).trim(),
      name: release.name ?? null,
      notes: release.body ? release.body.slice(0, 20_000) : null,
      url: release.html_url ?? null,
      publishedAt: release.published_at ?? null,
    },
    metadata: await fetchReleaseMetadata(release.tag_name, release.assets, fetcher),
  };
}

/** POSTs the deploy hook (a secret URL: never sent to the client or logged). */
async function callDeployHook(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url.trim(), { method: "POST" });
  const body = (await response.json().catch(() => null)) as { result?: { build_uuid?: string } } | null;
  if (!response.ok) throw new Error(`the deploy hook answered ${response.status}`);
  return { buildUuid: body?.result?.build_uuid ?? null };
}

export function createSystemUpdatePorts(env: Env, fetcher: typeof fetch = fetch): SystemUpdatePorts {
  const hook = env.DEPLOY_HOOK_URL;
  return {
    updates: createSystemUpdateRepository(env),
    latestRelease: () => fetchLatestRelease(fetcher),
    checkEnabled: isUpdateCheckEnabled(env),
    triggerBuild: isDeployHookUrl(hook) ? () => callDeployHook(hook, fetcher) : null,
    running: {
      version: env.APP_VERSION ?? "dev",
      build: env.BUILD_ID ?? null,
      tag: env.RELEASE_TAG?.trim() || null,
      commitSha: env.SOURCE_COMMIT?.trim() || null,
    },
    audit: createAuditLog(env),
    clock: systemClock,
    ids: { create: () => `upd_${crypto.randomUUID()}` },
  };
}
