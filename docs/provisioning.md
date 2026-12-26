# Provisioning An Instance (Control Plane)

How a program deploys and updates one ProjectFlare instance without questions, for a managed offering. The design
and its reasons are in [ADR 0002](./adr/0002-instance-provisioning.md); sign-in in managed mode in
[ADR 0001](./adr/0001-managed-mode-authentication.md). Self-hosted installations keep using `pnpm deploy:cloudflare`,
the Deploy Button or Workers Builds.

## 1. Get the release

Download the release's source at its commit (`https://codeload.github.com/myzkey/projectflare/tar.gz/<commit>`, see
`docs/releases.md`), then `pnpm install --frozen-lockfile` and `pnpm run build` in it. The script runs there, so the
deploy logic is always the release's own.

## 2. Write the manifest

```json
{
  "version": 1,
  "instanceId": "acme-prod",
  "accountId": "0123456789abcdef0123456789abcdef",
  "release": { "tag": "v0.1.0", "commit": "<40-character commit of the tag>" },
  "database": "d1",
  "resources": { "worker": "pf-acme", "d1": "pf-acme", "r2": "pf-acme-files", "queue": "pf-acme-events" },
  "url": "https://pf-acme.example.workers.dev",
  "vars": {
    "OIDC_ISSUER": "https://idp.example.com/",
    "OIDC_AUDIENCE": "projectflare",
    "OIDC_JWKS_URL": "https://idp.example.com/.well-known/jwks.json"
  },
  "secrets": ["PROVISIONING_SECRET"],
  "owner": { "issuer": "https://idp.example.com/", "subject": "user-123", "email": "owner@acme.example" }
}
```

- Every resource is the instance's own; the dead-letter queue is the queue's name with `-dlq`. With
  `"database": "postgres"`, add `resources.hyperdrive` and set `PROJECTFLARE_POSTGRES_URL`.
- `vars` are plain settings. With `PROVISIONING_SECRET` among the secrets the instance runs in managed mode
  (`AUTH_MODE` and `MANAGED_INSTANCE_ID` are set by the script).
- `owner` is optional: with it, apply provisions the owner after the deploy; without it, call
  `POST /api/system/provision` yourself.

## 3. Plan, then apply

```sh
export CLOUDFLARE_API_TOKEN=…                         # the control plane's token, never given to the instance
export PROJECTFLARE_SECRET_PROVISIONING_SECRET=…      # one variable per secret in the manifest
node scripts/cloudflare/instance.ts plan  --manifest acme.json --result plan.json
node scripts/cloudflare/instance.ts apply --manifest acme.json --result result.json --operation-id op_acme_2026_12_26
```

`plan` changes nothing. `apply` runs `validate → inspect → compatibility → claim → lock → backup → deploy → secrets →
provision → ready` (each stage is described in [updates](./updates.md#updates-from-a-control-plane)). Run it again
after a failure, with the same `--operation-id`: every stage is safe to repeat. Stopping before `claim` changes
nothing; after it, the resources are this instance's and the next run continues.

`inspect` never takes a Worker or queue it could not see for absent: when its `wrangler` call fails for any reason
other than "does not exist", the resource is refused, not created or replaced.

An existing R2 bucket is this instance's only with its claim (`.projectflare/instance.json`, written by `claim`).
Wrangler cannot list a bucket's objects, so a bucket without the claim is never taken for empty: it is refused unless
you pass `--adopt`. That includes a rerun after a `claim` that created the bucket but failed to write the claim;
pass `--adopt` then. If the claim cannot be read for any other reason than "does not exist", the bucket is refused
even with `--adopt`.

`--adopt` claims a resource that holds data but no claim (for example an instance created before claims). Never use
it for a resource you are not sure about: a resource claimed by another instance is refused even with it.

## 4. Read the result

```json
{
  "version": 1,
  "command": "apply",
  "instanceId": "acme-prod",
  "release": { "tag": "v0.1.0", "commit": "…" },
  "status": "ready",
  "resources": {
    "d1Id": "…",
    "database": { "action": "create", "ok": true },
    "worker": { "action": "create", "ok": true }
  },
  "versionId": "…",
  "stages": [{ "name": "validate", "status": "done", "startedAt": "…", "finishedAt": "…" }]
}
```

`status` is `ready` (answers `/api/health/ready`), `pending` (deployed, owner not provisioned yet), `failed` (see
the failed stage's `error`) or `planned`. The exit code is 1 only for `failed`. The result never contains secret
values or the API token. Afterwards `GET /api/system/diagnostics` with the provisioning secret shows the instance's
state (`docs/operations.md`, "Monitoring").

## Updating

Run apply with the new release's source and a manifest naming that release: the claim is kept, a backup point is
recorded, migrations are applied (they only add), the Worker is replaced and the release's own version is checked.
An older release needs `--rollback`; the database is never downgraded. See
[updates](./updates.md#updates-from-a-control-plane) and
[rollback](./updates.md#backups-rollback-and-fixing-forward).

## Moving Or Recovering An Instance

Back up the old instance and restore it into a new one before provisioning its owner: see
[backup and restore](./backup.md).
