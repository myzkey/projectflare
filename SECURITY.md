# Security Policy

## Reporting a Vulnerability

Please do not open a public issue or pull request for a vulnerability. Report it privately: on GitHub, open **Security → Report a vulnerability** in this repository. If that button is not there, open an issue that only asks for a private contact, without any detail of the problem.

Say what an attacker can do, how to reproduce it, and the version (`/api/health` shows it). Test only on an installation of your own.

## Supported Versions

Fixes go into the latest release. Installations update from **Settings → Updates** or as described in [docs/updates.md](docs/updates.md).

## Running ProjectFlare Safely

- Put Cloudflare Access in front of the Worker before you share its URL, and name the first owner: see [Cloudflare Access](docs/deployment.md#cloudflare-access).
- Never set `AUTH_MODE` on a deployed Worker.
- What the app checks itself, and what it leaves to you, is in [docs/security.md](docs/security.md).
