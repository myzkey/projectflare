# ADR 0002: Provisioning instances from a control plane

- Status: accepted (implemented for issue #63); the placement of instances is still to be decided (below)
- Date: 2026-12-26

## Context

A managed offering deploys the same official release (`docs/releases.md`) as one independent instance per customer,
from a control plane in another repository. `scripts/cloudflare/deploy.ts` already ensures resources, generates the
config, migrates, deploys and verifies, and its delegated mode deploys the files of a given release with an
installation's own names (`docs/updates.md`). What was missing is a contract a program can call: explicit inputs, a
check before changing anything, protection against touching another customer's resources, safe re-runs and a
machine-readable answer.

## Decision

`scripts/cloudflare/instance.ts` takes a **manifest** and runs **plan** (read-only) or **apply**, from the source of
the release the manifest names. It reuses the deploy script (delegated mode) for the deploy itself; the manual, Deploy
Button and Workers Builds paths are unchanged. Usage is in `docs/provisioning.md`.

- **Explicit inputs**: account, instance id, every resource name (Worker, D1 or Hyperdrive, R2, queue and its
  dead-letter queue), the release tag and commit, plain settings and the names of the secrets. Secret values come
  from the environment (`PROJECTFLARE_SECRET_<NAME>`), never from the manifest, and are never written to the result.
- **Ownership is recorded, not inferred from names**: the D1 database holds a row `instance_identity` and the R2
  bucket an object `.projectflare/instance.json`, both with the instance id, written by the first apply before
  anything is migrated or deployed. A resource claimed by another instance is refused; one with data but no claim
  (an older or hand-made one) is refused unless `--adopt` is given; an existing Worker is replaced only when its
  database is this instance's; a queue consumed by another Worker is refused. The D1 claim is an insert-if-absent
  read back in the same call, so two runs for different instances cannot both claim it.
- **Stages**: `validate`, `inspect`, `claim`, `deploy`, `secrets`, `provision`, `ready`. Nothing before `claim`
  changes anything, so stopping a run there is always safe. Each stage is idempotent: the claim is kept, migrations
  only add, the deploy and secrets are replaced with the same values, provisioning answers the same owner again. A
  failed run is resumed by running apply again.
- **Result**: a JSON file with the instance id, release, resources and their ownership decisions, the deployed
  version, each stage's status and error (secrets redacted), and `status`: `ready` (the instance answers
  `/api/health/ready`), `pending` (deployed and configured, waiting for its owner to be provisioned) or `failed`.
  The exit code is 0 for ready, pending and planned, 1 for failed.
- **Managed mode is not reported ready early** (#61): the `ready` stage reads `/api/health/ready`, which a managed
  instance answers 200 only once its settings are complete and its owner provisioned.
- **No control plane credentials in the customer's Worker**: the Cloudflare API token stays with whoever runs the
  script. The Worker receives only its own secrets (for example `PROVISIONING_SECRET`).

## To verify before choosing how instances are placed

These depend on the Cloudflare plan and change over time; check the current Cloudflare documentation ("Limits" of
Workers, D1, R2, Queues, Hyperdrive) and record the results here.

- **Per-account limits**: Worker scripts, D1 databases (count and size), R2 buckets, queues (and consumers per
  queue), Hyperdrive configurations, secrets per Worker, and API rate limits for the provisioning calls. They decide
  how many instances fit in one account.
- **Placement**: one account for many instances (resources named per instance, claims as above) vs. an account per
  customer (stronger isolation and separate billing, more accounts to manage). The rate-limit binding's namespace in
  `wrangler.toml` is shared by Workers of one account; its keys include the host, so instances do not share counters,
  but this should be confirmed for the chosen placement.
- **Permissions**: the smallest API token that can run apply — Workers Scripts edit, D1 edit, Workers R2 Storage
  edit, Queues edit, Hyperdrive edit (PostgreSQL only), account read — and whether it can be limited to the
  instance's resources.
- **Custom domains and routes**: whether instances use `workers.dev` or routes on a zone, and who owns the zone.
- **Deletion**: removing an instance's resources is the control plane's (ProjectFlare has no endpoint that deletes an
  instance, see `docs/limits.md`), after its backup and retention rules.

## Consequences

- The deploy logic stays in one place and is always the release's own.
- A control plane needs only the release archive, a manifest, the secrets and an API token.
- Not covered here: the control plane itself, customer sign-up, billing, custom domains, deleting resources.
