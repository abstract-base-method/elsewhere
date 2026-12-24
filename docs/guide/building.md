# Building a world

Each of the five settings includes a playable campaign. Try a private expedition first, then use a copy to experiment with the map and story.

## Create your first world

- In `Atlas`, choose `Create world`. Leave `Fantasy` selected for this walkthrough. If the button is missing, your account needs world creation permission.
- Under `First impressions`, give the world a name and write the opening journal entry. Try “The watchfire is dark. Find the guide north of camp.”
- Use the arrows above the map preview to explore the three regions. Return to Sunfall Pass. The guide stands one tile north of camp and the first cache is two tiles east.
- Choose `Publish` at the top. Keep `Private`, check the player limit and choose `Create world`. The character screen opens. Choose a starting character and select `Enter world`.
- Talk to the guide and check your journal for the clue. To invite a friend who has a server account, open `Manage`, choose `Members`, enter their account email and select `Invite to world`. Give a reason and confirm.

To try a different design, open `Manage` and choose `Clone in builder` under `Session`. The copy starts from the original blueprint. The first expedition keeps its progress.

## Find your way around the builder

Use the left menu to jump between sections. On a narrow screen, use the section picker below the toolbar. The `Next` button at the bottom offers a suggested route. You can jump straight to `Publish` from any section.

In a list of enemies, characters or quests, use the numbered picker or the arrows beside it to change which entry you are editing. Use the corresponding button, such as `Add enemy`, to start another entry. Edits stay in the draft as you move between sections.

Choosing a setting, `Start blank` or `Import a world file` replaces the draft. Use `Mix` to bring in only selected sections. `Undo` and `Redo` cover recent edits to the name and blueprint while the builder is open.

**Export before leaving.** The JSON blueprint contains the map, story and rules, including hidden outcomes. Share it only with trusted creators. To resume, use `Import a world file` under `Setting`. Enter the world name and access settings again.

## Lay out a region

Choose `Edit map` on the preview or open `Map` and pick a region. A blank world starts with one region and a fixed camp. Use `Add region` for another map, up to eight in all.

- `Paint` places the selected terrain or landmark and locks that tile against generation. Choose `Floor` to clear a tile. You can paint over a lock by hand.
- `Height` sets elevation from 0 to 4 without changing the terrain or its lock. The camp stays in place even if you change its elevation.
- `Lock` toggles protection on one tile. `Unlock all` clears the region’s locks. Generation always preserves the starting camp.
- `Inspect` shows the tile number, position and elevation without editing. Use `Zoom in` on small screens. With the map focused, use the arrow keys to move and `Enter` to apply the active tool.

For a first custom route, place a guide next to camp, a cache along the path and a beacon beyond a gate. Keep a way to reach each landmark. Walls and water block travel.

## Give a choice weight

Open `Chapters` and choose a region. Check the guide, cache and beacon indicators. Use `Edit map` to place any missing landmarks. Each chapter needs a beacon. Write the guide’s clue, name the faction and give the beacon two choices. One might spend supplies to shelter a caravan. Another might secure the road and lower standing with the refugees.

In `Rules`, choose `Add rule`. Add rules in the order you want them to run. Choose a trigger, a minimum level up to the character level cap, a chance and a supported effect. Set a delay of up to seven world days or leave it at zero. Only one timer for the same character and rule can be pending. The condition is checked when the timer fires. A cure takes priority over infection damage due at the same time.

A broadcast can reach a character, their current party, the region where the event began, allies with positive standing in the local faction, or the whole world. Choose the narrowest audience that should hear the news.

## Publish carefully

In `Publish`, choose who can enter. All players need a server account, including those joining a public world.

- `Private` admits invited players only.
- `Public` lists the world in the atlas for server members to join.
- `Unlisted` lets players enter through the world link or a direct invitation.
- `Request approval` lists the world and lets you review applications in `Manage` under `Members`.

Set `Player limit` to zero for unlimited seats, or choose a positive number within your account limit. If your account has a cap, a positive number is required.

You can require invitations even for a listed world. Direct invitations skip the optional password and admission questions. For other players, enter up to five questions, one per line, within 180 characters total.

## Share a starting point

Open `Preset library` in the atlas and choose `Clone in builder` to adapt a published blueprint. The copy has its own access settings, map and characters.

If you own a world and have publication permission, open `Manage` and select `Publish preset` under `Session`. Check for hidden outcomes, spoilers and private text before publishing. All creators on the server can copy the authored blueprint. Saved sessions, artwork, passwords and membership stay in the original world. Withdraw a preset from the library to prevent new copies. Existing copies remain playable.

## Set the character rules

In `Characters`, open `Creation`. Set `Roster slots` from one to eight and list the available classes under `Origins and classes`. Choose free creation, preset selection or host assignment. Free creation uses the allowed species, backgrounds, traits and attribute budget you provide. Classless travelers use the Independent role.

For preset selection or host assignment, add at least one character under `Presets`. To assign characters, open `Manage`, then `Members`. Select each player, including yourself, and use `Assign before first entry`.

