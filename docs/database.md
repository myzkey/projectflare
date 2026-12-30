# Databases

ProjectFlare runs on **Cloudflare D1** (the default) or **PostgreSQL through Hyperdrive**. The Worker, R2, Queues
and Access stay the same; only the database changes.

| Setting                                  | D1 (default)                             | PostgreSQL                                                |
| ---------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| `PROJECTFLARE_DATABASE` (build variable) | unset or `d1`                            | `postgres`                                                |
| Binding                                  | `DB` (D1)                                | `HYPERDRIVE`, with `DATABASE_DRIVER=postgres`             |
| Migrations                               | `migrations/` (`wrangler d1 migrations`) | `migrations-postgres/` (`scripts/db/migrate-postgres.ts`) |
| Applied migrations recorded in           | `d1_migrations`                          | `schema_migrations`                                       |

## How It Fits Together

```txt
packages/core/src/ports/*                 repository interfaces (no database knowledge)
packages/cloudflare/src/infrastructure/
  database/database.ts                    picks the database: env.SQL (injected) > Hyperdrive > D1
  database/d1-dialect.ts                  Kysely on D1 (no dependency)
  database/schema.ts                      table types, generated from migrations/
  database/repositories/*-repository.ts           one Kysely implementation for both databases
```

- Repositories use the Kysely query builder on `database(env).db`. Where the two databases differ they branch on
  `dialect` (for example the guarded wiki save: one D1 batch with `changes()`, a transaction on Postgres).
- Writes that must happen together use `database(env).batch([...])`: a D1 batch, or a Postgres transaction.
  `db.transaction()` is refused on D1, which has no interactive transactions.
