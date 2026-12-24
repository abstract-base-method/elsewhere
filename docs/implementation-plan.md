# Elsewhere implementation plan

**First playable goal** — An invited creator builds a small world without code. Two invited players enter it, split up, change something permanent and discover different accounts of what happened. The whole session works with AI off.

[All 40 design decisions](game-design.md) define the product. The build order, sample encounter, storage layout and test targets below are proposals. The milestones are internal checkpoints. The initial release includes the full builder and all five editable presets.

## The first playable session

Use a quarantine checkpoint to test the plague setting. When one player opens a gate, the gate opens for everyone. Who learns about it depends on what each character saw, heard or was told.

1. A server admin invites a creator and two players. The creator makes a private game, assigns a character to one player and lets the other choose from a restricted roster.
2. Using the builder, the creator places a gatehouse and a refuge on a world map. On the local square grid they paint walls, place a guard, mark the refuge safe and give the gate a lock. They publish a version and start the game.
3. The players join a party, walk together and split up. One approaches the gate. The other stays behind an opaque wall. Only the nearby player sees the guard.
4. The first player tries the lock. A server roll resolves the attempt. On success the gate opens for the entire world. On failure the guard starts a local encounter. The second player remains free to explore and may join when eligible.
5. On failure, the distant player hears an alarm if in range. The logbook records the sound without identifying the guard or revealing the roll. On success, a creator-defined town notice can later tell both players that the gate has opened.
6. The second player reconnects and visits the gate. Its state persists, unseen details stay private, and retrying the first command never rolls again. The creator grants a DM permission to restore a snapshot. The restore itself and earlier interventions remain auditable.

Run each branch with controlled test rolls. Repeat the scenario from a blank world and from a cloned preset. A hard-coded gate, guard or quest would fail the builder requirement.

## Where work starts

The checkout at `66603cb` contains the Laravel for Rust 0.5.0 starter. [Application setup](../src/app.rs) registers the session guard, routing and migrations. A [user model](../src/models/user.rs) and PostgreSQL tables for users, sessions, cache and jobs exist. The [web routes](../src/routes/web.rs) and [React pages](../resources/js/pages/) still serve the starter. The only [channel](../src/routes/channels.rs) allows every request to an example name. Remove that callback before enabling broadcasts.

Keep the existing Rust application, PostgreSQL, Redis, Inertia, React, TypeScript, Tailwind and Vite Plus. Use the repository's Laravel skills and the docs bundled with the locked release. Add features behind working routes in small changes. Keep the existing package name and database identifiers independent of the Elsewhere display name.

### First implementation queue

| Order | Change and primary files | Acceptance check |
| --- | --- | --- |
| 1 | Bootstrap the first admin through a local console command. Add single-use server invitations, redemption, login, logout, session revocation and append-only audit entries. Start in `src/console/`, `database/migrations/`, `src/models/`, `src/routes/web.rs` and `resources/js/pages/`. Remove the sample channel. | No open registration. Expired, revoked and reused invitations fail. Two simultaneous redemptions create one account. No credentials appear in the audit log. |
| 2 | Add games, memberships and scoped role policies. Build create, invite, join and suspend flows. Keep game invitations separate from account invitations. | A private game stays undiscoverable to outsiders. A public link still requires login. A game owner cannot grant server privileges. |
| 3 | Configure stock Reverb and Echo in [Cargo.toml](../Cargo.toml), [package.json](../package.json), [.env.example](../.env.example), [app.tsx](../resources/js/app.tsx) and [channels.rs](../src/routes/channels.rs). Start Reverb alongside the app, worker and Vite. | In two authenticated browser sessions, a private update reaches only the intended player. Test a guest, another game, suspension during an open connection and reconnect. |
| 4 | Introduce versioned world drafts, asset references, map editing and one visual rule. Implement validation, preview, publish, clone and start from blank. | The creator can change the gate's difficulty and republish without a code change. A running game keeps its pinned version until explicitly upgraded. |
| 5 | Implement the server action path, dice, world state, filtered snapshots, individual logbooks and map rendering. Add party membership, movement, collision and line of sight. | Both clients agree on the gate. Only the witness receives the private event. A fabricated move, hidden target or duplicate roll cannot change the outcome. |
| 6 | Add scoped initiative, one guard behavior, safe logout, reconnect, a broadcastable notice and an audited restore. | Run the complete session above. Confirm the unrelated player can keep moving during combat and stale actions fail after restore. |

