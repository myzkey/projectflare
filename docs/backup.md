# Backup And Restore

A backup is a folder with every row of the instance's content and every file of its bucket, checked by a manifest.
It restores into an empty instance on either database: a D1 instance's backup restores into PostgreSQL and the
other way round. `scripts/cloudflare/backup.ts` makes and restores it without questions; a control plane runs the
same commands.

For going back in time on the same instance, D1 Time Travel is quicker (see [updates](./updates.md#backups-rollback-and-fixing-forward)).
A backup is for keeping a copy elsewhere, moving an instance (to another account, database or provider) and
recovering from losing it.

## What A Backup Holds

```
backup/
  manifest.json          format and version, source version and schema, counts, checksums, creation time
  tables/<table>.jsonl   one JSON object per row, with the database's column names
  files/index.jsonl      each file's key, size, content type and checksum
  files/000001 …         the files themselves
```

- **Included**: people and their sign-in identities (managed mode), organizations and members, projects and members,
  tasks and everything on them (statuses, categories, milestones, labels, dependencies, comments, history, templates,
  recurrences), wiki pages and revisions, attachments and their files, saved views, notifications, announcements,
  the audit log, automation rules and runs, GitHub links, installed plugins.
- **Left out, because they are credentials**: API tokens, invitation links, webhook endpoints (their secrets),
  notification channels (their URLs grant posting), plugin settings and storage, the GitHub webhook secret. After a
  restore, old tokens and links do not work: create tokens, endpoints and channels again and configure plugins.
- **Left out, because they belong to the instance**: deployments and updates, its limits and read-only state, its
  claims, provisioning (the new instance is provisioned by its control plane), deliveries in flight (outbox, failed
  queue messages, automation budgets) and the Cloudflare Access settings.

`manifest.json` has `format: "projectflare-backup"` and `formatVersion: 1`. A newer format version, or rows with
columns this version does not know (a backup of a newer release), are refused: restore into that release or a newer
one. A backup of an older release restores into a newer one (migrations only add). Where a migration filled a new column
from the rows it found, the restore fills that column the same way for rows that lack it: a status of a backup made
before `task_statuses.is_review` gets the flag when its id is `review` or its name contains "review".

## Enabling It

The endpoints answer only with the instance's provisioning secret (`PROVISIONING_SECRET`); without it set, they do
not exist. A managed instance has one. For a self-hosted installation, set one (`wrangler secret put
PROVISIONING_SECRET`, a long random value); it does not turn on managed mode. Give it to the script as
`PROJECTFLARE_SECRET_PROVISIONING_SECRET`.

## Backing Up

```sh
export PROJECTFLARE_SECRET_PROVISIONING_SECRET=…
# Nothing may change while the backup is read: switch the instance to read-only (docs/limits.md).
node scripts/cloudflare/backup.ts export --url https://pf.example.com --out ./backup-2026-12-26 --result export.json
node scripts/cloudflare/backup.ts verify --in ./backup-2026-12-26
# Then make the instance active again.
```

The export refuses an instance that is not read-only (`instance_not_read_only`), so a backup is always consistent.
It checks that it read as many rows and files as the instance counted, and writes `manifest.json` last: a folder
without it is an export that did not finish. Store backups encrypted: they hold the content and personal data
(names and email addresses).

## Restoring

```sh
node scripts/cloudflare/backup.ts restore --url https://new.example.com --in ./backup-2026-12-26 \
  --restore-id restore_acme_20261226 --result restore.json
```

1. **Verify**: every table file and file against the manifest's counts and checksums, before anything is sent.
2. **Begin**: refused unless the instance is unused (nobody signed in, no file stored) or this restore id is already
   in progress there. The rows the migrations add to a new instance (the default organization, D1's example project)
   are removed first, so the restored rows are the only ones. Until the restore is finished, sign-in answers
   `503 restore_in_progress`, so nobody writes a row (or becomes owner of the restored organization) in between.
3. **Tables**, in an order where references come first; a row already there is left as it is, so sending a page
   again changes nothing. **Links** within a table (subtasks, wiki subpages) are set once all of its rows are in.
4. **Files**, each stored again if it was before.
5. **Finish**: compares every table's count and the number of files with the manifest and closes the restore;
   `restore_incomplete` lists the differences.

What a restore accepts and when it is done (steps 2 to 5) is decided in core (`usecases/restore-backup.ts`,
`domain/backup.ts`); the backup repository only reads and writes the rows and files.

A restore that stopped is resumed by running the same command with the same `--restore-id`. The result JSON has the
stages, the restore id and the counts; failed requests are retried, refusals are not.

**Managed instances**: deploy the new instance (`instance.ts apply` without `owner`), restore, then provision the
owner (`POST /api/system/provision`): the owner's restored identity is found, so they keep their account. Sign-in
waits until provisioning, so nobody uses the instance during the restore.

## Recovery Objectives

| Situation                         | Recovery point (RPO)                            | Recovery time (RTO)                                 |
| --------------------------------- | ----------------------------------------------- | --------------------------------------------------- |
| Bad change or update, same D1     | Any minute of the last 30 days (Time Travel)    | Minutes (`wrangler d1 time-travel restore`)         |
| Instance lost, or moved elsewhere | The last backup: as often as backups are made   | Deploy (minutes) + restore, about the export's time |
| PostgreSQL                        | The provider's point-in-time recovery, or above | The provider's, or as above                         |

The time of an export or restore grows with the content: about one request per 500 rows (export) or 200 rows
(restore) and one per file. Measure it once per instance with a real backup and keep the numbers with the
backup schedule; the read-only window of an export is the price of its consistency.