Enable simultaneous control to allow direct orders and companion recruitment. Enable sharing separately if players should be able to grant another player access to a character's actions and journal. Enable imports to allow compatible starting identities.

Under `Advancement`, set the experience per level, level and skill caps, rewards for chapters and victories, and the number of successful checks required to raise a skill. A threshold of zero disables advancement through use. Use experience rules for additional milestones.

Open `Mechanics` and choose `World` to turn character customization or progression on or off. Disabling progression stops experience gains, training and new talents.

Add talents in order so each prerequisite already exists. Assign an optional class and a minimum level. Under `Cache items`, add consumables and choose an effect and strength. If you enable persistent wounds, include a mending item. Wounds stack up to five times. Supply loss applies on return to camp after death. Set a transformation name if you choose that death rule.

## Populate the map

In `Society`, choose `Residents`. Add up to 32 residents. Use `Inspect` in the map editor to find tile numbers. Tile 0 is the top left. Each row adds 16. For a first patrol, try home 99 and work 103 on a preset. Keep both cells accessible. Day and night workers travel between sites at sunrise or sunset. Patrols alternate destinations each hour. Foragers seek food after six hours and return home after eating.

Residents near active players move every five world minutes. Adjacent regions update every half hour and distant ones every six hours. A long gap uses one path search toward the current goal. Prioritize up to two regions and eight residents to maintain the fastest rate at a distance.

Give witnesses the same faction name to link their news. Adjust witness range, rumor delay, the minimum trust and maximum fear needed to share news, and whether hostile faction standing closes conversations. Set forgiveness to zero to preserve grudges. Otherwise negative trust recovers, fear falls and standing moves toward neutral by one point per interval. Residents keep the latest 64 reports across the world for up to fourteen days.

In `Society`, open `Speech` to set languages, speech ranges and message channels. For a frontier world, allow letters and choose a delivery time in world minutes. The global chat switch lives in `Mechanics` under `World`.

## Add a local story

In `Society`, choose `Quests`, then `Add quest` and a region. A personal quest could start with a conversation and finish after a rest. Give it an ending and a reward. Shared quests advance for everyone and reward the traveler who completes the final step. Choose an outcome under `Unlock after` to make the story depend on a chapter decision. The alternative branch stays hidden from all parties.

## Set the pace

In `Society`, open `Calendar`. Name up to twelve seasons, set their length and choose sunrise and sunset hours. Add a comma-separated weather cycle, one entry per day. The seed sets the first day's offset. Leave the cycle empty for fixed weather. Darkness and `Fog` reduce sight.

Under `Activities`, set travel and training to zero world minutes for instant results. Crafting and research take at least a minute. Allow up to three different activities at once. Rest and travel each need exclusive time.

Choose the clock rate and persistence under `Mechanics` in `World`. Session worlds stop advancing when empty. Continuous worlds keep running. Hybrid worlds can finish background work while away and hold arrivals and critical encounters until play resumes.

In `Mechanics`, open `Tactics` to set the turn timer, disconnect behavior, sight, hearing and shared vision. Review consent, safe camps and friendly fire before enabling player combat.

## Tune checks

In `Mechanics`, open `Dice and checks` and choose a check method. The server uses these rules for locks, strikes and chapter choices. A roll succeeds when it meets or exceeds the target.

- D20 uses one twenty-sided die. Advantage keeps the higher of two rolls and disadvantage keeps the lower.
- Percentile uses a d100. Multiply the difficulty and character bonus by five.
- A pool starts with five six-sided dice. Each character bonus point adds another die, up to twenty extra dice. Each four or better counts as one success. The target is one quarter of the difficulty, rounded up.
- Opposed rolls compare the adjusted d20 with a second d20.
- Exploding rolls add another d20 on a twenty, up to twenty dice in total.
- Combined rolls sum up to six groups of dice. Choose up to twenty dice in total with two to one thousand faces each.

The modifier adds a flat bonus or penalty after scaling. A success threshold replaces the difficulty target in every method except opposed rolls. For example, a threshold of eight with a modifier of two passes on a combined score of six.

Critical success and failure override the regular comparison. Enter inclusive bounds on the score before flat adjustments. With a pool, use the number of successes. With advantage, use the kept die. Leave the fields blank to disable critical outcomes. `Show outcome only` keeps dice, bonuses and targets out of the journal.

## Regenerate part of a map

In `Map`, find `Terrain generation`. Change the world seed to try a different layout. The same seed and region order reproduce the same generated tiles.

Expand `Generation area` to set a rectangle. Columns run from 1 to 16 and rows from 1 to 12, starting at the top left. Check the number of affected tiles before choosing `Regenerate`. This immediately replaces unlocked tiles in that rectangle, including unlocked landmarks. The camp and locked tiles stay put. Use `Undo` to reverse it.

The separate `When the region opens` setting applies to the whole region. The preview shows the authored map before this step.

- `Use the painted map` keeps the map as drawn.
- `Generate unlocked tiles` builds the unlocked part of the region from the seed. Lock any custom landmarks you want to preserve.
- `Add detail to floors` adds water or groves to eligible unlocked floors.

