# How the game works

Elsewhere uses the Laravel for Rust application in [src/app.rs](../src/app.rs). Web routes use Laravel sessions and CSRF protection. Inertia renders the landing page, atlas and guide. The board is a React grid of 16 by 12 cells. The browser can preview a path across known terrain. The server checks each step.

## A move from input to screen

1. [Play](../resources/js/game/Play.tsx) sends an action, the selected character ID, the last known world epoch and a unique nonce to `POST /games/{id}/command`. The request carries the current session and CSRF token. No client supplies a roll result or a replacement world.
2. [The command handler](../src/http/handlers/play.rs) locks the game in PostgreSQL. It then reads current membership and session generation, checks the epoch and claims a unique receipt for each non-heartbeat command. A duplicate returns the current view without replaying the action.
3. The [Rust engine](../src/game/mod.rs) advances the clock, processes due effects and checks the action against health, cooldowns, terrain, distance, party state and encounter rules. A rejected transaction rolls back its changes and receipt.
4. The transaction persists the world and returns a filtered view. Each player gets their own sheet and journal, visible objects, remembered terrain, region names and visible travelers. The response excludes the blueprint, other journals and the hidden tile grid.
5. After commit, [audience selection](../src/game/audience.rs) identifies affected online players. Laravel queues a private `world.changed` event with no game content. Echo refreshes the recipient's authorized view. Periodic heartbeats and reconnects reconcile missed notifications. Administrative changes can invalidate all active seats.

## Maps and time

A blueprint describes one to eight regions, each with a fixed camp. A creator can preserve the map as drawn, generate unlocked cells from a seed on first entry or add detail to plain floors. [Discovery](../src/game/discovery.rs) materializes a region once. A subsequent visit uses the stored map. Terrain generation respects painted locks. Creators remain responsible for keeping objectives reachable.

World time advances on commands and heartbeats. An unoccupied session world freezes. A continuous world accounts for elapsed time on the next tick. A hybrid world's clock advances while empty and holds some effects until activity resumes. This is demand-driven simulation. No background worker continuously walks every empty world.

A character sees nearby terrain through a line-of-sight check. Gates, walls, groves and ridges above both endpoints interrupt sight. Authored night and fog penalties reduce range. Stealth also filters nearby travelers and movement notifications. A world may share sight within a party. A character can retain a remembered map after another party has changed it.

[Encounters](../src/game/actions.rs) have local turn queues and deadlines. Other parties can keep moving. Rest, recovery, training, faction standing, NPC visits and chapter outcomes belong to the persistent world. [Rules](../src/game/timeline.rs) use closed Rust enums. A scheduled effect is limited to one outstanding timer per rule and character.

Each tick processes due letters, work, travel, calendar events, delayed rules, rest and hourly infection damage in world-time order. Only the most recent missed occurrence of each recurring calendar entry is eligible. At equal deadlines, work and travel finish before local calendar delivery. Cures run before conditional damage. A rule triggered by a finished rest can add a new timer to the same tick. Hybrid worlds retain the original order of held deadlines when players return.

## Residents, news and camp work

The game clock drives residents, work queues, delayed letters and faction reports. Updates use a five-minute interval in active areas, a thirty-minute interval in adjacent regions and six-hour intervals elsewhere. A bounded path search catches up each resident toward the current goal. The simulation stores a maximum of 32 residents and 64 recent reports. Player views project visible contacts and their own relationship history. Sight changes invalidate only affected views.

Party acceleration requires a unanimous vote among active members in one camp. It settles only those members' work and leaves the global clock intact. Joining or leaving a party clears prior votes. Activity costs, interrupts, voting, rewards, access to quest branches and message delivery are enforced on the server.

## Accounts, characters and information

A seat belongs to the authenticated account. A character can be the primary traveler, a roster member or a companion. The [roster](../src/game/roster.rs) resolves ownership, current control and explicit loans. A command naming the previous character after a switch or revocation receives HTTP 409. A shared controller can see that character's journal. Speaking, changing PvP consent and delegating defense remain with the character's owner.

Directors choose an owned character for aid or relocation. The server verifies the seat and character owner under the game lock. Moving someone interrupts activities and discovers the destination before checking its terrain. A rejected move commits no changes. A block removes the account's travelers from parties and combat, ends character loans and excludes them from chat.

## Authored rules and optional AI

The [blueprint validator](../src/game/map.rs) checks imported settings, including references among abilities, quests, passages, residents and regions. [Combat](../src/game/adventure.rs) and [dice](../src/game/dice.rs) use the validated world rules. A practice roll cannot substitute for a check. A movement or targeting suggestion uses the same [command parser](../resources/js/game/commands.ts) as the journal and needs player confirmation.

The [story handler](../src/http/handlers/story.rs) selects a connection and reserves usage before contacting the provider. Terrain and sprite proposals have a restricted palette and size. A creator reviews them before applying or publishing. A resident suggestion becomes an ordinary, audited direction only after the director submits it.

## Recovery

A world snapshot contains the game state and blueprint. Restoring it reloads world state, rebases encounter deadlines and increments the epoch. Open clients must reconcile before acting. A delayed shared narration response from the old epoch cannot publish into the new one.

Membership, reports, mutes, account status, AI credentials, usage, command receipts, artwork versions and audit entries live outside the restored world. A snapshot is useful for reversing gameplay decisions. Database backups protect the entire installation.

## Current limits

Each world serializes writes through one PostgreSQL row. Concurrent steps can share one write. Journals retain sixty entries per actor. Receipts, snapshots and audit history accumulate in PostgreSQL. Monitor database size, queue throughput and lock contention. No fixed 500-player cap exists. See [measured capacity](capacity.md) and the [reproduction steps](verification.md) before choosing a player limit.

## Delivering crowded updates

Movement and heartbeat requests wait 16 ms for concurrent requests to the same game. If eight or more requests are waiting, the writer allows another 32 ms to include more of the group. One writer takes the database lock, checks each account generation, seat, receipt and epoch and applies accepted commands in order. Invalid moves restore the individual actor. The batch stores accepted receipts and the updated world atomically. A request queue bound protects the server from overload. It limits pending work per process, independently of player capacity.

A Laravel broadcast event carries an empty payload to many private channels. Echo coalesces bursts of read requests. Each request independently verifies suspension, account generation and the seat. Readers can share the world row only when both the PostgreSQL transaction ID and tuple location match. The application reuses up to eight such snapshots for up to half a second. It computes private sheets and journals separately. The typed projection of a nearby traveler includes only identity, primary status, tile, name, party, health and whether this player can cover a turn.

The Redis worker uses a two-second blocking read with `queue:work --sleep=0` so an idle worker wakes for a new broadcast immediately. This configuration assumes standalone Redis. It requires a different worker configuration for Redis Cluster. During contention, a superseded read retries authorization against the latest revision up to twice. If all attempts lose a race to a writer, one SQL statement reads the current world and account permissions together. Losing authorization clears the old view. A stale command still returns a conflict when the epoch or controlled character changes.
