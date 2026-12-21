# Set Up ProjectFlare From The Browser

This guide installs ProjectFlare with only a GitHub account and a Cloudflare account. Nothing runs on your computer.
Updates arrive automatically from the upstream repository (see [Updates](#updates)).

## 1. Fork

Open <https://github.com/myzkey/projectflare> and press **Fork**. Keep the default branch `main`.

## 2. Connect The Fork To Workers Builds

In the Cloudflare dashboard: **Workers & Pages → Create → Import a repository**, choose your fork, then set:

| Setting        | Value                                          |
| -------------- | ---------------------------------------------- |
| Build command  | `pnpm install --frozen-lockfile && pnpm build` |
| Deploy command | `pnpm deploy:cloudflare`                       |
| Root directory | `/`                                            |

Under **Build variables** you may set (all optional):

| Variable                      | Default               | Meaning                                                   |
| ----------------------------- | --------------------- | --------------------------------------------------------- |
| `PROJECTFLARE_WORKER_NAME`    | `projectflare`        | Worker name. Must match the Worker you created.           |
| `PROJECTFLARE_D1_NAME`        | `projectflare`        | D1 database, reused if it exists, created otherwise.      |
| `PROJECTFLARE_D1_ID`          |                       | Use this D1 database id instead of looking it up by name. |
| `PROJECTFLARE_R2_BUCKET`      | `projectflare-files`  | R2 bucket for attachments.                                |
| `PROJECTFLARE_QUEUE_NAME`     | `projectflare-events` | Queue for webhooks, notifications and automations.        |
| `PROJECTFLARE_ROUTE`          |                       | A custom domain, e.g. `pm.example.com`.                   |
| `PROJECTFLARE_URL`            | workers.dev URL       | URL the deploy check calls.                               |
| `PROJECTFLARE_UPDATE_CHANNEL` | `stable`              | `stable` or `edge`, shown by `/api/health`.               |

The build token needs permission to edit D1, R2, Queues and Workers (the default Workers Builds token has them).

Each deploy then:

1. finds the D1 database, R2 bucket and Queue, and creates the missing ones;
2. writes `.wrangler/generated.toml` from `wrangler.toml` with their ids (the repository file is never edited);
3. applies the D1 migrations;
4. deploys the Worker;
5. calls `/api/health` until it answers with the build just deployed and the newest migration. If it never does, the build fails.

## 3. Protect It With Cloudflare Access

**Zero Trust → Access → Applications → Add an application → Self-hosted**, for the Worker's hostname. Add a policy that allows your team (for example your email domain).

Then, so that the Worker verifies the Access token instead of trusting a header, add two **variables** to the Worker (**Settings → Variables and Secrets**):

- `ACCESS_TEAM_DOMAIN`: your team domain, e.g. `acme.cloudflareaccess.com`
- `ACCESS_AUD`: the application's **Application Audience (AUD) Tag**

Requests without Access are refused. Never set `AUTH_MODE` on a deployed Worker: `development` makes every visitor an owner.

If you use the Remote MCP endpoint, add a second Access application for the path `/mcp` with a **Bypass** policy: MCP clients authenticate with API tokens instead.

## 4. Secrets (Optional Integrations)

In **Settings → Variables and Secrets**, add as **Secret**:

- `GITHUB_WEBHOOK_SECRET`: required before GitHub webhooks are accepted.

## Updates

Your fork contains `.github/workflows/sync-upstream.yml`. Enable it once under the fork's **Actions** tab.

- Every day it checks the upstream repository. **stable** follows the latest release, **edge** the main branch. Choose with the repository variable `PROJECTFLARE_UPDATE_CHANNEL` (**Settings → Secrets and variables → Actions → Variables**).
- When your fork has no changes of its own, it fast-forwards `main`, and Workers Builds deploys the update.
- When your fork has its own commits, it opens a pull request instead of overwriting them.
- When an update changes the workflows themselves, or anything fails, it opens an issue. Your running app is not touched.

You can also run it by hand: **Actions → Sync upstream → Run workflow**.