The starting region opens at world creation. Other regions open on the first visit. Returning preserves discoveries and changes.

With an AI connection, open `Optional AI terrain` and select `Generate preview`. The proposal changes only unlocked floor, grove, wall and water tiles in the selected area. Select a marked tile to keep the original. If the proposal cuts a route, narrow the area or discard it. Choose `Apply terrain` to accept the remaining changes. Regions set to generate on arrival automatically lock the applied changes.

## Preview an original sprite

Open `Manage`, then `Artwork`. Choose the destination slot and set a sprite tag. Open `Optional AI sprite`, describe a silhouette and generate a preview. The server converts a 16 × 16 grid into a PNG with transparency and seven colors. Discard the preview or publish it as a new version. Check the destination before publishing, especially if you can share art server-wide. The usual permissions and storage quotas apply.

## Schedule a recurring event

In `Society`, open `Events` and choose an absolute first day and hour. Day 1 starts at the opening hour. A weekly market set for day 2 at 09 next runs on day 9 at 09. Seasonal and yearly intervals follow your calendar. One-time events before the opening hour have already passed.

Use a notice for a bell or shift change. Add a supply grant, healing or a cure when the event should also help living characters. Target one region or everyone. The engine accepts up to sixteen entries, days 1–3650, hours 0–23, messages up to 300 bytes and grants of 1–20. After a long gap each event fires at most once for the latest missed occurrence. Hybrid worlds wait for play to resume. Continuous worlds deliver on the next simulation update, including to offline characters.

Events resolve in time order even if the next update comes hours later. A traveler arriving at 10:00 hears the destination's 10:00 notice and misses its 09:00 notice. A 10:00 cure prevents infection damage due at 10:00. Damage already taken at 09:00 remains.

## Make a quest depend on a resident

In `Society`, add a ruler under `Residents`. Select `Allow combat` if players can challenge the ruler. Under `Quests`, set `Requires living resident` to this ruler. Decide whether losing them fails the quest or replaces unfinished steps with a final action such as resting to gather the survivors. Describe the loss in `Alternate outcome`.

The first loss changes the quest for every party, including later arrivals. Completed stories keep their original resolution. Travelers who already visited the quest's region learn of the change when the quest is available. Others discover it on arrival. The engine keeps this history even if a director restores the resident.

## Build an encounter

Paint a guard or a gate on the map. In `Encounters`, open `Enemies`, add an enemy and select its region. Keep `Region default` to cover all encounters there, or select a particular guard or gate. A tile assignment takes priority. Unassigned regions use the world enemy with twelve health and three damage.

Defeating a gate sentry counts as opening the gate. The player who strikes the final blow triggers `Open` once, then all participants receive `Defeat` credit. A quest that requires both can finish there.

Name the counterattack and set damage. A strike wounds the attacker. Poison also infects them. Plunder steals a supply. The last successful hit ends the encounter before the enemy can respond. Every remaining participant earns the selected rewards. Experience follows the world's progression setting and an item needs a free inventory slot.

Under `Abilities`, add an active ability, choose its skill and set its power and supply cost. Restrict it by minimum level, class or a learned talent. A world can have up to 48 enemy assignments and 24 abilities. Check references after removing items, talents or classes.

## Connect a landmark

Create another region for an interior, settlement or wilderness area. Paint an exit where travelers should enter, then choose a camp or exit on the destination map. Lock custom exits on generated maps. In `Encounters`, open `Passages`, add a passage, give it a name and select both landmarks.

A passage works in both directions. Each entrance can reach several regions, with one route per destination region. Adding the first passage restricts travel throughout the world to your chosen routes. Check that every required region is reachable. Removing all passages restores open travel from camps and exits.

## Mix selected sections

Open `Mix` and choose a preset or an exported world file up to 150 KB. A source preset uses your current seed. Select the sections you want, then choose `Check compatibility`. The server checks the source and the proposed combination against the same rules used for publication. If chapters need missing regions or beacons, include the matching maps or change your selection.

Review the summary before applying. Maps replace all regions, including their locked cells, and the seed. Classes, starting identities and advancement move together. Cache items can move separately. Selecting core mechanics leaves separately listed settings alone. The title stays the same. Choose `Undo import` on the Mix screen to restore the previous draft immediately after applying.

## Find and tag artwork

Open `Manage`, then `Artwork`. Choose a destination slot and check the publishing scope. If you have permission, `Publish server-wide` changes the slot in every world without a local override.

- `Miniatures` lets you search built-in artwork by name, slot or tag. Try “stone” or “character ally”. Select a miniature and tag the copy before publishing.
- `Import` accepts a square PNG, JPEG or WebP image or a JSON art pack up to 2 MB. A pack replaces every slot it contains.
- `Versions` lets you search recent versions by slot or tag. Edit a tag and republish, or republish an earlier version to restore its artwork. Each published version counts toward the storage quota.

Reopen the world to load the new artwork. `Export active custom art` saves the current pack, including published copies of built-in miniatures.
