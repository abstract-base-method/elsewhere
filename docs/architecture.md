# How the game works

Elsewhere uses the Laravel for Rust application in [src/app.rs](../src/app.rs). Web routes use Laravel sessions and CSRF protection. Inertia renders the landing page, atlas and guide. The board is a React grid of 16 by 12 cells. The browser can preview a path across known terrain. The server checks each step.

## A move from input to screen

1. [Play](../resources/js/game/Play.tsx) sends an action, the last known world epoch and a unique nonce to `POST /games/{id}/command`. The request carries the current session and CSRF token. No client supplies a roll result or a replacement world.
2. [The command handler](../src/http/handlers/play.rs) locks the game in PostgreSQL. It then reads current membership and session generation, checks the epoch and claims a unique receipt for each non-heartbeat command. A duplicate returns the current view without replaying the action.
3. The [Rust engine](../src/game/mod.rs) advances the clock, processes due effects and checks the action against health, cooldowns, terrain, distance, party state and encounter rules. A rejected transaction rolls back its changes and receipt.
4. The transaction persists the world and returns a filtered view. Each player gets their own sheet and journal, visible objects, remembered terrain, region names and visible travelers. The response excludes the blueprint, other journals and the hidden tile grid.
5. After commit, [audience selection](../src/game/audience.rs) identifies affected online players. Laravel queues a private `world.changed` event with no game content. Echo refreshes the recipient's authorized view. Periodic heartbeats and reconnects reconcile missed notifications. Administrative changes can invalidate all active seats.

## Maps and time

A blueprint describes one to eight regions, each with a fixed camp. A creator can preserve the map as drawn, generate unlocked cells from a seed on first entry or add detail to plain floors. [Discovery](../src/game/discovery.rs) materializes a region once. A subsequent visit uses the stored map. Terrain generation respects painted locks. Creators remain responsible for keeping objectives reachable.

World time advances on commands and heartbeats. An unoccupied session world freezes. A continuous world accounts for elapsed time on the next tick. A hybrid world's clock advances while empty and holds some effects until activity resumes. This is demand-driven simulation. No background worker continuously walks every empty world.

A character sees nearby terrain through a line-of-sight check. Gates, walls and groves interrupt sight. Night and fog reduce range. A world may share sight within a party. A character can retain a remembered map after another party has changed it.

[Encounters](../src/game/actions.rs) have local turn queues and deadlines. Other parties can keep moving. Rest, recovery, training, faction standing, NPC visits and chapter outcomes belong to the persistent world. [Rules](../src/game/timeline.rs) use closed Rust enums. A scheduled effect is limited to one outstanding timer per rule and character. At equal deadlines, cures run before conditional damage.

## Recovery

A world snapshot contains the game state and blueprint. Restoring it reloads world state, rebases encounter deadlines and increments the epoch. Open clients must reconcile before acting. A delayed shared narration response from the old epoch cannot publish into the new one.

Membership, reports, mutes, account status, AI credentials, usage, command receipts, artwork versions and audit entries live outside the restored world. A snapshot is useful for reversing gameplay decisions. Database backups protect the entire installation.

## Current limits

- One character belongs to each account in a world. The builder controls class choices and customization. Shared rosters, companions and control handoffs are unavailable.
- Contacts remember visits and react to faction standing. The engine does not simulate autonomous NPC societies, long-range rumor propagation or separate simulation rates for distant regions.
- Roles and DM capabilities are fixed. Fine-grained permission overrides, custom progression trees, comprehensive PvP policies and automated campaign generation are outside the implemented controls.
- The engine supports the listed tile types, checks and effects. Custom code cannot run. Elevation is visual only. Narration and intent suggestions use AI. Terrain and art creation use the builder and uploaded assets.
- Each command currently serializes writes to one world row. Journals retain sixty entries per actor. Receipts, snapshots and audit history accumulate in PostgreSQL. Monitor database size, queue throughput and lock contention. No fixed 500-player cap exists. The [capacity check](verification.md) explains the difference between engine coverage and demonstrated network capacity.

## Delivering crowded updates

Movement and heartbeat requests wait briefly for concurrent requests to the same game. One writer takes the database lock, checks each account generation, seat, receipt and epoch and applies accepted commands in order. Invalid moves restore the individual actor. The batch stores accepted receipts and the updated world atomically. A request queue bound protects the server from overload. It limits pending work per process, independently of player capacity.

A Laravel broadcast event carries an empty payload to many private channels. Echo coalesces bursts of read requests. Concurrent reads independently authorize each player, then share deserialization of the exact same PostgreSQL row version while a reader remains active. Each response computes its own visible state.
