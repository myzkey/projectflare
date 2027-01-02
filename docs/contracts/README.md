# Public contracts

Versioned contracts between ProjectFlare and anything outside it. This folder is their single source: a consumer
(a control plane, for example) takes the schema from an official tag of this repository and validates against it in
its own CI, and keeps no schema of its own.

| Contract         | Schema                                                               | Examples                                                                                                    |
| ---------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Release metadata | [release-metadata.v1.schema.json](./release-metadata.v1.schema.json) | [verified](./release-metadata.v1.example.json), [unverified](./release-metadata.v1.unverified.example.json) |

## Release metadata

`release-metadata.json` is a file attached to an official GitHub Release of `myzkey/projectflare`
([releases.md](../releases.md)). It is the only source of what a release supports, which versions were proven to
update to it directly, and which versions known security fixes concern. The release workflow writes it from the
release's own tag and commit ([updates.md](../updates.md#release-metadata)). A release published before the file
existed (v0.0.1 to v0.0.5) has none and never gets one: its assets are not changed afterwards.

It is fetched with a plain `GET` of
`https://github.com/myzkey/projectflare/releases/download/<tag>/release-metadata.json`. The request needs no
authentication and carries nothing about who asks.

### Fields

| Field                          | Meaning                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schemaVersion`                | `1`. A reader that finds another number treats the file as unsupported and shows nothing from it.                                                                                                |
| `repository`                   | `myzkey/projectflare`, always.                                                                                                                                                                   |
| `tag`, `version`               | The release tag (`vX.Y.Z`) and the same version without the `v`.                                                                                                                                 |
| `commit`, `build`              | The commit the tag points to (40 hex characters) and its first 12, which is the build id a deployed release reports (`/api/health`).                                                             |
| `channel`                      | `stable`, always: pre-releases get no metadata.                                                                                                                                                  |
| `publishedAt`                  | When the release was published (UTC).                                                                                                                                                            |
| `releaseNotesUrl`              | The release's page on GitHub.                                                                                                                                                                    |
| `support.minimumVersion`       | The oldest version still supported when this release came out. `null`: no support range was stated, so support is unknown.                                                                       |
| `directUpgrade.status`         | `verified`: the upgrade CI updated every version in `verifiedFrom` straight to this release, on D1 and on PostgreSQL. `unverified`: the release was published without that result.               |
| `directUpgrade.verifiedFrom`   | The versions that were tested, oldest first. A version not listed was not tested, whether it lies inside the range or not.                                                                       |
| `directUpgrade.minimumVersion` | The oldest entry of `verifiedFrom`, or `null`.                                                                                                                                                   |
| `securityFixes`                | Every known security fix up to this release, not only this release's own. A version is concerned by an entry when it is older than `fixedIn` and, if `introducedIn` is given, not older than it. |
| `securityFixes[].severity`     | `low`, `moderate`, `high` or `critical`, as in the advisory.                                                                                                                                     |
| `securityFixes[].url`          | The advisory or release note, on `github.com/myzkey/projectflare`.                                                                                                                               |

Support and direct upgrade are separate statements. A version older than `support.minimumVersion` is out of
support: it gets no fixes, and nothing else follows from it (it is not blocked and not declared unsafe). A version
missing from `directUpgrade.verifiedFrom` may still update fine; it was not tested, so nothing is promised.

### What a reader must do

- Accept the file only for the release it was attached to: `repository`, `tag`, `version` and `commit` must be that
  release's, the tag's commit being checked against GitHub separately. Anything else is a mismatch.
- Treat a missing file, a file that cannot be read, an unknown `schemaVersion`, a mismatch and a channel other than
  `stable` as "unknown": show no support state, no security state and no upgrade promise from it. None of these is
  an error of the installation, and none may stop it from working.
- Ignore fields it does not know. Reject the whole file when a field it knows has a value the schema does not
  allow.

### How the contract changes

- Within schema version 1 only optional fields are added. Nothing is removed, renamed or given another meaning, and
  no enumeration gets a new value that an existing reader would have to understand.
- Any other change is a new schema version in a new file (`release-metadata.v2.schema.json`), published next to
  this one. Readers of version 1 then report "unsupported" until they are updated, which is why such a change is
  announced one release ahead.
- The metadata of a published release is never replaced.
