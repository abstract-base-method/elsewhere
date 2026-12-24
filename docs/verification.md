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

[CI](../.github/workflows/ci.yml) runs Rust checks against PostgreSQL 18 and the frontend checks on Node 24. Dependabot checks the three dependency ecosystems weekly. Run `cargo audit` with the RustSec cargo-audit tool installed to inspect the Rust lockfile locally. Keep the advisory database current.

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

The automated crowded-region test places 500 characters in one in-memory world and checks the change audience for a movement. It does not exercise 500 concurrent sessions, database writes, Redis, network fan-out or browser frame times.

For a capacity measurement, use isolated infrastructure and increase concurrent clients in stages. Include both crowded and distributed regions, simultaneous encounters, a world broadcast and a reconnect burst. Record command-to-visible-update p50, p95 and p99 latency alongside PostgreSQL lock waits, queue delay, bandwidth and frame time. Compare results under the same movement rate and hardware. Set world capacities from those measurements.
