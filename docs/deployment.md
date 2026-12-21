# Deployment

ProjectFlare follows a Wrangler-first deployment shape. Cloudflare resource bindings are declared in `wrangler.toml`, and the app is built and deployed through `pnpm deploy`.

To deploy from the browser only (Fork + Workers Builds, automatic updates), follow [setup-browser.md](setup-browser.md). `pnpm deploy:cloudflare` does the same from a terminal: it finds or creates D1, R2 and the Queue, generates the Wrangler config, migrates, deploys and checks `/api/health` (see [operations.md](operations.md)). The manual steps below remain available.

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
```

## Secrets

GitHub webhooks are refused (`503 github_webhook_secret_not_configured`) until `GITHUB_WEBHOOK_SECRET` is set as a Worker secret, and then every delivery must carry a valid `X-Hub-Signature-256`:

```sh
wrangler secret put GITHUB_WEBHOOK_SECRET
```

Local development (`AUTH_MODE=development`, set by `pnpm dev`) can omit this secret.

## Migrate And Deploy

Apply remote D1 migrations and deploy:

```sh
pnpm db:migrate
pnpm deploy
```

## Cloudflare Access

Put the Worker behind Cloudflare Access for authenticated use.

Requests that do not come through Access are refused with `401 unauthenticated`.

Set `ACCESS_TEAM_DOMAIN` (e.g. `acme.cloudflareaccess.com`) and `ACCESS_AUD` (the application's AUD tag) as Worker variables to verify the `Cf-Access-Jwt-Assertion` token against Access's signing keys. This is recommended: without them ProjectFlare trusts the `CF-Access-Authenticated-User-Email` header, which anyone can send if the Worker is also reachable outside Access (for example on its `workers.dev` hostname).

`AUTH_MODE` must stay unset on a deployed Worker. `AUTH_MODE=development` signs in every request without Access as the owner, and is meant only for `wrangler dev` and tests.

### Members And Invitations

ProjectFlare is invite-only. Access decides who can reach the Worker; ProjectFlare decides what each signed-in person can see:

- The first person to sign in to a fresh installation becomes the owner of the organization.
- Everyone else needs an invitation. Owners and admins invite people from **Organization → Members** (optionally straight into a project). Project admins then add organization members to their project from the project's **Members** page.
- An invitation is accepted when the invited email signs in, by the link or not. Invitations expire after 7 days and can be resent or revoked.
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

Local development (`pnpm dev`, which sets `AUTH_MODE=development`) signs in requests without Access headers as `local@example.com`, the owner of the demo organization. Send `CF-Access-Authenticated-User-Email` yourself to try other users.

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