- Times are stored as UTC text (`YYYY-MM-DD HH:MM:SS`, as SQLite's `CURRENT_TIMESTAMP`) and flags as `0`/`1` on
  both databases, so values read the same everywhere. Business times (created_at, updated_at, completed_at, run
  and event times) come from the core `Clock` port (`packages/core/src/ports/clock.ts`): the use case reads it and
  passes the time to the repository, which writes it with `sqlTimestamp(at)` (the format above). Repositories do not
  rely on column defaults, `CURRENT_TIMESTAMP` or their own `new Date()` for them; the composition root wires
  `systemClock`, tests a fixed clock.
- Postgres connections live for one request, queue batch or cron run (`withDatabase` in the Worker's entry points);
  Hyperdrive keeps the real connections pooled.
- Another host (or a test) can inject a database as `env.SQL` (a `SqlDatabase`).

## Set Up PostgreSQL

1. Create the database (Neon, Supabase, RDS, your own server) and a user for ProjectFlare.
2. In Workers Builds, set the build variable `PROJECTFLARE_DATABASE=postgres` and the build **secret**
   `PROJECTFLARE_POSTGRES_URL=postgres://user:password@host:5432/db`.
3. Deploy (`pnpm deploy:cloudflare`). The script finds or creates the Hyperdrive config
   (`PROJECTFLARE_HYPERDRIVE_NAME`, default `projectflare`; or give `PROJECTFLARE_HYPERDRIVE_ID`), applies
   `migrations-postgres/`, binds `HYPERDRIVE` instead of `DB`, deploys, and checks `/api/health`
   (`"database": "postgres"`).

Moving existing data from D1 to PostgreSQL is done with a backup and its restore ([backup.md](./backup.md): a D1
instance's backup restores into PostgreSQL), not by copying tables.

## Identity And Integrity

Business rules (which values a field takes, lengths, dates, which project a category or parent belongs to, ...)
live in the domain (`packages/core`), so they are the same whatever database runs underneath. The databases keep
only identity and referential integrity: primary and unique keys, foreign keys, `NOT NULL`, and the `CHECK`s the tables
were created with. No migration adds a business rule as a `CHECK` or a trigger.

- **One user per email, whatever its case.** Sign-ins (Cloudflare Access headers and JWT, OIDC) and invitations use
  the email in lowercase, and the unique index `users_email_lower` (on `lower(email)`, both databases:
  `migrations/0037_users_email_lower.sql`, `migrations-postgres/0029_users_email_lower.sql`) keeps one user per
  email. The migration never fails on existing rows and deletes nothing: users whose emails differed only by case keep
  their rows, one of them (the one already in lowercase, else the oldest) keeps the email, and the others' email gets
  `#duplicate-<user id>` appended (`SELECT id, email FROM users WHERE email LIKE '%#duplicate-%'` lists them, to merge
  by hand). Every other email is made lowercase. A sign-in with that email reaches the user who kept it.
- **Signing in writes only what changed.** A Cloudflare Access sign-in runs on every authenticated request. The first
  one creates the user with their name and Access group. After that, the row is updated only when the Access group
  differs from the stored one, so an ordinary request writes nothing to `users`. The name stays the person's own and
  is never overwritten from Access, and `users.updated_at` changes only with a real write: it is not a "last seen"
  time. The same query says whether the user belongs to any organization (an `EXISTS` on `workspace_members`, by
  `workspace_members_user_idx`). Someone who does has nothing to be admitted to, so their sign-in is that one query:
  open invitations, the first owner and the development user's demo membership are looked at only for someone who
  belongs nowhere (core `sign-in.ts`). Because membership is read on every request, a newly invited person joins on
  their next request and a removed member is checked again (and joins only by an open invitation). With the restore
  check cached, a member's sign-in reads once and writes nothing: Access and development mode 1 query (before: 3, and
  2 with one write in development mode), managed mode 2 with its provisioning record (before: 3)
  (`test/sign-in-cost.test.ts`, `test/managed-auth.test.ts`).
- **One category and one milestone per name in a project, whatever its case.** Which names are the same is core's
  `nameKey` (`packages/core/src/domain/names.ts`: trimmed, lower case); the use cases refuse a second one
  (`category_name_taken`, `milestone_name_taken`) from the project's list. So that two requests that make "design"
  and "Design" at the same time cannot both get through, the repositories' mappers write that key to `name_key` with
  every insert and rename, and the unique index `task_categories_name_key` / `task_milestones_name_key` on
  `(project_id, name_key)` keeps it once per project (`migrations/0038_name_keys.sql`,
  `migrations-postgres/0030_name_keys.sql`). The database never works the key out: it only keeps it unique. The
  write that loses is answered as the use case's own check answers it (409 `category_name_taken` /
  `milestone_name_taken`); a task or an import that names a new category or milestone gets the one that won
  (insert-or-get, then a read by `name_key`). The migration deletes nothing and re-points no task:
  - It fills `name_key` with `lower(trim(name))` only for names of printable ASCII, where that is exactly `nameKey`
    (PostgreSQL with `COLLATE "C"`, so the server's locale cannot change it). Other names (accents, other scripts)
    keep `name_key` NULL: SQL's `lower()` does not fold case as JavaScript's `toLowerCase()` does, and a wrong key
    could refuse a name core allows. Such a row gets its key the next time it is saved (any change through its
    route). Until then nothing is lost: a NULL key conflicts with nothing, the use cases' check still sees the row
    (it exists before any request that could race it), and a task naming it finds it by its exact name.
  - Names that already differed only by case keep their rows: the oldest (`created_at`, then id) keeps its name,
    each later one gets ` (2)`, ` (3)`, ... in that order, or ` (<id>)` when that numbered name is taken too, and
    their tasks, templates and recurrences stay with them. A suffixed name may be longer than the 60 characters a
    name may have; it is shown as it is, and renaming it asks for one within the limit.
  - A backup restored from before 0038 writes its rows with `name_key` NULL, as above.
- **A wiki slug once per project.** The use case picks a free slug (`takenSlugs`), and the `(project_id, slug)` key
  settles two pages created or renamed at the same time: a slug the request chose is 409 `wiki_slug_taken`, as the
  use case's check answers it; one made from the title moves on to the next number (`notes-2`), up to five tries.
- **Counted limits checked in the write (wiki pages, statuses, templates, saved views).** The limit and the refusal are core's
  (`maxWikiPagesPerProject`, ...); no CHECK or trigger knows them. The repository takes the limit as an argument and
  counts and inserts in one atomic step (`infrastructure/database/within-limit.ts`): on D1 one
  `INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < :max` statement (SQLite runs it alone); on PostgreSQL a
  transaction that first locks the project's row (`SELECT ... FOR NO KEY UPDATE`), so those inserts of a project run
  one after another and each counts what the one before committed (a count subquery alone is not safe under READ
  COMMITTED). "Not inserted" goes back to the use case, which answers its own 409. A saved view is counted within its
  group (its owner's own views, or the shared ones), also when an update moves it to the other group (a single
  `UPDATE ... WHERE (SELECT COUNT(*) ...) < :max` on D1).
- **Dependencies are written at the version they were checked at.** No loop and at most `maxDependenciesPerProject`
  are core's rules, checked against the project's whole list, which a count cannot re-check. So the use case reads
  `projects.dependency_version` before the list, and the repository raises it and inserts the link only if it is still
  that version (`migrations/0039_dependency_versions.sql`, `migrations-postgres/0031_dependency_versions.sql`): on D1
  one batch, `UPDATE projects ... WHERE dependency_version = :seen` then `INSERT ... SELECT ... WHERE changes() = 1`;
  on PostgreSQL the UPDATE locks the project's row, and one that waited re-reads the row under READ COMMITTED, sees
  the raised version and changes nothing. A link refused this way is checked again (up to three tries, then 409
  `conflict`). Removing a link (a deleted task) does not raise the version: it can neither close a loop nor pass
  the limit. As `task_tree_version` does for parents.
- **A refused write is a 400 or a 409, never a 500.** Should a write still break one of those constraints (two
  requests racing for the same unique name, say), `infrastructure/database/constraint-errors.ts` turns it into an
  `ApplicationError` for the REST routes (`worker.ts`, `route-audit.ts`) and MCP tools (`mcp-executor.ts`):

  | Database refusal                                                                 | Answer                                                  |
  | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
  | unique or primary key (SQLite `UNIQUE constraint failed`, PostgreSQL `23505`)    | 409 `conflict`                                          |
  | `CHECK` (PostgreSQL `23514`)                                                     | 400 `invalid_value`, with `constraint` when it is named |
  | foreign key, `NOT NULL`, other `23xxx`; a value PostgreSQL cannot take (`22xxx`) | 400 `invalid_value`                                     |
  | a value past D1's 2,000,000 bytes (`SQLITE_TOOBIG`)                              | 400 `value_too_long`                                    |

  The answer never holds the SQL, the values or the database's message; the Worker logs `database_refused` with the
  code only. Such a refusal means the domain missed a check: add it there.

- **Backup restore** writes rows as the backup holds them, without the domain's checks (a trusted caller, see
  docs/backup.md): the constraints above are all a restore is checked against. A backup taken before
  `users_email_lower` that holds two users whose emails differ only by case is refused at its users (409
  `conflict`): restore it into a release before 0037, or fix the emails in the backup first.

## Text Order

Core compares text by UTF-16 code unit (`a < b`), and D1 sorts it the same way (SQLite's `BINARY`). A PostgreSQL
database sorts text by the collation it was created with, and a server's default is usually a linguistic one
(`en_US.UTF-8`; `en_US.utf8` in the `postgres` image), where `a_b` comes before `a1` and `a` before `B`. ProjectFlare
does not ask for a `C` database. Instead, the orders core relies on say `COLLATE "C"` on PostgreSQL
(`codeUnitOrder` in `infrastructure/database/database.ts`; on D1 the column as it is):

- a project's task list when the database sorts it (past `maxTasksPerProject`), the task search and its cursor
  (`(status place, due date, created_at, id) > cursor`), and the tasks across projects (`listByProjectIds`): core
  sorts the same tasks with `compareTasksInBoardOrder`;
- the overdue scan and the recurrence scan, each project's turn (`row_number() over (... order by ...)`) and the
  pass's order: core's `overdueInTurns` says the same in memory;
- a task's comments (with their cursor) and its changes, newest first with ties by id: core's `mergeTaskTimeline`
  merges the two lists;
- the order a project's automation rules run in, and which of two tasks for one GitHub issue (or of a workspace's
  GitHub integrations) is the one used.

No index changes for this. Those orders were sorted already (on expressions, a joined column, or a window), or an
index gives them up to the time and only the ties by id are sorted (an incremental sort): the same rows are read with
`COLLATE "C"` as without (10,000 tasks: a page of the search reads 10,001 rows either way; the newest 50 of a task's
10,000 comments read 51 rows, 50 before). The other orders are left in the database's collation:

- lists for people (members, projects, categories and milestones by name, tokens, webhooks, notifications, the inbox,
  wiki pages, audit logs): their order is only shown, and their cursors are compared in the database's collation on
  both sides, so a page goes on where the last one stopped whatever it is;
- the project export's and the backup's pages, by id: they read in index order (`tasks_project_id_idx` and the
  primary keys, which have the database's collation). With `COLLATE "C"`, each page of 500 read the project's every
  task (10,000 rows instead of 500), and keeping the index would take a `COLLATE "C"` copy of each of those indexes.
  The pages' order is never compared with core's, and the ids the app makes (UUIDs: lowercase hex and hyphens in
  fixed places, with a fixed prefix where there is one) sort alike under both collations;
- times and dates (`created_at`, `due_on`, ...): ISO forms of digits with the same separators in the same places,
  which a collation does not reorder.

`test/code-unit-order.test.ts` checks each order above with ids such as `a_b`, `a1`, `B` and `a`. CI's real-server
job runs it, and the other PostgreSQL tests, on a database with the server's default collation (`en_US.utf8`)
([development.md](./development.md#postgresql-in-tests-pglite-or-a-real-server)).

## Changing The Schema

Every change is an additive migration, written for **both** databases. A release's migrations run while the previous
release still serves, and going back keeps the new schema, so a migration never drops or renames a table, column or
view, changes a column's type, drops a constraint or makes a column `NOT NULL` afterwards (on D1 that rules out
rebuilding a table too); `test/migrations-additive.test.ts` fails on one, apart from three D1 migrations from before
the first release. Dropping an index or a trigger and updating rows are allowed.

1. `migrations/NNNN_name.sql` (SQLite) and `migrations-postgres/NNNN_name.sql` (PostgreSQL).
2. `node scripts/db/schema-types.ts` to regenerate `schema.ts`.
3. `pnpm test`: `test/database-schema.test.ts` fails if the two schemas differ in tables, columns, nullability,
   unique indexes, foreign keys (with their `ON DELETE`), the number of `CHECK` constraints a table has, or triggers,
   or if `schema.ts` is out of date.

Integration tests (`test/mcp.test.ts`, `test/task-history.test.ts`, `test/wiki-revisions.test.ts`, …) run against
both databases: D1 through `node:sqlite`, PostgreSQL through PGlite (`test/support/databases.ts`). The PostgreSQL
schema is built once per run (`test/support/postgres-template.ts`, a Vitest global setup) and every PGlite a test
opens is closed after it (`test/support/open-databases.ts`): an open PGlite keeps about 250 MB. With
`TEST_POSTGRES_URL` the same tests run on a real PostgreSQL server instead, as CI's `postgres` job does
(docs/development.md).
