# ADR 0001: Authentication in managed mode

- Status: accepted (implemented for issue #61)
- Date: 2026-12-26

## Context

A managed offering is planned in which a control plane (a separate repository) deploys **the same official release**
of ProjectFlare as an independent instance per customer (`docs/licensing.md`, `docs/releases.md`). Self-hosted
installations sign in through Cloudflare Access, and that stays.

The self-hosted first run does not suit an instance made for a customer we do not know in advance:

- the first person to sign in becomes the owner (or the person named by `INITIAL_OWNER_EMAIL`);
- without `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD`, the Access application is learned from the first sign-in;
- users are keyed by email, which an identity provider may let people change.

What must hold in managed mode: no instance answers before its owner is set; the owner is set once, by the control
plane, and cannot be taken by a first visitor or a retry; identities cannot be forged, replayed against another
instance or merged by email; a configuration that is incomplete refuses everything (fail closed); and the existing
authorization (organization and project roles, API tokens with project limits and revocation, invitations,
attachments, Remote MCP) is reused, not written again.

## Options considered

| Option                                                                     | For                                                                                                    | Against                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Cloudflare Access per instance** (one Access application each)        | No new code; what self-hosting does.                                                                   | One Access application per customer in our account; customers' own IdPs and their users would live in our Zero Trust organization; per-seat Access cost; email identity. |
| **B. OIDC ID token from an external IdP, verified by the Worker** (chosen) | Standard; any IdP (or the control plane's own login) can issue it; `iss` + `sub` is a stable identity. | The Worker verifies JWTs and fetches keys itself; a gateway (or the IdP's session) must put the token on each request.                                                   |
| C. Sessions issued by ProjectFlare itself (password / magic link)          | No dependency on an IdP.                                                                               | Account recovery, MFA, password storage and email delivery become ours; not where this project wants to be.                                                              |
| D. Shared secret between control plane and Worker per request              | Simple.                                                                                                | Every request goes through the control plane; the secret identifies the control plane, not the person.                                                                   |

## Decision

`AUTH_MODE=managed` signs people in with an **OIDC ID token (JWT)** issued by the identity provider the control
plane chooses, verified by the Worker on every request. Cloudflare Access stays the default for self-hosting; the
two never mix in one instance.

### Configuration (all required; otherwise every request is refused with 503 `auth_not_configured`)

| Variable              | Meaning                                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| `AUTH_MODE`           | `managed`                                                                                                |
| `MANAGED_INSTANCE_ID` | This instance's id, as the control plane knows it.                                                       |
| `OIDC_ISSUER`         | The issuer, an `https://` URL, compared exactly with `iss`.                                              |
| `OIDC_AUDIENCE`       | The audience (client id) the token must name in `aud`.                                                   |
| `OIDC_JWKS_URL`       | The issuer's JWKS, an `https://` URL. Set explicitly: no discovery request decides where keys come from. |
| `PROVISIONING_SECRET` | A secret only the control plane holds, for the provisioning endpoints. Never a customer's credential.    |

### The token

- Sent as `Authorization: Bearer <jwt>` or the cookie `pf_id_token` (set by the gateway, `HttpOnly; Secure;
  SameSite=Lax`). Changing requests from a browser are already refused across sites (`refuseCrossSite`).
- Signature: `RS256` or `ES256` only, with a `kid` found in the JWKS. `none`, `HS*` and anything else are refused.
- Claims: `iss` equals `OIDC_ISSUER`; `aud` contains `OIDC_AUDIENCE`; `exp` is in the future; `nbf` and `iat`, if
  present, are not more than 60 seconds ahead; the lifetime (`exp` − `iat`) is at most 24 hours; `sub` is a non-empty
  string; `pf_instance` equals `MANAGED_INSTANCE_ID`, so a token for another instance of the same IdP client is
  refused even when the audience is shared; `email` is present with `email_verified: true`.
- Keys: fetched from `OIDC_JWKS_URL`, cached for 10 minutes. A `kid` not in the cache refetches the set (at most
  every 30 seconds, since anyone can send an unknown `kid`); when the fetch fails, the keys already known stay valid.
  Rotation is therefore: publish the new key in the JWKS, start signing with it, remove the old key after the
  longest token lifetime.

### Sessions and revocation

The instance keeps no session: the token is the session, and the gateway or IdP renews it. Tokens should live
minutes (an hour at most is recommended; 24 hours is the hard limit). To take someone's access away at once, remove
them from the organization in ProjectFlare (authorization is checked on every request); to stop every token of a
compromised key, remove the key from the JWKS. API tokens for MCP and scripts stay ProjectFlare's own, with their
project limits and revocation.

### Identity

- A person is **`iss` + `sub`** (`user_identities`), never their email. The first sign-in of an identity creates a
  user with a random id; later sign-ins find it by `iss` + `sub`, even after the email changed.
- An email the IdP reports is stored when it is free; if another user already has it, the identity is refused
  (403 `identity_email_in_use`) rather than merged into that user. An email change that would collide keeps the
  old email.
- Existing users (for example from a self-hosted Access installation moved to managed mode) are linked only
  explicitly, by the control plane: `POST /api/system/identities` with the provisioning secret links an `iss` +
  `sub` to the user with a given email, once, and never moves an identity between users.
- Invitations are accepted by email at sign-in as today; that is safe here because the email is verified.

### Provisioning the owner

`POST /api/system/provision` with `Authorization: Bearer <PROVISIONING_SECRET>` and
`{ instanceId, owner: { issuer, subject, email, name } }` makes that identity the owner of the instance's
organization. It succeeds **once**: the record is a single row (`system_provisioning`) inserted only if absent, so
concurrent or repeated calls agree on one owner; a repeat for the same owner answers 200 again, one for another
owner 409 `already_provisioned`. `instanceId` must equal `MANAGED_INSTANCE_ID` and `issuer` `OIDC_ISSUER`. Until it
has run, every request (REST and MCP) is refused with 503 `instance_not_provisioned`. In managed mode nobody
becomes owner by signing in first, the Access application is never learned, and the development fallback is never
used.

The provisioning secret is the control plane's credential only. It does not sign anyone in, it is not accepted by
any other route, and customers never receive it.

## Consequences

- Self-hosted installations are unchanged: Access, its learning, `INITIAL_OWNER_EMAIL` and invitations behave as
  before.
- The authorization (`createRequestAccess`, the route table, MCP's token permissions) is shared: managed mode only
  decides _who_ the user is. One code path binds a verified identity to a user.
- A gateway or IdP integration must attach the token; that is the control plane's work and out of scope here.
- Not covered: account sign-up, the control plane, IdP operation, per-request session revocation lists.
