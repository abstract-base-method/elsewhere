# Capacity measurements

**500 authenticated players shared one game and received separate views.** On this machine, simultaneous movement exceeded the proposed 250 ms p95 latency budget. These measurements do not establish a safe production capacity. World owners can set a limit within their account quota. The game has no fixed ceiling at 500.

## Environment

The test used one local Linux environment with a CPU quota equivalent to four cores on an Intel Xeon Platinum 8573C and 16 GiB of memory. The app, one worker, Laravel Reverb, PostgreSQL 18, standalone Redis 8 and the Python 3.12 load driver shared those resources. The server used an optimized Rust build at optimization level 2, debug mode off, a database connection limit of 24 and the Redis worker with `--sleep=0`.

The [movement driver](../dev/load/players.py) creates synthetic accounts in a disposable database. It provisions the initial seats and characters before timing. Each player logs in through Laravel with a separate cookie jar, opens a WebSocket and obtains their own private channel grant. Movement and subsequent reads use the application routes. Notice delivery uses the queue worker and Reverb.

The network was loopback HTTP and WebSocket. Production requires HTTPS and WSS. The load tests exclude internet latency, TLS, browser rendering and external AI calls. A separate two-browser walkthrough checked chat, per-account grants, draft retention, region travel and the field guide on desktop and a narrow viewport. Password hashing was deliberately inexpensive for fixtures. Authentication and initial subscription time are outside the movement interval.

## Movement under load

Each wave sends one simultaneous step per player. Everyone alternates between camp and an adjacent tile. A new wave waits for all responses, at least a second from the last start and at least 200 ms after the last response. A slow wave reduces the offered rate. Each region has one resident. All players in a region can see one another.

The table shows the updated server. Latency in milliseconds covers submission through receipt and validation of the mover's filtered HTTP view. Throughput includes pacing between waves. Each run is a new game. Percentiles use the nearest rank across moves.

| Players | Regions | Waves | Moves | Moves/s | p50 | p95 | p99 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 4 | 2 | 50 | 24.9 | 73.4 | 88.5 | 90.6 |
| 100 | 8 | 3 | 300 | 99.63 | 145.1 | 235.2 | 240.0 |
| 250 | 8 | 4 | 1,000 | 219.19 | 393.8 | 1107.3 | 1137.1 |
| 500 | 8 | 12 | 6,000 | 261.91 | 895.7 | 1317.2 | 1791.6 |
| 500 | 1 | 12 | 6,000 | 170.91 | 1195.6 | 1838.1 | 2306.1 |

The earlier release recorded movement p95 of 1,721.6 ms across eight regions and 2,690.9 ms in a single region at 500 players. After extending crowd batching, reusing exact database revisions and serializing typed traveler records, p95 was 23% lower across eight regions and 32% lower in one region. Results varied by workload. At 250 players, p95 rose from 648.0 ms to 1,107.3 ms. These trials measured all changes together with one pair of runs per layout.

## Refresh and reconnect

Movement broadcasts contain an empty payload. The driver checks each socket's channel and payload. A client waits 75 ms before refreshing and coalesces invalidations while reading. A player whose own command response already includes the committed change needs no extra signal for that batch. A dash means there were no extra reads to time. The byte count divides movement and refresh response bodies by the number of moves, before HTTP compression. It excludes request headers and WebSocket traffic.

| Players | Regions | Signals | Refreshes | Refresh p50 ms | p95 | p99 | Bytes per move |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 4 | 0 | 0 | — | — | — | 5,660 |
| 100 | 8 | 37 | 37 | 117.0 | 123.4 | 123.6 | 7,018 |
| 250 | 8 | 1,000 | 1,000 | 372.4 | 1175.3 | 1193.2 | 15,912 |
| 500 | 8 | 8,500 | 7,162 | 871.0 | 1448.9 | 1918.7 | 23,743 |
| 500 | 1 | 10,000 | 6,640 | 1587.2 | 2471.1 | 3234.6 | 107,229 |

After movement settles, every player disconnects and resubscribes. Reconnect time measures the whole group. The owner then sends one unique notice. Signal latency starts with the owner's HTTP request and ends at private delivery. Confirmation latency starts at that same request and includes an authorized HTTP read verifying the notice. Both include server processing and queue time.

| Players | Regions | Reconnect s | Signal p50 ms | p95 | p99 | Confirm p50 ms | p95 | p99 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 4 | 0.08 | 46.6 | 46.7 | 46.7 | 84.6 | 92.4 | 92.5 |
| 100 | 8 | 0.4 | 167.8 | 170.3 | 170.4 | 305.3 | 325.7 | 326.4 |
| 250 | 8 | 0.75 | 130.2 | 131.5 | 131.5 | 415.8 | 468.1 | 473.9 |
| 500 | 8 | 1.27 | 298.9 | 301.1 | 301.3 | 858.8 | 947.2 | 952.3 |
| 500 | 1 | 1.79 | 266.6 | 270.8 | 271.0 | 1232.2 | 1559.4 | 1577.2 |

At 500 players the updated build took longer to deliver the notice to sockets. The earlier p95 values were 180.6 ms in eight regions and 187.1 ms in one region. The time to the confirmed journal improved in eight regions and increased slightly in one.

Every successful movement trial required the expected position and region after each step, the correct private journal marker, no journal on another character, the exact receipt count including initial entry and the notice in every journal. These assertions cover the tested scenarios. They cannot establish the absence of every possible disclosure.

## Sustained movement

Before the read and batching changes, the server ran 500 clients across eight regions for 1,803.04 seconds. It completed 601 waves, 300,500 moves and 409,035 refreshes. It verified 300,501 receipts and 500 notices after reconnect. It averaged 166.66 moves/s, below the proposed rate of 500 moves/s. Movement p95 was 2,647.8 ms. The next build, test suite and additional encounters shared the host during this trial. Use the shorter runs above to compare builds.

A separate eight-encounter attempt during that run exposed repeated revision conflicts on a view read. The updated server uses one authorized database query if all shared reads lose a race to another write. The results below exercise the revised behavior.

## Two active games

The main game held 500 players moving through eight regions for 95.22 seconds. Its movement p95 was 1,424.9 ms at 246.81 moves/s. In parallel, the [encounter driver](../dev/load/encounters.py) ran a second game with sixteen combatants in eight separate encounters and an independent scout. One second separated turn waves. The same scenario ran on an idle server for comparison.

| Other players | Elapsed s | Turn p50 ms | p95 | p99 | Scout move p50 ms | p95 | p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| None | 27.44 | 67.1 | 136.9 | 205.0 | 118.4 | 218.4 | 223.9 |
| 500 | 32.21 | 146.8 | 527.9 | 614.4 | 173.4 | 428.1 | 429.8 |

Both battle runs required 192 turns, 24 scout moves, eight victories and 233 receipts. Players received the expected rewards. The scout could move throughout and received no combat log from the other arenas.

PostgreSQL sampling every 250 ms across the load database recorded 21 of 427 samples with a backend waiting on a heavyweight lock, peaking at 8 concurrent waiters in the mixed trial. Short waits between samples can be missed. The sample does not include lightweight locks, network delay or isolated worker service time.

## Reproduce the trials

Use the [verification procedure](verification.md) and the [aggregate JSON results](load-results.json). For the mixed trial, use `--seconds 95` for the movement driver and launch the encounter driver with `--encounters 8 --rounds 12 --interval 1` after the first movement wave. Measure with actual player devices, the intended deployment topology, map density and traffic mix before setting operating limits.
