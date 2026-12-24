#!/usr/bin/env bash
# Only run in an ephemeral CI checkout on the throwaway service containers.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && ! -e .env ]]
[[ "$DATABASE_URL" == postgres://postgres:*@127.0.0.1:5432/laravel ]]
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c 'CREATE DATABASE elsewhere_load_ci'
export DATABASE_URL="${DATABASE_URL%/*}/elsewhere_load_ci"
export SERVER_PORT=18100 APP_URL=http://127.0.0.1:18100 APP_DEBUG=false BCRYPT_ROUNDS=4
export REVERB_PORT=18101 REVERB_SERVER_PORT=18101 REVERB_HOST=127.0.0.1
export LOG_LEVEL=error
bin=target/debug/nygmatica
"$bin" key:generate >/dev/null
npm run setup:reverb
REVERB_APP_KEY=$(node --env-file=.env -p "process.env.REVERB_APP_KEY")
export REVERB_APP_KEY
npm run build
"$bin" migrate
"$bin" reverb:start & reverb=$!
"$bin" queue:work --sleep=0 & worker=$!
"$bin" & server=$!
trap 'kill "$server" "$worker" "$reverb" 2>/dev/null || true' EXIT
curl -fsS --retry 12 --retry-delay 1 --retry-connrefused "$APP_URL/up" >/dev/null
python dev/load/players.py --players 8 --regions 2 --rounds 2 --refresh --reconnect --check-presets
python dev/load/encounters.py --encounters 2 --rounds 2
