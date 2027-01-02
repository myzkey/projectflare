# Public contracts

Versioned contracts between ProjectFlare and anything outside it. This folder is their single source: a consumer
(a control plane, for example) takes the schema from an official tag of this repository and validates against it in
its own CI, and keeps no schema of its own.

| Contract         | Schema                                                               | Examples                                                                                                    |
| ---------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Release metadata | [release-metadata.v1.schema.json](./release-metadata.v1.schema.json) | [verified](./release-metadata.v1.example.json), [unverified](./release-metadata.v1.unverified.example.json) |
| Instance ping    | [instance-ping.v1.schema.json](./instance-ping.v1.schema.json)       | [example](./instance-ping.v1.example.json)                                                                  |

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

## Instance ping

The instance ping is the version report of a self-hosted installation: the body of `POST /v1/instances/ping`, sent
to the maintainer's receiver. It exists so that the maintainer can see which versions are still running. v0.0.5 and
older send nothing. From the release after it, an installation sends this body about once a day **only after one of
its admins opted in and only to the address the installation configured** (`VERSION_REPORT_URL`; there is no
built-in one). It is off by default, and [operations.md](../operations.md#version-report) says what is sent, when,
what the receiver keeps and how to stop it.

### Fields

| Field            | Meaning                                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`  | `1`.                                                                                                                                                                        |
| `instanceId`     | A random UUID (version 4, lower case) made for this purpose after the admin opted in. It is derived from nothing: no user, organization, account, host name or resource id. |
| `version`        | The version the running Worker reports (`X.Y.Z`, as in `/api/health`).                                                                                                      |
| `build`          | The build id the running Worker reports: the first 12 hex characters of the deployed commit. An installation without such a build id does not report.                       |
| `database`       | `d1` or `postgresql`: the kind of database only, never its name or address.                                                                                                 |
| `releaseChannel` | `stable` or `edge`.                                                                                                                                                         |

These six fields are the whole report. The schema allows no other field, so a body that carries anything else (a
host name, an email, a URL, a count, free text, diagnostics) is not an instance ping and a receiver refuses it. The
time of the report is not sent: the receiver notes when it arrived.

### What a receiver must do

- Refuse a body that does not match the schema, unknown fields included, and a body larger than 1024 bytes, before
  it stores anything.
- Keep one row per `instanceId`, holding these fields and the times it first and last heard from that id. Nothing
  else about the request is kept: no IP address, no header, no body in a log.
- Treat the report as self-declared and unverified. It is no register of installations and no count of all of
  them: an installation that did not opt in is never seen, and silence does not prove that one stopped.
- Give nothing back but a status: the endpoint offers no read of records, ids or totals.

### How the contract changes

- Schema version 1 is closed: no field is added to it, and no enumeration gets a new value, because a receiver of
  version 1 refuses what it does not know.
- Any change is a new schema version in a new file (`instance-ping.v2.schema.json`) published next to this one, and
  a new field is first described here, in the documents an admin reads before opting in.
- A receiver takes the schema from an official tag or commit of this repository and validates against it in its own
  CI.
