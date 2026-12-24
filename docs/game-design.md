# Elsewhere game design

Elsewhere is a real-time exploration game for invited players. Start with a world map, step into a local square-grid scene, and decide what to do together or apart. A battle can hold one party in turn order while another party changes the world outside it.

This is the agreed product scope. Numbers refer to the design interview. The [implementation plan](implementation-plan.md) gives the build order, proposed engineering choices and acceptance tests.

## What the engine guarantees

- A game has one shared history. Characters can know different things about it.
- The server decides what happens and what each participant can perceive. The game works without AI or a human DM.
- Creators can start from scratch or adapt any of five playable presets. Official content uses the same no-code tools as community content. Creators cannot supply executable code.
- The server admits players by invitation only. Even a public game requires a server account.
- Use stock Laravel Reverb with Laravel Echo, TLS (WSS) and Laravel-authorized private channels. The server validates player actions and limits every update to what its audience can know.
- Administrative actions leave an immutable record, including actions that roll back a world.

## Running a world

| Decision | What players and creators can do |
| --- | --- |
| 01 · Direction | The engine handles rules, encounters and outcomes. Optional AI assists with narration and dialogue. An authorized human DM can direct events and NPCs. |
| 02 · Persistence | Choose session-based play that pauses when empty, continuous simulation, or a hybrid that advances background activity while holding critical events for players. |
| 03 · Parties | Explore alone, form a party, split up, leave and regroup. Multiple parties share the same world. |
| 04 · Map layers | Travel between regions and landmarks on a world map. Enter detailed local maps for settlements, interiors, ruins, wilderness and encounters. |
| 05 · Local space | Use square tiles for position, distance, elevation, terrain costs and tactical movement. |
| 06 · AI ownership | The owner's connection handles shared narration, world events and NPC behavior. Each player's connection handles personal interactions and discoveries. Support app-metered usage, user-supplied OpenResponses endpoint, credentials and model, or disabled AI. Billing is out of scope. |
| 07 · Combat | Engage in local turn-based combat on the existing map. Nearby characters can join in progress. Other encounters and exploration continue independently. |

## Creating and discovering stories

| Decision | What players and creators can do |
| --- | --- |
| 08 · Rulesets | Author modular rules with five editable starting points covering fantasy, sci-fi, cyberpunk, horror and a plague-driven post-apocalypse. |
| 09 · World builder | Build from a blank project, clone a preset or mix compatible content. Edit maps, items, enemies, classes, abilities, factions, quests and mechanics. The builder is part of the initial product. |
| 10 · No-code rules | Use forms and visual rules with triggers, conditions, probabilities, effects, timers and resolution conditions. Only engine-defined operations can run. |
| 11 · Map creation | Handcraft maps, generate them from reproducible seeds, or use optional AI assistance. Preserve locked work when regenerating a selected area. |
| 12 · Generation timing | Choose full generation before play, generation at discovery or a layered mix of planned geography and detailed areas generated later. Save discovered locations. |
| 13 · Storytelling | Combine authored campaigns, sandbox play, emergent stories, side quests and personal arcs. Define branches, consequences, objectives and endings. |
| 14 · Shared consequences | Changes to the world affect everyone. If one party kills a ruler, quests that need the living ruler must react for every party. |
| 15 · Knowledge | Learn through observation, communication, rumors and theme-specific networks. Keep a per-character logbook. Creators can broadcast chosen events to individuals, parties, factions, regions or everyone. |

## Characters and risk

| Decision | What players and creators can do |
| --- | --- |
| 16 · Character creation | Assign characters, offer presets, restrict individual choices or allow full customization. Define species, backgrounds, classes or classless play, traits, skills and attributes. |
| 17 · Advancement | Configure experience, levels, skill use, training, milestones, trees, caps and rewards, or turn progression off. |
| 18 · Death | Combine incapacitation, rescue, injury, loss, revival, respawning, permanent death and transformations. |
| 19 · Safe logout | Leave immediately in a safe location. Elsewhere the character remains present and vulnerable until the logout timer ends. Reconnecting before expiry restores control. |
| 20 · Combat disconnects | Configure grace periods, skipped turns, defense, survival behavior, delegated control and logout timer behavior during combat. |
| 21 · PvP | Control combat, consent, theft, sabotage, friendly fire, looting, safe zones, faction exceptions and consequences independently. |

## Access and accountability

| Decision | What players and creators can do |
| --- | --- |
| 22 · Admission | After server authentication, join public games, request approval, follow an unlisted link or accept a private game invitation. Support passwords, questionnaires, allowlists and player limits. |
| 23 · Server permissions | Define roles, individual overrides and quotas for administration, moderation, game creation, invitations, preset publishing, AI and resources. Server admins can manage all games and players. |
| 24 · Server administration | Manage access, reports, bans, chat moderation, spectating, interventions, snapshots, rollback, duplication, import/export and AI usage. Preserve actor, time, target, reason and relevant changes in immutable audit history. |
| 25 · Game delegation | Owners can delegate individual narrative, building, moderation, world intervention and recovery powers through game roles. Record game administration in the same audit history. |
| 26 · Communication | Configure in-character and out-of-character chat, direct, party and global messages, speech ranges, language barriers, letters, radios, telepathy and other setting-specific methods. |

## Simulation and scale

| Decision | What players and creators can do |
| --- | --- |
| 27 · Time | Configure the world clock, pace, calendars, weather, seasons, day and night, and scheduled events. |
| 28 · Activities | Configure rest, travel, crafting, training and research with durations, costs, offline progress, interruptions, concurrency and coordinated time skips. Preserve other parties' time. |
| 29 · Capacity | Configure capacity per game under server resource policies. Design and test for 500 simultaneous players in one game. There is no fixed 500-player ceiling. |
| 30 · Simulation detail | Default to full activity near players, reduced updates nearby and aggregated events in distant regions. Creators can prioritize areas and important NPCs within server allowances. |
| 31 · NPCs | Assign scripted routines, autonomous needs and goals, relationships, memories and optional AI enrichment to individual NPCs or groups. |
| 32 · Reputation | Default to a dynamic network of witnesses, personal relationships, factions and rumors. Configure dimensions, spread, decay, forgiveness, disguise and resulting behavior. |

## Interaction, visuals and assets

| Decision | What players and creators can do |
| --- | --- |
| 33 · Actions | Use contextual controls, shortcuts, typed commands or optional natural language to request the same engine actions. |
| 34 · Dice | Configure d20, pools, percentile checks, combined dice, modifiers, advantage, disadvantage, critical outcomes, opposed rolls, exploding dice, thresholds and result visibility. The server resolves rolls and the client animates results. |
| 35 · Devices | Provide full desktop and tablet gameplay and creation. Adapt play for mobile with simplified building and administration. Support installation as a progressive web app. |
| 36 · Art direction | Use a lightweight top-down 2.5D presentation with height, layered objects, lighting, shadows, movement, weather and effects. Keep the grid readable. |
| 37 · Movement | Offer click and touch pathfinding, direct keyboard and virtual controls, previews, smooth tile transitions, following, formations and coordinated group movement. |
| 38 · Perception | Configure light, sight, elevation, memory, hearing, weather, stealth, perception checks, party vision and special senses. Filter hidden information on the server. |
| 39 · Ownership | Configure rosters, simultaneous control, switching, shared characters, companions and compatible imports. |
| 40 · Asset management | Browse and tag built-ins and uploads, version assets, share and import/export packs, set permissions and storage quotas, and optionally generate assets with AI. Support server-wide and game-private resources. |
