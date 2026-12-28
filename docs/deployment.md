# Deployment

ProjectFlare follows a Wrangler-first deployment shape. Cloudflare resource bindings are declared in `wrangler.toml`, and the app is built and deployed through `pnpm run deploy` (the same as `pnpm deploy:cloudflare`).

The quickest way is the **Deploy to Cloudflare** button in the README; to deploy from the browser only (button or Fork + Workers Builds, automatic updates), follow [setup-browser.md](setup-browser.md). `pnpm deploy:cloudflare` does the same from a terminal: it finds or creates D1, R2 and the Queue, generates the Wrangler config, migrates, deploys and checks `/api/health` (see [operations.md](operations.md)). The manual steps below remain available.

The default OSS flow intentionally does not require Terraform or a setup shell script. Use the Cloudflare dashboard or Wrangler CLI for one-time account resources such as D1, R2, Queues, Access, and secrets.

## Cloudflare Resources

Create a D1 database:

```sh
wrangler d1 create projectflare
```

Copy the generated `database_id` into `wrangler.toml`.

Create an R2 bucket:

```sh
wrangler r2 bucket create projectflare-files
```

Create the queue:

```sh
wrangler queues create projectflare-events
wrangler queues create projectflare-events-dlq
```

## Secrets

GitHub webhooks are refused (`503 github_webhook_secret_not_configured`) until `GITHUB_WEBHOOK_SECRET` is set as a Worker secret, and then every delivery must carry a valid `X-Hub-Signature-256`:

```sh
wrangler secret put GITHUB_WEBHOOK_SECRET
```

Local development (`AUTH_MODE=development`, set by `pnpm dev`) can omit this secret.

