# Building a world

Start with a place, a decision and a consequence. A gate blocking the path to a refuge is enough for a first adventure.

## Lay out a region

Choose `Create world` and select a setting or a blank map. Give the world a name. Keep a route from the starting camp to a guide, a cache and a beacon. Place a gate along the route, with a second approach through a grove.

Use a seed to repeat a layout. Painted cells stay locked across region changes, regeneration and export. Unlock them explicitly to allow changes. Each region can use its finished map, generate unlocked tiles from the seed on arrival, or add water and groves to unlocked floor tiles. The starting region opens at world creation. Visiting again preserves discoveries and changes. Export a blueprint before leaving the builder to keep a draft.

## Give a choice weight

Open `Chapters`. Write the contact's clue, name the faction and give the beacon two choices. One might spend supplies to shelter a caravan. Another might secure the road and lower standing with the refugees.

Add rules in the order you want them to run. Choose a trigger, a minimum level up to the character level cap, a chance and a supported effect. Set a delay of up to seven world days or leave it at zero. Only one timer for the same character and rule can be pending. The condition is checked when the timer fires. A cure takes priority over infection damage due at the same time.

A broadcast can reach a character, their current party, the region where the event began, allies with positive standing in the local faction, or the whole world. Choose the narrowest audience that should hear the news.

## Publish carefully

Set access and capacity in `Publish`. Zero leaves capacity open. Use a private world to rehearse with another player. An exported blueprint contains the authored map and story, including secrets a player could discover. Share it with trusted creators.

A world can require a password and up to five admission questions. Put each question on its own line, up to 180 characters in total. Choose `Request` to review applications before admitting players. Require invitations to restrict a listed world to specific accounts. If your account has a capacity limit, choose a positive capacity within that limit.

## Share a starting point

Open `Preset library` in the atlas and choose `Clone in builder` to adapt a published blueprint. The copy has its own access settings, map and characters.

If you own a world and have publication permission, select `Publish preset` in its controls. Check for hidden outcomes, spoilers and private text before publishing. All creators on the server can copy the authored blueprint. Saved sessions, artwork, passwords and membership stay in the original world. Withdraw a preset from the library to prevent new copies. Existing copies remain playable.

## Set the character rules

In `Characters`, set the number of travelers per player from one to eight. Choose free creation, preset selection or host assignment. Free creation uses the allowed species, backgrounds, traits and attribute budget you provide. Classless travelers use the Independent role. Preset selection and assignment require at least one complete preset. For an assigned world, choose a preset for each admitted player in the world controls before their first entry.

Enable simultaneous control to allow direct orders and companion recruitment. Enable sharing separately if players should be able to grant another player access to a character's actions and journal. Enable imports to allow compatible starting identities.

Set the experience per level, level and skill caps, rewards for chapters and victories, and the number of successful checks required to raise a skill. A threshold of zero disables advancement through use. Use experience rules for additional milestones. Turn progression off to disable experience gains, training and new talents.

Add talents in order so each prerequisite already exists. Assign an optional class and a minimum level. Add consumables for caches, then choose an effect and strength. If you enable persistent wounds, include a mending item. Wounds stack up to five times. Supply loss applies on return to camp after death. Set a transformation name if you choose that death rule.

## Populate the map

Open `Society`. Add up to 32 residents. Tile 0 is the top left. Each row adds 16. For a first patrol, try home 99 and work 103 on a preset. Keep both cells accessible. Day and night workers travel between sites at sunrise or sunset. Patrols alternate destinations each hour. Foragers seek food after six hours and return home after eating.

Residents near active players move every five world minutes. Adjacent regions update every half hour and distant ones every six hours. A long gap uses one path search toward the current goal. Prioritize up to two regions and eight residents to maintain the fastest rate at a distance.

Give witnesses the same faction name to link their news. Adjust witness range, rumor delay, the minimum trust and maximum fear needed to share news, and whether hostile faction standing closes conversations. Set forgiveness to zero to preserve grudges. Otherwise negative trust recovers, fear falls and standing moves toward neutral by one point per interval. Residents keep the latest 64 reports across the world for up to fourteen days.

## Add a local story

Choose `Side quests and personal arcs` and a region. A personal quest could start with a conversation and finish after a rest. Give it an ending and a reward. Shared quests advance for everyone and reward the traveler who completes the final step. Choose an outcome under `Unlock after` to make the story depend on a chapter decision. The alternative branch stays hidden from all parties.

## Set the pace

Name up to twelve seasons, set their length and choose sunrise and sunset hours. Add a comma-separated weather cycle, one entry per day. The seed sets the first day's offset. Leave the cycle empty for fixed weather. Darkness and `Fog` reduce sight.

Set travel and training to zero world minutes for instant results. Crafting and research take at least a minute. Allow up to three different activities at once. Rest and travel each need exclusive time. Session worlds stop advancing when empty. Continuous worlds keep running. Hybrid worlds can finish background work while away and hold arrivals and critical encounters until play resumes.

## Tune checks

Open `Mechanics` and choose a check method. The server uses these rules for locks, strikes and chapter choices. A roll succeeds when it meets or exceeds the target.

- D20 uses one twenty-sided die. Advantage keeps the higher of two rolls and disadvantage keeps the lower.
- Percentile uses a d100. Multiply the difficulty and character bonus by five.
- A pool starts with five six-sided dice. Each character bonus point adds another die, up to twenty extra dice. Each four or better counts as one success. The target is one quarter of the difficulty, rounded up.
- Opposed rolls compare the adjusted d20 with a second d20.
- Exploding rolls add another d20 on a twenty, up to twenty dice in total.
- Combined rolls sum up to six groups of dice. Choose up to twenty dice in total with two to one thousand faces each.

