# Elsewhere handbook

For a new installation, start with [setup](setup.md). For your first session, open [Your first expedition](guide/arrival.md) or [host a two-player adventure](running-worlds.md).

## Field guide

The in-game site lives at `/guide`. Search runs over the chapters Laravel sends with your authenticated page. A game DM sees directing guidance, a creator sees building guidance, and server moderators and administrators receive the relevant operations chapters.

| Readers | Chapters |
| --- | --- |
| Players | [First expedition](guide/arrival.md) · [Reading the map](guide/exploration.md) · [Parties and messages](guide/party.md) · [Danger and recovery](guide/encounters.md) · [Optional narration](guide/narration.md) |
| Creators | [Building a world](guide/building.md) |
| Directors | [Directing a session](guide/direction.md) |
| Moderators | [Reviewing reports](guide/moderation.md) |
| Administrators | [Server stewardship](guide/administration.md) |

## Playing and testing the interface

[Interface design and research](interface.md) explains the map controls, responsive layout, reference material and browser checks.

## Operating the server

- [Setup and first invitation](setup.md) includes a two-player walkthrough.
- [Architecture and current limits](architecture.md) explains game time, snapshots, commands and private updates.
- [Security and operations](security.md) covers network boundaries, AI, backups, abuse reports and sensitive data.
- [Verification](verification.md) describes CI and reproducible multiplayer trials.
- [Capacity measurements](capacity.md) cover 500 simultaneous players, reconnects and concurrent battles.

## Editing a chapter

Place the Markdown under `docs/guide/` and register the chapter under its intended permission check in [the guide handler](../src/http/handlers/guide.rs). Use one level-one title, level-two headings, paragraphs, inline backticks and single-line list items. Separate blocks with a blank line. The reader renders text through React. Rebuild the Rust application to update embedded chapters.

Anyone who has repository access can read these sources. The application protects its own routes and sends permitted material only. Never put credentials, account records or world secrets in documentation.