Each organization also has its own GitHub webhook URL and secret, made by an organization admin under **Integrations → GitHub** and derived from `GITHUB_WEBHOOK_SECRET`. When the installation hosts organizations that do not trust each other, give GitHub only those, not `/api/github/webhook` with `GITHUB_WEBHOOK_SECRET` (see [Security](security.md#github)).

Generic webhooks are posted to `/api/webhooks/generic/<endpointId>`. The legacy URL that names a project instead (`/api/webhooks/generic/<projectId>`, from older versions) answers `401 invalid_webhook_token` unless the Worker variable `GENERIC_WEBHOOK_PROJECT_URLS` is `true`; set it only while senders of that URL are moved to their endpoint URL.

## Migrate And Deploy

Apply remote D1 migrations and deploy:

```sh
pnpm db:migrate
pnpm run deploy
```

(`pnpm deploy` without `run` is pnpm's own command, not this script.)

## Cloudflare Access

Put the Worker behind Cloudflare Access for authenticated use.

Requests that do not come through Access are refused with `401 unauthenticated`.

Set `ACCESS_TEAM_DOMAIN` (e.g. `acme.cloudflareaccess.com`) and `ACCESS_AUD` (the application's AUD tag) as Worker variables to verify the `Cf-Access-Jwt-Assertion` token against Access's signing keys. `pnpm run deploy` writes `keep_vars = true` into the config it deploys, so variables added in the dashboard (these two, `ACCESS_TRUST_HEADERS`, …) stay through later deploys; a plain `wrangler deploy` of your own config replaces them unless that config also sets `keep_vars = true`. It also writes `workers_dev = true` and `preview_urls = false`: the app is served on its `workers.dev` hostname, and the preview URL of each version is another hostname that the Access application does not cover. A value you set in `wrangler.toml` wins.

The Access application is never learned from a sign-in: a Worker reachable without Access (its `workers.dev` hostname, by default) cannot tell a token that came through your Access application from one a stranger got from an Access team of their own, so whoever sent one first would own the installation. An application that an earlier version recorded in `access_settings` from the first sign-in is still accepted, as if the two variables named it, and `/api/health` then reports `"access": "learned"`; to change it, set the two variables (they win), or delete the row. To name the first owner, for example when Workers are set up for others, set `INITIAL_OWNER_EMAIL` together with `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` before the first deploy: then only that person becomes the first owner. If only one of `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` is set, nobody can sign in until the other is.

Until Access is set, nobody can sign in: the API answers `401 access_not_configured`, the app shows how to set Access up, and `/api/health` reports `"access": "unconfigured"`. A Worker fresh from the deploy button is reachable on its `workers.dev` hostname without Access, where anyone could send the `CF-Access-Authenticated-User-Email` header, so it is not trusted by default. Only if the Worker can be reached solely through Access may you set `ACCESS_TRUST_HEADERS=true` to trust that header without verifying the JWT (deployments made before this change relied on it and need the variable, or better the two above).

`AUTH_MODE` must stay unset on a deployed Worker. `AUTH_MODE=development` signs in every request without Access as the owner, and is meant only for `wrangler dev` and tests. As a safeguard, a Worker deployed by the deploy script (it has a `BUILD_ID`) ignores it. A deployed Worker whose database binding is missing answers `503 database_required` instead of showing demo data.

### Members And Invitations

ProjectFlare is invite-only. Access decides who can reach the Worker; ProjectFlare decides what each signed-in person can see:

- The first person to sign in to a fresh installation becomes the owner of the organization.
- Everyone else needs an invitation. Owners and admins invite people from **Organization → Members** (optionally straight into a project). Project admins then add organization members to their project from the project's **Members** page.
- Someone who belongs to no organization yet joins when the invited email signs in, by the link or not. Someone who already belongs to an organization joins another only by opening the invitation link and choosing **Accept**, so nobody is added to an organization without agreeing. Invitations expire after 7 days and can be resent or revoked.
- Anyone can leave an organization from **Personal settings → Memberships**, except its last owner, who makes someone else owner first.
- Someone who signs in without an invitation sees a page asking them to get one.

Make sure your Access policy also lets the invited people sign in (for example, allow your company's email domain, or add each address).

Roles:

| Organization role | Can                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Owner             | Everything, including making or removing owners. An organization always keeps one owner. |
| Admin             | Organization settings, invitations, members, and every project (as project admin).       |
| Member            | Only the projects they are added to, with a project role.                                |

| Project role | Can                                                                           |
| ------------ | ----------------------------------------------------------------------------- |
| Admin        | Project members, statuses, webhooks, notification channels, project settings. |
| Editor       | Create and edit tasks, comments, wiki pages and attachments.                  |
| Viewer       | Read only.                                                                    |

Every `/api` route declares the role it needs in `packages/cloudflare/src/presentation/http/access-control.ts`; a route without a rule is refused, and `test/access-control.test.ts` fails if one is missing.

Local development (`pnpm dev`, which sets `AUTH_MODE=development`) signs in requests without Access headers as `local@example.com`, who becomes the owner of the demo organization on
the first request (and again whenever they belong to no organization; later requests write nothing). Send `CF-Access-Authenticated-User-Email` yourself to try other users.

### Invitation Emails

Invitations are emailed through [Cloudflare Email Service](https://developers.cloudflare.com/email-service/). It is optional: without it, the invite form shows the invitation link to send by hand.

1. Onboard a sending domain in Email Service (sending to any address needs the Workers Paid plan; on Free it only sends to verified addresses).
2. Uncomment the `send_email` binding in `wrangler.toml` and set the sender address:

```toml
[[send_email]]
name = "EMAIL"

[vars]
INVITE_FROM_EMAIL = "invites@example.com"
```

If sending fails (for example, the domain is not onboarded yet), the invitation is still created and its link is shown instead.

## Managed Mode

An instance run by a control plane for a customer signs in with an OIDC ID token from an external identity provider instead of Cloudflare Access: set `AUTH_MODE=managed` with `MANAGED_INSTANCE_ID`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL` and the secret `PROVISIONING_SECRET`. With any of them missing, every request is refused (503 `auth_not_configured`); until the control plane provisions the owner with `POST /api/system/provision`, every request is refused with 503 `instance_not_provisioned`. Nobody becomes owner by signing in first, the Access application is never learned and the development user is never used. `/api/health` reports `"authMode": "managed"` and whether the instance is configured and provisioned. The token's checks, key rotation, sessions, identities and the provisioning contract are in [ADR 0001](./adr/0001-managed-mode-authentication.md).
