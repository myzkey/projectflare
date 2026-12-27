/**
 * Backing up and restoring an instance (docs/backup.md), for `scripts/cloudflare/backup.ts`. Answered before anyone
 * signs in, with the provisioning secret, in managed and self-hosted mode alike; without the secret set, they do not
 * exist.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasProvisioningSecret } from "../../infrastructure/cloudflare/identity/managed-user";
import { createBackupRepository } from "../../infrastructure/database/repositories/backup-repository";
import { instanceStatePorts } from "../../infrastructure/database/repositories/instance-settings-repository";
import { requireBackupConsistentUseCase } from "@projectflare/core/application/usecases/manage-instance";
import { callerAddress, limitRate } from "./request-guards";
import { readJsonObject } from "./request-body";
import { rawJson as json } from "./responses";

export const isBackupPath = (path: string) =>
  path.startsWith("/api/system/backup/") || path.startsWith("/api/system/restore/");

type RestoreBody = { restoreId?: unknown; rows?: unknown; manifest?: unknown };

export async function backupRoute(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.PROVISIONING_SECRET?.trim()) throw new ApplicationError("not_found", 404);
  if (!(await hasProvisioningSecret(request, env))) {
    await limitRate(request, env, `system:${callerAddress(request)}`);
    throw new ApplicationError("unauthorized", 401);
  }
  const path = url.pathname;
  const [, , , kind, action, name] = path.split("/");
  if (kind === "backup" && request.method === "GET") {
    // A backup is consistent only while nothing changes: the instance is read-only meanwhile (docs/limits.md).
    await requireBackupConsistentUseCase(instanceStatePorts(env));
    if (action === "manifest") return json(await createBackupRepository(env).manifest());
    if (action === "tables" && name) {
      return json(
        await createBackupRepository(env).rows(name, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0)),
      );
    }
    if (action === "files")
      return json(await createBackupRepository(env).files(url.searchParams.get("cursor") ?? undefined));
    if (action === "file") {
      const key = url.searchParams.get("key");
      const object = key && env.FILES ? await env.FILES.get(key) : null;
      if (!object) throw new ApplicationError("not_found", 404);
      return new Response(object.body, {
        headers: {
          "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
          "content-length": String(object.size),
        },
      });
    }
  }
  if (kind === "restore") {
    if (request.method === "PUT" && action === "file") {
      return json(
        await createBackupRepository(env).restoreFile(
          url.searchParams.get("restoreId"),
          url.searchParams.get("key"),
          request,
        ),
      );
    }
    if (request.method === "POST") {
      const body = await readJsonObject<RestoreBody>(request);
      if (action === "begin")
        return json(await createBackupRepository(env).beginRestore(body.restoreId, body.manifest));
      if (action === "tables" && name)
        return json(await createBackupRepository(env).restoreRows(body.restoreId, name, body.rows));
      if (action === "links" && name)
        return json(await createBackupRepository(env).restoreLinks(body.restoreId, name, body.rows));
      if (action === "finish") return json(await createBackupRepository(env).finishRestore(body.restoreId));
    }
  }
  throw new ApplicationError("not_found", 404);
}
