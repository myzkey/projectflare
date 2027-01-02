# Updates

An installation is updated to an official release from the app: **Organization settings → System → Update now**.
Cloudflare Workers Builds does the work; no GitHub Actions, GitHub token or change to the installation's own
repository is involved.

## How It Works

1. **Check.** Once a day on its own, and whenever an admin presses **Check for updates**, the Worker asks the GitHub
   Releases API of `myzkey/projectflare` for the latest release, the commit
   its tag points to and the release's metadata ([Release Metadata](#release-metadata)), and stores the answer
   (`system_release_checks`). Without a release, the app says there is none; it never offers `main`.
2. **Request.** An admin of the organization the installation was set up with asks for the update. The Worker checks
   with GitHub again that the tag is still the latest release and still points to the same commit, records the
   request with that tag and commit (`system_updates`, status `requested`) and writes an audit log entry. A unique
   lock column lets one update run at a time.
3. **Hook.** The Worker POSTs the deploy hook (the `DEPLOY_HOOK_URL` secret). A deploy hook cannot pass parameters,
   so the build finds the request in the database instead.
4. **Build.** Workers Builds runs the installation repository's `pnpm run deploy`. That script:
   - reads the request (`active_lock = 'active'`) and marks it `building`;
   - checks with GitHub that the tag still points to the recorded commit, downloads
     `codeload.github.com/myzkey/projectflare/tar.gz/<commit>` into a temporary folder (no other source is accepted),
     installs and builds it;
   - runs **that release's** `scripts/cloudflare/deploy.ts`, which ensures the resources, applies the migrations,
     deploys and checks the Worker;
   - records the deployment (`system_deployments`: tag, commit, Worker version) and marks the update `deployed`, or
     `failed` with the error.
5. **Confirm.** The Worker reports the update done when it runs the update's commit itself (`SOURCE_COMMIT`), so
   "the build said it deployed" and "the new version answers" are both visible.

The repository's own copy of the deploy script only reads the request, fetches the release and hands over; the
release's script does everything else. An old copy (the deploy button never updates the repository) therefore keeps
working: the hand-over (`PROJECTFLARE_DELEGATED`, `PROJECTFLARE_SITE_CONFIG`, `PROJECTFLARE_RELEASE_TAG`,
`PROJECTFLARE_SOURCE_COMMIT`, `PROJECTFLARE_RESULT_FILE`, see `scripts/cloudflare/release.ts`) is a contract between
versions and must stay compatible.

## Release Metadata

Each official release carries a file `release-metadata.json` among its assets: the one source of what the release
supports, which versions were proven to update to it directly, and which versions known security fixes concern. Its
contract (schema, examples, what each field means and how it may change) is in
[contracts/README.md](./contracts/README.md).

- **Where it comes from.** The workflow `release-metadata.yml` runs when a release is published, checks the
  release's own commit out, writes the file from the tag, that commit, `package.json` and
  `scripts/release/policy.json` (the support floor and the security fixes, stated by hand), reads it back as an
  installation does, and attaches it. A tag that does not point to the checked-out commit, a version that differs
  from `package.json`, or a file the reader would refuse fails the run, and nothing is attached.
