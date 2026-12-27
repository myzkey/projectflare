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

Moving existing data from D1 to PostgreSQL is done with the export and import of the backup feature (planned), not
by copying tables.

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

## Changing The Schema

Every change is an additive migration, written for **both** databases:

1. `migrations/NNNN_name.sql` (SQLite) and `migrations-postgres/NNNN_name.sql` (PostgreSQL).
2. `node scripts/db/schema-types.ts` to regenerate `schema.ts`.
3. `pnpm test`: `test/database-schema.test.ts` fails if the two schemas differ in tables, columns, nullability,
   unique indexes, foreign keys (with their `ON DELETE`), the number of `CHECK` constraints a table has, or triggers,
   or if `schema.ts` is out of date.

Integration tests (`test/mcp.test.ts`, `test/task-history.test.ts`, `test/wiki-revisions.test.ts`, …) run against
both databases: D1 through `node:sqlite`, PostgreSQL through PGlite (`test/support/databases.ts`). The PostgreSQL
schema is built once per run (`test/support/postgres-template.ts`, a Vitest global setup) and every PGlite a test
opens is closed after it (`test/support/open-databases.ts`): an open PGlite keeps about 250 MB.
