# Run Elsewhere locally

Use Rust stable 1.99 or newer with Cargo, rustfmt and Clippy. Use Node 24.11 or newer in the 24.x series and npm. The service versions in the development pod are PostgreSQL 18 and Redis 8.

## Prepare services

From the repository root, install the locked frontend packages and create a local Laravel environment once.

```sh
npm ci
cargo run --locked -- key:generate
npm run setup:reverb
```

If a configured `.env` already exists, keep its app key. The Reverb command fills empty local credentials, switches broadcasting from discard to Reverb and leaves an already configured installation alone. It refuses a partial template or a non-local environment. Keep `.env` private and out of source control.

With Podman and Make available, run `make dev` to start the development services. It replaces the local pod and reuses its named volumes. Alternatively, start PostgreSQL and Redis yourself. Create a dedicated database and role, then set `DATABASE_URL` and `REDIS_URL` in `.env`. The template points to local ports 15432 and 16379.

## Start the application

```sh
cargo run --locked -- migrate
npm run dev:live
```

Open [the local application](http://localhost:8000). The development command runs the application, worker, Vite and Reverb. Run only one copy of this group. For a local build without hot reload, run `npm run build` and start each of the following commands in its own terminal.

```sh
cargo run --locked
cargo run --locked -- queue:work --sleep=0
cargo run --locked -- reverb:start
```

The application has a health route at `/up`. Reverb binds to loopback on port 8080. To change ports, update `SERVER_PORT` and `APP_URL` for HTTP, and both `REVERB_SERVER_PORT` and `REVERB_PORT` for Reverb. Restart long-running processes and rebuild assets after changing the public Vite configuration.

## Invite the first administrator

In another private terminal run the following command with your own email address.

```sh
cargo run --locked -- admin:invite you@example.org
```

Copy the single-use code into **Redeem invite** with the same email address. Complete the form within 48 hours. The console is a privileged access path. Keep its output out of shared terminal recordings and CI logs.

## Play with a second person

1. From **Admin**, issue a player invitation and pass the code to its recipient privately. They redeem it in their own browser profile.
2. Open **Atlas**, select **Create world**, choose a preset and publish a private game. Open **Manage** and invite the second account by its registered email.
3. Have the player accept the world invitation. Both players enter, meet at camp and send a local message. Check that the other journal changes without reloading.
4. Form a party, walk to the guide and collect the cache to the east. Try the gate. At the beacon, choose a course of action. Continue to another region from a camp or exit.

## Troubleshooting

- An empty atlas can mean the server has no public games or the account has no visible invitations.
- If play works but updates arrive late, check the worker, Reverb, allowed origins, socket port and browser connection state. Heartbeats also return current state. A working HTTP page alone does not establish a live subscription.
- If a session expires, sign in again. After an administrator restores a snapshot, refresh before submitting more moves.
- When developing against a separate database, set its connection explicitly. Use an isolated test database for the integration suite.
