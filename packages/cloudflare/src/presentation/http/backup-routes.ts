/**
 * Backing up and restoring an instance (docs/backup.md), for `scripts/cloudflare/backup.ts`. Answered before anyone
 * signs in, with the provisioning secret, in managed and self-hosted mode alike; without the secret set, they do not
 * exist.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Env } from "../../infrastructure/cloudflare/env";
import { hasProvisioningSecret } from "../../infrastructure/cloudflare/identity/managed-user";
import { createBackupRepository, createRestorePorts, instanceStatePorts } from "../../infrastructure/adapters";
import { requireBackupConsistentUseCase } from "@projectflare/core/application/usecases/manage-instance";
import {
  beginRestoreUseCase,
  finishRestoreUseCase,
  restoreFileUseCase,
  restoreLinksUseCase,
  restoreRowsUseCase,
} from "@projectflare/core/application/usecases/restore-backup";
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
      const file = { contentType: request.headers.get("content-type"), read: () => request.arrayBuffer() };
      return json(
        await restoreFileUseCase(
          url.searchParams.get("restoreId"),
          url.searchParams.get("key"),
          file,
          createRestorePorts(env),
        ),
      );
    }
    if (request.method === "POST") {
      const body = await readJsonObject<RestoreBody>(request);
      const ports = createRestorePorts(env);
      if (action === "begin") return json(await beginRestoreUseCase(body.restoreId, body.manifest, ports));
      if (action === "tables" && name) return json(await restoreRowsUseCase(body.restoreId, name, body.rows, ports));
      if (action === "links" && name) return json(await restoreLinksUseCase(body.restoreId, name, body.rows, ports));
      if (action === "finish") return json(await finishRestoreUseCase(body.restoreId, ports));
    }
  }
  throw new ApplicationError("not_found", 404);
}