The modifier adds a flat bonus or penalty after scaling. A success threshold replaces the difficulty target in every method except opposed rolls. For example, a threshold of eight with a modifier of two passes on a combined score of six.

Critical success and failure override the regular comparison. Enter inclusive bounds on the score before flat adjustments. With a pool, use the number of successes. With advantage, use the kept die. Leave the fields blank to disable critical outcomes. `Show outcome only` keeps dice, bonuses and targets out of the journal.

## Regenerate part of a map

Open `Map` and expand `Generation area`. Choose the first and last rows and columns of the rectangle. The top left cell is column one, row one. `Regenerate` uses your seed in that area and preserves locked cells and the starting camp.

With an AI connection, open `Optional AI terrain`. Describe the terrain and generate a preview. The proposed floor, grove, wall and water tiles use the same rectangle. Existing encounters and landmarks stay in place. Inspect the marked changes before choosing `Apply terrain`. If the proposal cuts a route, narrow the area or discard it. In regions that generate on arrival, applied changes are locked to preserve them.

## Preview an original sprite

In the world's artwork controls, choose the destination slot and set a tag. Open `Optional AI sprite`, describe a silhouette and generate a preview. The server converts a 16 × 16 grid into a PNG with transparency and seven colors. Discard the preview or publish it as a new version. Check the destination before publishing, especially if you can share art server-wide. The usual permissions and storage quotas apply.

## Schedule a recurring event

In `Society`, open `Scheduled events` and choose an absolute first day and hour. Day 1 starts at the opening hour. A weekly market set for day 2 at 09 next runs on day 9 at 09. Seasonal and yearly intervals follow your calendar. One-time events before the opening hour have already passed.

Use a notice for a bell or shift change. Add a supply grant, healing or a cure when the event should also help living characters. Target one region or everyone. The engine accepts up to sixteen entries, days 1–3650, hours 0–23, messages up to 300 bytes and grants of 1–20. After a long gap each event fires at most once for the latest missed occurrence. Hybrid worlds wait for play to resume. Continuous worlds deliver on the next simulation update, including to offline characters.

Events resolve in time order even if the next update comes hours later. A traveler arriving at 10:00 hears the destination's 10:00 notice and misses its 09:00 notice. A 10:00 cure prevents infection damage due at 10:00. Damage already taken at 09:00 remains.

## Make a quest depend on a resident

Add a ruler under `Residents and reputation`. Select `Allow combat` if players can challenge the ruler. Under `Side quests and personal arcs`, set `Requires living resident` to this ruler. Decide whether losing them fails the quest or replaces unfinished steps with a final action such as resting to gather the survivors. Describe the loss in `Alternate outcome`.

The first loss changes the quest for every party, including later arrivals. Completed stories keep their original resolution. Travelers who already visited the quest's region learn of the change when the quest is available. Others discover it on arrival. The engine keeps this history even if a director restores the resident.

## Build an encounter

Paint a guard or a gate on the map. In `Encounters`, add an enemy and select its region. Keep `Region default` to cover all encounters there, or select a particular guard or gate. A tile assignment takes priority. Unassigned regions use the world enemy with twelve health and three damage.

Defeating a gate sentry counts as opening the gate. The player who strikes the final blow triggers `Open` once, then all participants receive `Defeat` credit. A quest that requires both can finish there.

Name the counterattack and set damage. A strike wounds the attacker. Poison also infects them. Plunder steals a supply. The last successful hit ends the encounter before the enemy can respond. Every remaining participant earns the selected rewards. Experience follows the world's progression setting and an item needs a free inventory slot.

Add an active ability, choose its skill and set its power and supply cost. Restrict it by minimum level, class or a learned talent. A world can have up to 48 enemy assignments and 24 abilities. Check references after removing items, talents or classes.

## Connect a landmark

Create another region for an interior, settlement or wilderness area. Paint an exit where travelers should enter, then choose a camp or exit on the destination map. Lock custom exits on generated maps. In `Encounters`, add a passage, give it a name and select both landmarks.

A passage works in both directions. Each entrance can reach several regions, with one route per destination region. Adding the first passage restricts travel throughout the world to your chosen routes. Check that every required region is reachable. Removing all passages restores open travel from camps and exits.

## Mix selected sections

Open `Mix` and choose a preset or an exported world file up to 150 KB. A source preset uses your current seed. Select the sections you want, then choose `Check compatibility`. The server checks the source and the proposed combination against the same rules used for publication. If chapters need missing regions or beacons, include the matching maps or change your selection.

Review the summary before applying. Maps replace all regions, including their locked cells, and the seed. Classes, starting identities and advancement move together. Cache items can move separately. Selecting core mechanics leaves separately listed settings alone. The title stays the same. Choose `Undo import` on the Mix screen to restore the previous draft immediately after applying.

## Find and tag artwork

In `Artwork & packs`, choose a destination slot. Search `Built-in miniatures` by name, slot or tag. Try `stone` or `character ally`. Choose an icon, give the copy a tag and check the destination before publishing.

To change a tag later, search published versions by slot or tag. Open a version, edit its tag and republish. This creates another version under the same storage quota. You can still choose an earlier version to restore its artwork. Exporting the active pack includes published copies of built-in miniatures.
