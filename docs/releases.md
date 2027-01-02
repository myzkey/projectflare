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
4. When a security fix ships, or the supported range changes, update `scripts/release/policy.json`:
   `securityFixes` lists every known fix (`id`, `severity`, `fixedIn`, optional `introducedIn`, `url` on
   `github.com/myzkey/projectflare`), not only this release's; `supportMinimumVersion` is the oldest supported
   version, written without `v` (now `"0.0.5"`; `null` states none). A floor is only ever set to a version the
   upgrade CI proves: keep `oldest` in `scripts/upgrade/matrix.json` at the same release (`"v0.0.5"`), so that only
   supported releases are checked and the floor is always one of them.
5. Merge to `main` and wait for the **Direct upgrades** workflow of that commit to be green
   ([updates.md](./updates.md#direct-updates)): its result is what the release states as verified. A release is not
   made from a commit whose run failed. Then create the GitHub Release `vX.Y.Z` on that commit (not a draft kept for later edits of its
   assets, not a pre-release). The notes list user-visible changes, new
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
6. Publishing starts the workflow **Release metadata**, which attaches `release-metadata.json`
   ([updates.md](./updates.md#release-metadata), [contracts](./contracts/README.md)). Check that the run passed and
   the release has the file. Until then, and for good if the run fails, installations see the release without
   metadata: they can update, and are told that support and compatibility are unknown. A failed run is fixed by a
   new release, or run again by hand (**Actions → Release metadata → Run workflow**) when the cause was outside
   the release. The file of a published release is never replaced, and older releases are not given one.