## Real-time and game integrity

Use **Laravel Reverb as designed**. The Rust framework handles session authentication, channel authorization, events, transactions and queues. Reverb delivers server broadcasts to Laravel Echo. Keep one gameplay authority in Rust.

- **Transport.** Enable the framework's `reverb` feature for local hosting. Set `BROADCAST_CONNECTION=reverb`, configure matching app credentials, restrict allowed origins and use HTTPS/WSS for deployment. Only public connection settings belong in Vite. Use TLS for the publishing path as well. Keep the app secret server-side. The starter's log driver would expose event payloads.
- **Encryption boundary.** WSS encrypts traffic in transit. Reverb is trusted with the event payload. Laravel for Rust 0.5.0 [rejects the separate private-encrypted channel type](https://github.com/laravel/rust-framework/blob/f4b1062234b5b20f3d4de43939b1aad4339fc5a7/crates/http/src/broadcast/channels.rs#L294-L301). Use native private subscriptions without a fork, custom encryption layer or parallel socket service.
- **Inbound actions.** Controls, commands, AI interpretations and DM tools submit requests to authenticated, CSRF-protected Laravel routes over HTTPS. Disable browser-to-browser client events with `REVERB_APP_ACCEPT_CLIENT_EVENTS_FROM=none`. Route chat through the same server for audience, language and moderation checks.
- **Authorization.** Echo subscribes through Laravel's `/broadcasting/auth`. Require an authenticated user, current membership, correct game, explicit character or spectator access and the current grant version. Never trust a name supplied by the browser. Public game visibility grants no broadcast access.
- **Audience.** Start with a private stream per authorized player view. Use shared private channels for party, encounter or game events only when the exact same fields can be disclosed to every subscriber. Never broadcast a complete map and hide entities in CSS. Filter before serialization, including IDs, path previews, dice details, asset lists and log entries. Avoid presence data that reveals concealed characters.
- **Revocation.** Subscription authorization happens at join. On ban, logout, control transfer or party exit, retire affected stream names, stop publishing to them, recheck grants at delivery and require fresh authorization. A connected former member must receive no subsequent private data. A rollback starts a new world revision.
- **Recovery.** Give each view an ordered cursor. Subscribe, buffer incoming updates, load the permitted snapshot and apply only newer messages. Deduplicate retries. A gap, stale cursor or changed permission triggers a fresh filtered view. Hidden world events never appear as gaps in a player's sequence.

### One action from input to outcome

| Step | Example for the gate |
| --- | --- |
| Request | Send a unique command ID, game, controlled character, target, action and last observed version of the target. The client can ask to pick the lock. |
| Check | Resolve the actor from the session. Verify control, active turn, target visibility, range, tools, cooldowns, movement cost and current state. Rate-limit by actor and action. Reject impossible or stale input without revealing a hidden target. |
| Resolve | Serialize conflicting changes to the gate. Roll on the server, apply the pinned rule and record the outcome once. A retry returns the existing permitted result. |
| Commit | Write the state change, command receipt and pending event together in PostgreSQL. Only committed events can be delivered. Retrying delivery never replays the action. |
| Deliver | Produce a witness's result, a listener's alarm or no message. Queue Laravel broadcasts after commit. Use compact deltas for movement. Reconcile predictions against authoritative positions. |

Test both HTTP responses and Echo messages. An unauthorized player should learn as little from a rejected action as from the map itself. Use the same response for a nonexistent target and a target the player cannot perceive.

## How the builder drives the game

Keep editable definitions separate from live state. Every published version pins its rules, art, maps and generator version. A creator can preview changes in an isolated copy. Applying a revision to a running game requires a compatibility check, a snapshot, a chosen cutover point and an audit entry.

| Data | Proposed home and invariants |
| --- | --- |
| Accounts and access | PostgreSQL users, invitation digests, roles, grants, memberships, quotas and suspensions. Server permissions bound game permissions. |
| Content | PostgreSQL projects, revisions, map chunks, rules, quests and versioned asset manifests. Validate references and typed configuration before publishing. Store asset bytes separately with private access controls. |
| Live game | PostgreSQL world revisions, regions, characters, parties, entities, encounters, clocks, timers, inventories and command receipts. Scope every lookup by game. Lock only relevant state for an action and coordinate transfers across regions. |
| Knowledge | Separate observations, memories, rumors, faction standings and journal entries by recipient. A rumor can be false. A global fact can be unknown. |
| Delivery and work | Redis carries sessions, queues, rate limits and short-lived caches. Keep durable schedules, pending deliveries and completed action IDs recoverable from PostgreSQL. Jobs check the game revision before applying effects. |
| Administration | Write redacted audit records in the same transaction as administrative changes. Database privileges deny update, delete and truncate to runtime roles. Replicate to independently controlled immutable storage for protection against privileged database changes. World restores exclude account state, audit history, secrets and usage records. |

**Rule example.** In the visual editor, select “on bite,” add “target lacks immunity,” set a 20% server roll and apply infection. Add an hourly damage effect, a mutation deadline and an antidote that cancels both. The form and visual editor save the same typed operations. Validate target types, referenced assets, dice limits, cycles, timer fan-out and execution budgets. Test simultaneous cure and mutation with deterministic ordering. Reject executable scripts in projects, packs and imports.

**World and encounter clocks.** Persist elapsed world time and the last simulation time per region. Active regions resolve movement and sight at high frequency. Nearby regions update routines less often. Distant regions process scheduled changes such as infection spread. On promotion, reconcile missed events once before sending a snapshot. Session worlds freeze when empty, persistent worlds catch up, and hybrid worlds hold marked events for returning players. A party skipping rest cannot advance another party's clock.

**Combat.** Give each encounter its own participants, initiative order, active turn, deadline and occupied tiles. Admit late arrivals through the engine and check that an actor cannot take turns in two fights. Use a server clock for disconnect grace periods. Resolve safe logout, interrupted activities and combat fallbacks in a defined order even if the game becomes empty.

**Map and rendering.** Begin with a small top-down scene using batched sprites, elevation sorting, occlusion, light masks and scalable particles. Test the renderer on touch hardware before selecting a library. Keep Inertia for pages, React for controls and a persistent canvas for map animation. The engine owns the tile grid, terrain costs, height and sight calculations. The client interpolates permitted movement. Cache static app resources for the PWA and exclude private game data from shared caches.

**Assets.** Give every upload a stable ID, version, scope, tags, provenance and storage charge. Validate format, size and decoded dimensions, process files in isolation and generate safe previews. Check rights on reads, pack sharing, exports and imports. Import into a draft with reference checks. Retain versions used by existing worlds. AI-generated assets enter the same review and quota path.

## From first session to initial release

Work outward from the checkpoint. Each row ends with a demonstration using the same game engine and creator tools. Decision numbers link the work to the [design record](game-design.md).

| Stage | Decisions | Exit demonstration |
| --- | --- | --- |
| A · Access and governance | 22–25 | Test all four admission modes, approvals, questionnaires, passwords, quotas, role overrides, game delegation and moderation. A server admin can intervene in any game. A game moderator cannot cross game boundaries. Inspect the immutable audit trail after a restore and export. |
| B · Builder and content | 08–12, 34, 40 | Create from blank, mix compatible modules, clone, import and export. Generate maps upfront, lazily and by layer. Regenerate a region while preserving locked cells. Validate every dice family, custom packs and private asset access. |
| C · Exploration and character play | 03–05, 15–17, 26, 33, 35–39 | Explore world and local maps on desktop, tablet and mobile. Test group movement, split parties, control handoffs, perception, knowledge sharing, communication ranges and custom progression. Install the PWA and reconnect after changing characters. |
| D · Encounters and consequences | 07, 14, 18–21 | Run two fights at once. Join late, disconnect, rescue a downed ally and resolve a configured death. Verify PvP restrictions and that a rival party's quest adapts to the shared outcome. |
| E · Living worlds | 02, 13, 27–32 | Advance a controlled clock with zero, one and many players. Compare all persistence modes, interrupted activities and transitions between simulation tiers. Trace an NPC witness spreading a rumor, a faction changing standing and a campaign branching. Load-test crowded and dispersed play. |
| F · Optional assistance and direction | 01, 06, 11, 25, 31, 33, 40 | Repeat a session with no AI, metered AI, separate OpenResponses connections and an authorized human DM. Verify routing, outage recovery, redaction, usage attribution and content validation. |
| G · Preset and release review | 01–40 | Play each official preset, clone and customize it, then run the same checks in a blank project. Repeat the privacy, restore, device and concurrency tests against the release build. |

### Five starter adventures

These are proposed examples for testing the presets. Each should ship with editable maps, art, characters, rules, NPCs, a branching objective and continued sandbox play. Start authoring presets as their mechanics become available. No preset gets a private code path.

| Preset | Sample objective | Mechanics it demonstrates |
| --- | --- | --- |
| Fantasy | Relight a watchtower before the caravan arrives | Spell costs, d20 checks, light and sight |
| Sci-fi | Recover survivors from a station losing pressure | Sensors, equipment, doors and timed hazards |
| Cyberpunk | Extract a witness from a corporate district | Access permissions, stealth and faction reputation |
| Horror | Investigate conflicting reports from an isolated inn | Individual perception, fear, unreliable memories and rumors |
| Post-apocalypse (plague) | Decide whether to open a quarantine gate | Infection, resource scarcity, timed cures and shared consequences |

### AI boundaries

Resolve the connection per request. Use the game owner's settings for shared output and the player's settings for personal output. An unavailable connection falls back to authored text and standard controls. Never silently send private material to another account's provider. Human DMs use authorized, audited actions.

Enable Laravel's AI feature when implementing assistance. Test the OpenResponses request, streaming, error and usage formats against a fixture server. In the pinned SDK, the generic `OpenAiCompatible` provider sends Chat Completions. Check the Responses provider with a runtime base URL first, then use Laravel's custom provider extension if necessary. Keep credentials encrypted server-side, restrict outbound destinations, redact logs and enforce quotas. Meter by game, user, purpose, model and request ID without adding billing.

Limit each prompt to information its audience may know. Treat model output as a proposed action, narration or draft. Apply the same engine checks and publication review as for human input. Provider calls run outside locks and never block movement or combat.

## Verification and scale

- **Every change.** Use `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --locked`, `npm test`, `npm run types:check`, `npm run check` and `npm run build` as applicable. Add real frontend tests. The starter permits an empty test suite.
- **Privacy.** Inspect actual Echo messages in separate sessions. Exercise hidden actors, stale channels, revoked access, personal messages and overlapping parties. Assert both expected fields and the absence of forbidden fields. Include direct HTTP requests, asset URLs, snapshots and reconnects.
- **Integrity.** Use controlled clocks and rolls, duplicate requests, concurrent inputs, delayed deliveries and worker restarts. An action spends resources once. A rollback invalidates old jobs. A safe logout removes the character immediately and an unsafe disconnect cannot bypass the chosen policy.
- **Performance.** Begin with two real clients, then increase to 25, 100, 250 and 500 concurrent players in one game. Test distributed travel, one crowded area, simultaneous encounters, a global notice and a reconnect burst. Repeat with a second active game to measure interference. Record hardware, movement rate, fan-out, queue delay, database contention, per-client bandwidth, frame time and p95/p99 command-to-visible-update latency.
- **Proposed initial benchmark.** Run 500 clients for 30 minutes with one movement request per active player per second on a documented same-region test deployment. Aim for p95 below 250 ms, zero unauthorized disclosures and zero double-applied commands. Compare crowded and distributed runs separately. Tune spatial filtering, batching and workers from measured bottlenecks. Capacity remains configurable with no 500-player constant in game logic.

Start with queue item 1. The first review should show an admin issuing an invitation, a user redeeming it once, a rejected second redemption, a revoked session losing access and the resulting audit records.
