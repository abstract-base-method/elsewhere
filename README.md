# Elsewhere

A real-time tabletop exploration game for invited players. Scout a ruin alone, join a party at camp and make a decision that changes the same world for everyone. A character's journal records only what reaches that character.

![A traveler selecting a cache in Sunfall Pass](docs/images/approach.webp)

See the [illustrated walkthrough and interface research](docs/interface.md).

## Run a game

Follow [local setup](docs/setup.md) to start PostgreSQL, Redis, Laravel for Rust, the queue worker, Reverb and Vite. A trusted operator issues the first invitation with `cargo run --locked -- admin:invite you@example.org`. Redeem it on the landing page, then open the Atlas and choose **Create world**.

Pick fantasy, sci-fi, cyberpunk, horror or post-apocalypse. Each setting has three editable regions. You can also start with a blank map. AI is optional. Public games are visible to signed-in members of this server.

## Read the guide

Open **Guide** after signing in. The server selects chapters for your account and world responsibilities. The [documentation index](docs/README.md) also links to the Markdown sources, deployment notes, security model and verification commands.

## Stack

Laravel for Rust serves Inertia pages and authorizes private Echo subscriptions. PostgreSQL stores game state. Redis backs sessions, throttling and the queue. The React and TypeScript client sends actions to the Rust engine and draws the visible part of each map.

The original Cargo package and development database are named `nygmatica`. The application is Elsewhere. See the [architecture and current limits](docs/architecture.md) before planning a deployment.
