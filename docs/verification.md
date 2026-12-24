# Verification

## Local checks

Use a **disposable PostgreSQL test database**. Laravel's test harness refreshes the database. Set `DATABASE_URL` in the test process or configure `.env.testing` before running integration tests. Testing overrides use memory sessions and cache, a synchronous queue and discarded broadcasts.

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked --no-fail-fast
npm ci
node --test dev/verify-reverb.mjs
npm audit --audit-level=high
npm test
npm run types:check
npm run check
npm run build
```

[CI](../.github/workflows/ci.yml) runs Rust checks against PostgreSQL 18 and the frontend checks on Node 24. CI also checks guide registration and links, and starts an isolated Redis, Laravel and Reverb instance for eight concurrent authenticated clients. It verifies reconnects, audience isolation, receipts and world notices. A second game tests two parallel encounters and a scout moving independently. Dependabot checks the three dependency ecosystems weekly. Run `cargo audit` with the RustSec cargo-audit tool installed to inspect the Rust lockfile locally. Keep the advisory database current.

## Check world files

In the builder, export each of the five settings and a blank world. Import each file in a fresh editor. Check that preset regions retain their decisions and that a blank map can be published with empty narrative fields. Enter that private game and verify the initial camp. An unsupported tile name should produce a validation error and leave the open draft unchanged.

## Multiplayer smoke test

Use distinct browser profiles and a local server with its Redis queue worker and Reverb running. Use only disposable credentials. Never attach session cookies, invite codes or unredacted request exports to a PR.

1. Request `/guide` as a guest and confirm the redirect. As a player, verify that server administration text is absent even in the response body. As an administrator, use the search box and open a deep link on a narrow viewport.
2. Publish a public world. Join from the second profile, enter both characters and send a local message. Check for an Echo update and an authorized state refresh. Verify that no journal, tile or character information appears in the WebSocket event.
3. In the local test instance, verify that the current account can authorize its own private channel and receives HTTP 403 for a peer's channel or an obsolete generation.
4. Move one traveler to another region. Verify that local speech is no longer shared, a party message still reaches party members, and returning to a changed region keeps its state.
5. Take a snapshot, make a change and restore. A command carrying the old epoch must fail with HTTP 409. Confirm that administrative history and membership survive.
6. With the production assets built, review the service worker cache. It should contain only public illustrations and fonts.

## Capacity

The Rust crowded-region test checks the audience for movement in an in-memory world with 500 characters. The separate live driver below exercises real sessions, database writes, Redis, private subscriptions, queue delivery and authorized HTTP views.

For a capacity measurement, use isolated infrastructure and increase concurrent clients in stages. Include both crowded and distributed regions, simultaneous encounters, a world broadcast and a reconnect burst. Record command-to-visible-update p50, p95 and p99 latency alongside PostgreSQL lock waits, queue delay, bandwidth and frame time. Compare results under the same movement rate and hardware. Set world capacities from those measurements.

### Run a concurrent local trial

Use a disposable Linux machine with a file descriptor limit above 4096. Run the app and the driver on that machine. Use an isolated PostgreSQL database on loopback with a name beginning with `elsewhere_load_` and its own Redis instance. Do not use a database containing real accounts. The driver inserts synthetic accounts with inexpensive password hashes and populates one private game from an actual character template. These fixtures remain in the test database.

1. Follow the [setup instructions](setup.md) in a separate checkout. Set the HTTP listener to 127.0.0.1 on port 18100, APP_URL to http://127.0.0.1:18100 and both Reverb ports to 18101. Allow the loopback origin. Set DATABASE_URL and REDIS_URL for the dedicated instances. Set DB_MAX_CONNECTIONS=24 on the app for this trial, checking that all pools fit the PostgreSQL connection budget. Keep the ports private.
2. Build the assets and the server with `npm run build` and `CARGO_PROFILE_RELEASE_OPT_LEVEL=2 cargo build --locked --release`. Migrate the disposable database. Start `target/release/nygmatica`, `target/release/nygmatica queue:work --sleep=0` and `target/release/nygmatica reverb:start` in separate terminals. Set the same DATABASE_URL and REVERB_APP_KEY in the driver's environment.
3. Use a Python 3.11 or newer virtual environment. Install `python -m pip install -r dev/load/requirements.txt`. Run a small check first, then repeat for crowded and dispersed play.

```sh
python dev/load/players.py --players 12 --rounds 2 --check-presets
python dev/load/players.py --players 500 --regions 1 --rounds 12 --refresh --reconnect
python dev/load/players.py --players 500 --regions 8 --rounds 12 --refresh --reconnect
```

Each player has an independent cookie jar and loopback interface, logs in through Laravel and subscribes through the actual private authorization route. The driver releases a simultaneous wave of movement requests, waits for all authorized views and waits at least 200 ms before the next wave. This is a closed-loop burst test. A slow server reduces throughput. During the movement phase each response is the player's view and each WebSocket consumes invalidations. After the movement phase the driver sends one world notice and measures both the socket notification and the subsequent authorized HTTP read for every recipient. These measurements exclude browser rendering. Delete the disposable installation after the run.

For a heavier trial, add `--refresh --reconnect`. This mode refreshes the filtered view after movement invalidations using the browser's 75 ms coalescing interval. It measures these reads separately, then reconnects the entire group to private channels before issuing the notice. The driver includes a resident in each region and reports application response bytes before TLS or HTTP compression. It uses the movement requests themselves as proof of activity and does not send additional idle heartbeats.

With `--check-presets`, the driver loads the TypeScript constructors through Vite in middleware mode, sends each theme and a blank world to the authenticated blueprint validator, then submits the normalized results a second time. It verifies stable import, class names, resident counts and terrain. CI runs this before the live trial.

### Sustained and mixed workloads

Use `--seconds` instead of `--rounds` for a timed run. The last wave always finishes before the driver verifies the notice. Check the measured movement rate. One wave per second is the fastest allowed rate and a slow wave postpones the next one.

Run the second command in another terminal after the first has begun moving. Both terminals need the isolated database and public Reverb key. Do not use real accounts.

```sh
python dev/load/players.py --players 500 --regions 8 --seconds 1800 --refresh --reconnect
python dev/load/encounters.py --encounters 8 --rounds 12 --interval 2.5
```

Each guard has two opponents who take turns in a separate encounter. A scout crosses two tiles between the arenas. These players share a second game. The driver checks movement, encounter health, turn order, rewards, receipts and the absence of unrelated journal entries and hidden tiles. Compare with the same scenario on an otherwise idle server.