- **Direct upgrade.** The generator takes the result of the upgrade CI ([Direct Updates](#direct-updates)) for the
  commit being released: the workflow downloads `upgrade-compatibility.json` from that commit's run on `main`. Only versions
  that passed there on D1 and on PostgreSQL are published as `verified`. Without a result the release says
  `unverified`; with a result for another commit, or a support floor the result does not prove, the run fails. The
  published range never says more than what was tested.
- **Never rewritten.** A release that has the file keeps it; the workflow refuses to replace it. Releases from before
  the file existed (v0.0.1 to v0.0.5) stay without one.
- **Support and direct upgrade are two things.** A version below `support.minimumVersion` gets no more fixes; it is
  not blocked and not declared unsafe. A version missing from `directUpgrade.verifiedFrom` was not tested; back up
  first ([Backups](#backups-rollback-and-fixing-forward)) and update as usual.

### What The Check Reads And Keeps

A check makes three requests, all to the official repository on GitHub: the latest release, the commit
its tag points to, and, when the release has one, its `release-metadata.json` (always from
`github.com/myzkey/projectflare/releases/download/<tag>/`, whatever address the API names). They carry no
installation id, no version and no data of the installation. Nothing else is contacted, and no control plane is
needed: a control plane may serve a cached copy of the same file later, but it never holds release facts of its own.

**When it runs.** An admin's **Check for updates** runs it at once. The Worker also runs it on its own, on the
hourly cron it already has (`[triggers]` in `wrangler.toml`, `scheduled-work.ts`), when GitHub was last asked 24
hours ago or longer, or never: at most once a day, so within the hour after a new installation's first deploy and
then daily. That is why a missing security fix or the end of support is shown without anyone asking first. The
automatic check is the same code and stores the same row; it differs only in this:

- A check of either kind counts, failed ones too: after an admin's check, or after a failure, the cron waits a day.
- It writes no audit log entry (an admin's check does), and a failure is only stored with the check.
- It does not run while `UPDATE_CHECK` is `off` ([Switching The Check Off](#switching-the-check-off)), on a managed
  instance (its control plane updates it, and **Check for updates** is refused there too), or while the instance is
  read-only, as all scheduled work.
- It needs no new setting and no new cron trigger. A copy made by the "Deploy to Cloudflare" button has the hourly
  trigger in its own `wrangler.toml` since v0.0.1 and has nothing to add; a copy that removed `[triggers]` gets no
  automatic check (and no other scheduled work) until it puts `crons = ["0 * * * *"]` back.

The metadata is accepted only for the release it is attached to (same repository, tag, version and commit) and is
stored with the check (`system_release_checks`). What the System tab then knows:

| State                | When                                                                                 | What is shown                     |
| -------------------- | ------------------------------------------------------------------------------------ | --------------------------------- |
| `ok`                 | The file is valid for the latest release.                                            | Support, security, direct upgrade |
| `missing`            | The release has no file (v0.0.5 and older, or the workflow has not attached it yet). | Unknown                           |
| `unavailable`        | The file is attached but could not be downloaded.                                    | Unknown                           |
| `invalid`            | Not JSON, larger than 64 KB, or not what the contract says.                          | Unknown                           |
| `unsupported_schema` | A schema version this installation does not read yet.                                | Unknown                           |
| `mismatch`           | Written for another repository, tag, version or commit.                              | Unknown                           |
| `not_stable`         | Written for a channel other than `stable`.                                           | Unknown                           |

"Unknown" means exactly that: no support state, no security state and no upgrade promise are derived. The update
itself does not depend on the metadata: the tag and commit are checked with GitHub as before, so **Update now** works
for a release without the file too.

When GitHub does not answer (`github_rate_limited`, `github_unavailable`, `github_unreachable`), the answer of the
last check that worked stays, with the time it was read, and the failure is shown next to it. An answer older than
seven days is marked as out of date. An update is never started from a stored answer: GitHub is asked again at that
moment, and without its answer no update from the app is possible.

### What The System Tab Shows

For the installation's admins, **Organization settings → System** shows the running version and build, the latest
official release, when GitHub was last asked, and, from the release's metadata, three states of the running version:

| State         | Values                                            | From                                                           |
| ------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| Support       | Supported, Out of support, Unknown                | `support.minimumVersion`                                       |
| Security      | No known fix missing, fixes missing, Unknown      | `securityFixes` that concern the running version               |
| Direct update | Tested, Not tested, Unknown (when one is offered) | Whether the running version is in `directUpgrade.verifiedFrom` |

and these notices, which inform and never block: the tasks, the wiki, the API and **Update now** keep working
whatever they say.

- **Security update**: the fixes the running version lacks, each with its advisory; "important" when one is `high`
  or `critical`.
- **Out of support**: the running version is older than the support floor. It gets no more fixes; nothing else
  changes.
- **Direct update not tested**: the update is offered, and the running version is not one the upgrade CI started
  from. Back up first and follow this guide; the confirmation says so again.
- **Unknown**: the release has no usable metadata (see the states above), or what runs is not an official stable
  release (a build of the repository's own files, a pre-release). Nothing is derived then.
- **Out of date**: GitHub last answered more than seven days ago. After a check that failed, the tab shows the last
  verified answer with its date and why the check failed.
- **Check off**: see below.

A managed instance shows none of this: its provider watches its releases and updates it.

### Switching The Check Off

Set the variable `UPDATE_CHECK` to `off` (in the installation's `wrangler.toml` `[vars]`, or in the dashboard under
**Settings → Variables and Secrets**). The Worker then never asks GitHub: the daily automatic check makes no
request and stores nothing, **Check for updates** and **Update now**
answer `409 update_check_disabled`, and the System tab says the check is off and shows what was stored before, if
anything. The check is independent of any reporting: automatic or not, it only reads from GitHub and sends nothing
about the installation. The opt-in version report is another thing with a switch of its own (`VERSION_REPORT`, and
an admin's choice that is off by default): switching one off does not touch the other, and with both off the Worker
makes no outbound request of its own ([operations.md](operations.md#version-report)).

### For A Control Plane

A control plane that wants the release facts reads the same file from the official release and may cache it. Its CI
pins an official tag of this repository, takes the schema from `docs/contracts/` at that tag and validates against
it; it keeps no copy of the schema and no release data of its own.

## What A Build Deploys

| Situation                                    | Deployed                                         |
| -------------------------------------------- | ------------------------------------------------ |
| An update is requested                       | That release, at the recorded commit             |
| No request, a release was deployed before    | The release deployed last (a push never updates) |
| No release deployed yet (fresh installation) | The repository's own files                       |
| The update tables do not exist yet           | The repository's own files (the first deploy)    |

## What Stays The Installation's

- **Names and ids** (Worker, D1, R2, Queue, Hyperdrive) come from the installation's `wrangler.toml` and its
  `PROJECTFLARE_*` build variables, as on every deploy. Existing resources are found by name and reused, never
  recreated.
- **Bindings** come from the release's `wrangler.toml`, so a binding a release adds or changes is deployed with it.
  A new resource is created by the release's own deploy script.
- **`[vars]`** of the installation's `wrangler.toml` win over the release's. Tables only the installation has (for
  example an uncommented `[[send_email]]`, or `[[routes]]`) are added.
- **`workers_dev`, `preview_urls`, `keep_vars` and a top-level `route` or `routes`** set at the top of the
  installation's `wrangler.toml` stay as set
  (see [deployment.md](deployment.md#cloudflare-access)): `workers_dev = false` keeps the `workers.dev` hostname off
  after an update too.
- **Variables and secrets set in the dashboard** stay: the generated config sets `keep_vars = true`, and secrets are
  never touched by a deploy.

## Setting It Up

Once per installation:

1. **Workers & Pages → the Worker → Settings → Build → Deploy Hooks → Create**, branch `main` (the branch the
   repository deploys from). Copy the URL.
2. **Settings → Variables and Secrets → Add → Secret** `DEPLOY_HOOK_URL` with that URL.

The build's own token cannot create deploy hooks (checked: the Builds API answers `403` to it, for listing and for
creating), and asking for a broader API token just for this was not worth it.

## Failures And Recovery

- **The hook call fails**: the update is marked `failed` at once and the lock is freed.
- **No build picks the request up within 20 minutes**, or **a build runs longer than 60**: the next look at the
  System tab marks it `failed` (`build_not_started`, `build_timed_out`) and frees the lock.
- **The build fails** (download, install, build, migration, deploy or check): it marks the update `failed` with the
  message, and the Workers Builds log has the details. The previous Worker version keeps running unless the deploy
  step itself went through.
- **Try again** with **Update now** once the update shows `failed`.
- Migrations run before the new Worker is deployed and stay additive (see `docs/operations.md`), so the running
  version keeps working on the new schema whatever happens after them.
- Behind Cloudflare Access, `/api/health` cannot be read from the build: the deploy script then checks through the
  Cloudflare API that the new version is the one live and that D1 has no migration left to apply.

## Compatibility Between Versions

These rules let an update stop at any point without breaking what runs, and let an older release run again.

- **Migrations only add** (tables, columns with defaults, indexes). The running version keeps working on the new
  schema while the new one is deployed, and after a rollback. Nothing removes or renames a column a released
  version reads; that takes two releases (stop reading, then remove).
- **The database is never downgraded.** No script applies "down" migrations. A rollback deploys older code on the
  newer schema; `/api/health/ready` reports the schema as `ahead`, which counts as ready.
- **Queue messages of another version**: messages are kept in the queue during a deploy, so a Worker can receive one
  that a newer version sent. A type it does not know is retried after 15 minutes (for the newer version to take it),
  then ends in the dead-letter queue and in `queue_failures` with its body. A new message type is added one release
  before it is sent, and an old type is still handled one release after it is no longer sent.
- **The deploy check** accepts a schema newer than the release's and requires the release's own build to answer.

## Direct Updates

An installation of a supported official release updates **straight to the latest release**: no release in between
is deployed first, and nothing picks or walks through intermediate versions. This rests on the rules above
(migrations only add, applied migrations are never edited) and is tested, not assumed.

**What is tested.** The workflow `upgrade.yml` ("Direct upgrades") runs on every pull request and every push to
`main`. For each release of its matrix, on D1 and on PostgreSQL, `scripts/upgrade/check.ts`:

1. takes the release's own migrations, migrator and demo data from its tag;
2. makes the database that release made: its migrations (applied by `wrangler d1 migrations apply`, or by the
   release's own `migrate-postgres.ts`), then its demo data: organization, members, projects, tasks, comments,
   history, wiki pages and revisions, settings;
3. applies the candidate's migrations the way a deploy does (`wrangler d1 migrations apply`,
   `scripts/db/migrate-postgres.ts`), then once more: the second run must find nothing to apply;
4. checks that every table of before is still there with every row it had;
5. starts the candidate's Worker on that database and checks `GET /api/health/ready` (schema `ok`), that the API
   returns every organization, member, project, task and wiki page of before (each task and page also one by one,
   with comments, history and revisions), and that an old task can be changed and commented, and a new task and a
   new wiki page created.

A failed step fails the pull request. No real data and no credentials are involved. A new installation is the
End-to-end workflow's subject, not this one's. Run one check locally with
`pnpm test:upgrade --from=v0.0.5 --database=d1` (`--database=postgres` needs `E2E_POSTGRES_URL`, as the end-to-end
tests do).

**The matrix** (`scripts/upgrade/matrix.ts`) is the newest official release before the commit, the oldest release
checked (`scripts/upgrade/matrix.json`), the support floor when `scripts/release/policy.json` states one, and any
release named in `matrix.json` `also` (for a release where compatibility turns), each once. The oldest release checked is **v0.0.5**, which
is also the support floor (`supportMinimumVersion` `0.0.5`): only supported releases are checked. While v0.0.5 is
the newest release too, the matrix is that one release. v0.0.1 to v0.0.4 are out of support and no longer run, so
an installation of one of them is told **Out of support**, and its direct update is not promised. Supported releases
between the floor and the newest are not run on every commit; a release that is not run is not promised.

**What is not tested.** The check starts from the release's demo data, not from data an installation gathered in
use. Code that read rows, stored values or queue messages written in forms older than v0.0.5's was removed after
v0.0.5; an installation that still holds such rows is outside what the check proves. The release's own Worker is not
run: that the old Worker keeps serving on the new schema during a deploy, or after a rollback, follows from the
additive migrations and is not exercised here. Neither are a migration that fails half-way or queue messages of
another version.

**The result.** Each run leaves `upgrade-compatibility.json` as an artifact (`upgrade-compatibility`):

```json
{
  "schemaVersion": 1,
  "target": { "commit": "<the commit checked>", "version": "0.0.6" },
  "results": [
    { "from": "v0.0.5", "database": "d1", "status": "passed" },
    { "from": "v0.0.5", "database": "postgresql", "status": "passed" }
  ]
}
```

The release metadata is made from it ([Release Metadata](#release-metadata)): a release states as verified exactly
the versions that passed on both databases for its commit, and its support floor must be one of them. When a check
fails, fix the candidate, or raise `oldest` in `matrix.json` together with `supportMinimumVersion` in `policy.json`
and say so in the release notes; never widen what a release states beyond what passed. **Do not
remove a migration or compatibility code because few installations seem to run an old version**: what decides is
this check and the stated floor.

**Before updating**, and always from a release that is not in `directUpgrade.verifiedFrom`: make sure of a backup
first ([Backups](#backups-rollback-and-fixing-forward)), update, and if it fails, fix forward or restore as
described there.

## Updates From A Control Plane

A managed instance (`AUTH_MODE=managed`, see [provisioning](./provisioning.md)) is updated by its control plane, not
from the app: the System tab says so, and `POST /api/system/update` and `/check` answer `403
managed_by_control_plane`. The control plane runs `scripts/cloudflare/instance.ts apply` from the new release's
source, with a manifest naming that release:

| Stage           | What it does                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `validate`      | Checks the manifest and that every secret value is given.                                           |
| `inspect`       | Checks the account and that every resource is this instance's (ADR 0002).                           |
| `compatibility` | Compares the running version (`/api/health`), the database's latest migration and the release.      |
| `claim`         | Creates missing resources and records the instance's claim (kept on updates).                       |
| `lock`          | Takes the instance's operation lock; refuses while an update from the app or another run holds one. |
| `backup`        | D1: records a Time Travel bookmark (the restore point). PostgreSQL: the provider's recovery.        |
| `deploy`        | The release's own deploy script: resources, migrations, Worker, health check.                       |
| `secrets`       | Sets the manifest's secrets.                                                                        |
| `provision`     | Provisions the owner, if the manifest has one (again on updates: it answers the same owner).        |
| `ready`         | `/api/health/ready`, then the version: with the provisioning secret through diagnostics.            |

`compatibility` allows an install, a re-run of the same release, an upgrade, and a repair (the running version cannot
be read, the database is not newer than the release). It refuses a release older than the running one or than the
database unless `--rollback` is given, and a tag that now runs as another build (the tag moved). It refuses a release
whose `wrangler.toml` needs a binding the script does not provide.

The lock (`instance_operation_lock`) lasts 90 minutes. A run that stopped keeps it until then; running again with the
same `--operation-id` takes it back at once, so the control plane retries an operation under one id. Every stage is
safe to repeat: migrations are applied once (D1's `d1_migrations`, PostgreSQL's `schema_migrations`), the Worker and
secrets are replaced with the same values.

The run succeeds (`status: "ready"`, or `"pending"` while the owner is not provisioned) only after the instance
answers with the release's own version and build. The result's `stages` say where a failed run stopped.

## Backups, Rollback And Fixing Forward

Before an update:

- **D1**: Time Travel keeps 30 days (7 on the free plan) of history. `instance.ts` records the bookmark before
  migrating (`backup.bookmark` in the result); by hand: `wrangler d1 time-travel info <database>`.
- **PostgreSQL**: check that the provider's backups or point-in-time recovery cover the time of the update.
- **R2** is not changed by updates.

When an update fails:

1. **Before `deploy`**, nothing changed: fix the cause and run again.
2. **During `deploy`**, migrations may have run while the old Worker kept serving (they only add). Running again
   continues; deploying the previous release with `--rollback` also works.
3. **After a bad release went live**, prefer **fixing forward** (a new release with the fix). To go back, deploy the
   previous release with `--rollback` (or `wrangler rollback` for the Worker alone): the schema stays as it is.
4. **Restoring the database** (`wrangler d1 time-travel restore <database> --bookmark=<bookmark>`, or the PostgreSQL
   provider's recovery) is the last resort: it loses every change made since the bookmark. Set the instance
   read-only first (`docs/limits.md`), restore, deploy the release that matches the restored schema with
   `--rollback`, then make it active again.

## Forks And Workflow Changes

A fork kept up to date by `sync-upstream.yml` fast-forwards with the workflow's own token, which GitHub does not let
push files under `.github/workflows`. An update that changes them (v0.0.5 adds the CI workflows)
stops without changing anything, and the workflow opens the issue "ProjectFlare automatic update needs attention".
Use **Sync fork → Update branch** on the fork's page once, which pushes as you; the next runs fast-forward again. A
copy made by the "Deploy to Cloudflare" button keeps its own `.github/workflows` and is not affected.

Copies and forks keep their own `sync-upstream.yml`: no update replaces it (a copy keeps `.github/workflows`, and
the token cannot push it to a fork). A fix to the workflow itself therefore reaches an existing installation only
when its owner replaces the file once by hand: copy `.github/workflows/sync-upstream.yml` from the release (the
repository's page at the release's tag) over the repository's own and commit it. The fixes after v0.0.5 need this:
the issue below is opened in the installation's own repository (it failed with "Resource not accessible by
integration"), and an update that changes `wrangler.toml` can continue after a merge by hand.

A copy made by the "Deploy to Cloudflare" button keeps its own `wrangler.toml`, which holds its resource ids. An
update that adds lines to the upstream `wrangler.toml` (a new binding, for example) stops without changing anything
while the copy's file lacks any of them (comments and blank lines aside), and the issue lists the missing lines.
Add them to the repository's `wrangler.toml`, keeping its ids, and run **Actions → Sync upstream → Run workflow**
again. Lines are compared exactly, so a line into which you had to put an id of your own stays "missing": run the
workflow with **wrangler_merged** checked, which skips the check for that run.

## Moving An Existing Installation

An installation made before this needs the new deploy script in its repository once:

- With the `sync-upstream.yml` workflow: run **Actions → Sync upstream → Run workflow** once more.
- Without it: replace the repository's files with those of the upstream repository, keeping its own
  `wrangler.toml` and the `name` in `package.json`, and push (the same thing the workflow does).

Then set up the deploy hook as above. The next build records the deployment; from then on, update from the app. The
GitHub Actions workflow is not needed any more.
