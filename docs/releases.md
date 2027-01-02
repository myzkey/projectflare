# Releases

An **official release** of ProjectFlare is a GitHub Release of `myzkey/projectflare` with a tag `vMAJOR.MINOR.PATCH`
(for example `v0.0.4`). The release is the **commit the tag points to**; its source archive
(`https://codeload.github.com/myzkey/projectflare/tar.gz/<commit>`) is the artifact. There are no other binaries or
packages: an installation builds the release itself.

- Only GitHub Releases count: not `main`, not a tag without a release, not a pre-release or draft.
- A published release's tag is never moved. The updater (`docs/updates.md`) records the tag **and** the commit and
  refuses to go on if they no longer match, so a moved tag stops an update instead of changing what is deployed.
- Versions follow Semantic Versioning. Before 1.0.0 a minor version may change APIs or contracts; the release notes
  say so.
- The license of each release is the `LICENSE` file at its commit (`docs/licensing.md`).

## What a control plane relies on

A control plane (or any automation) that deploys ProjectFlare pins a release by **tag and commit**, as the built-in
updater does, and reads only these from it:

- the release's `scripts/cloudflare/deploy.ts`, which ensures resources, applies migrations, deploys and verifies;
- the D1 and PostgreSQL migrations in `migrations/` and `migrations-postgres/`, which are only ever added to;
- the documented APIs and environment variables of that release.

## Making a release

1. Update `version` in the root `package.json`.
2. Regenerate the third-party notices: `pnpm licenses:notices` (`pnpm licenses:check` only checks them).
3. Run `pnpm check` and `pnpm build`.
4. Merge to `main`, then create the GitHub Release `vX.Y.Z` on that commit. The notes list user-visible changes, new
   migrations (D1 and PostgreSQL), changed contracts or environment variables, and any license change.
   - When `.github/workflows` changed since the last release (`git diff --stat <last tag> -- .github/workflows`), the
     notes also say that a fork kept up to date by `sync-upstream.yml` stops on this update, because the workflow
     token cannot push workflow files: it opens an issue, and the fork's owner uses **Sync fork** on the repository
     page once ([updates.md](./updates.md#forks-and-workflow-changes)). The first such release is v0.0.5,
     which adds the CI workflows (`check.yml`, `e2e.yml`, `static-analysis.yml`, `i18n-validation.yml`,
     `security.yml`).
   - When `wrangler.toml` changed since the last release (`git diff <last tag> -- wrangler.toml`), the notes also
     say that a copy made by the "Deploy to Cloudflare" button and kept up to date by `sync-upstream.yml` stops on
     this update until its owner adds the new lines to the copy's own `wrangler.toml` and runs the workflow again,
     with **wrangler_merged** where a line holds an id of their own
     ([updates.md](./updates.md#forks-and-workflow-changes)). List the added lines in the notes.
