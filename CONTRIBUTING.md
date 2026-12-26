# Contributing to ProjectFlare

Thank you for helping. Issues and pull requests are welcome.

## License of contributions

ProjectFlare is licensed under the Apache License 2.0. By opening a pull request you agree that your contribution
is licensed under it too (Apache-2.0 section 5, "inbound = outbound"). There is no CLA and no copyright assignment.

- Contribute only what you have the right to: your own work, or code under a license compatible with Apache-2.0
  (MIT, BSD, ISC, Apache-2.0…) with its notice kept.
- Do not copy code, tests or text from GPL- or AGPL-licensed projects (for example EdgeEver). They may inform a
  design; the implementation must be your own.
- A new production dependency must be under a permissive license (`docs/licensing.md`) and should be avoided when a
  few lines of our own will do.

## Making a change

- Read `docs/architecture.md` and `docs/development.md`: Clean Architecture in `packages/core`, Feature-Sliced
  Design in `apps/web`, Markdown-first documents.
- Database changes are new migrations, for D1 (`migrations/`) and PostgreSQL (`migrations-postgres/`); existing
  migrations are never edited. Then run `node scripts/db/schema-types.ts`.
- Add or update tests: unit tests in `test/` (they run on D1 and PostgreSQL where the database is involved) and E2E
  tests in `e2e/` for user-facing flows.
- Run `pnpm check` and `pnpm build` before opening the pull request.
- Commit messages follow Conventional Commits (checked by commitlint).

## Releases

Official releases and what they contain are described in `docs/releases.md`.

## Security

Please report vulnerabilities privately as described in `SECURITY.md`, not in a public issue.
