# Security and operations

## Credentials and network

Use separate app keys, Reverb credentials, database roles and Redis access controls for each environment. Production needs `APP_ENV=production`, `APP_DEBUG=false`, an HTTPS `APP_URL`, secure session cookies and TLS at the public edge. Restrict direct access to the app, Redis, PostgreSQL and the internal Reverb listener.

Only the Reverb application key, public endpoint, port and scheme belong in client-side Vite variables. Keep the signing secret, application key, database URL, AI tokens, invitations and unlisted join keys private. Redact cookies, authorization headers, request bodies, query strings and provider output in proxies and tracing systems. Build assets with the correct public endpoint.

| Setting | Operational meaning |
| --- | --- |
| `BROADCAST_CONNECTION=reverb` | Send private invalidations using the framework broadcaster. Keep a queue worker running. |
| `REVERB_SERVER_HOST`, `REVERB_SERVER_PORT` | Bind the internal Reverb listener. |
| `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME` | Public host and port. Use `https` and the TLS port for secure WebSockets. |
| `REVERB_APP_ALLOWED_ORIGINS` | Limit browser origins to the expected host names. |
| `REVERB_APP_ACCEPT_CLIENT_EVENTS_FROM=none` | Reject client events that would bypass the normal action path. |

Laravel Echo subscribes to `world.{game}.{player}.{generation}` as a private channel. [Channel authorization](../src/routes/channels.rs) checks the signed-in account, generation, suspension and active game membership. Reverb signs subscriptions and delivers notifications. WSS provides transport encryption. The stock private-channel protocol does not provide end-to-end payload encryption. The notification contains no gameplay data. Game data moves through authenticated HTTPS reads.

Web responses use private, no-store caching and suppress referrers. The installation worker caches a small allowlist of public images and fonts. Private requests, guide pages, game reads and uploaded artwork are excluded. Play requires connectivity.

## Access and audit

Only a trusted server console can bootstrap an administrator. The application stores a SHA-256 digest of a high-entropy, email-bound invitation. Redemption consumes it transactionally. Administrators can revoke pending invitations, change roles and suspend other accounts. Access changes increment the account generation. Server-side session checks reject the old generation on the next request.

- A server administrator manages all games. Playing a character still requires a seat.
- [Account overrides](../src/models/user.rs) control invitations, player suspensions, report review, creation, preset publication, global artwork and AI. Only administrators can set them. Role changes clear the overrides. Per-account quotas are enforced on allocation.
- Owners delegate [world powers](../src/http/handlers/powers.rs) by seat. Custom powers replace the defaults and reset on a seat change. DMs normally see the blueprint, make live interventions, post notices and take snapshots. Grant recovery, moderation and spectating separately. A spectator fetch records its reason before returning terrain and present character positions and health.
- Moderators receive a limited report queue. They cannot review their own cases. A temporary chat mute is scoped to the reported world and independent of snapshots.
- A public listing is visible within the authenticated community. Treat unlisted links as bearer credentials. Prefer a private game for a sensitive group.

[PostgreSQL triggers](../database/migrations/0001_01_02_000000_access.rs) reject updates, deletions and truncation of the audit table. Administrative changes and their audit entries share a transaction. Use a separate migration owner and a least-privilege runtime account. Give that account only insert and select privileges on the log plus the necessary sequence privilege. The UI shows the latest 200 entries.

A database owner or superuser can alter triggers. For protection against privileged tampering, replicate the append-only history to separately controlled immutable storage with a retention policy. Repository code does not provision that infrastructure. Back up the database and application encryption keys separately. Rehearse restoration in isolation.

## AI and files

Off is the default. To offer managed text assistance, configure the Laravel AI provider and its server credentials, then enable `STORY_MANAGED`. Personal connections use the user's chosen model, an encrypted API key and an exact HTTPS base URL from `STORY_ENDPOINTS`. Allow only trusted OpenResponses providers. Restrict outbound traffic at the network layer to approved hosts and block access to private and metadata networks.

Shared narration charges the world owner's request allowance. Personal requests charge the requesting user. The default `STORY_DAILY_REQUESTS` is 50 per account over a rolling day. The application reserves a request before calling a provider and records reported token usage after success. Failed requests can consume quota. There is no payment processing. Provider failure leaves normal game controls available.

Only trusted creators should receive publishing privileges. Server-side blueprint validation restricts rules to known operations. The artwork handler accepts small, static 8-bit RGB or RGBA PNGs up to 192 pixels per side, decodes and re-encodes them and enforces the configured storage budget. `ART_QUOTA_BYTES` applies to the encoded data retained in each scope. World versions override shared artwork. Sharing a version requires both a building grant in the source world and account permission to publish server artwork. Account storage limits apply across both scopes.

## Release checks

Deploy a locked build, apply migrations, restart application and worker processes, and confirm the expected HTTPS and WSS origins. Verify that a second account cannot authorize the first account's channel. Run the [verification checks](verification.md) before raising capacity or opening access to more players.
