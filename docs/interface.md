# Playing Elsewhere

On the opening screen, choose a setting to see the landscape and a story hook. The choice is a preview. Redeem a server invitation or sign in to find a world.

![Five illustrated settings with Fantasy selected and buttons to sign in or redeem an invitation](images/welcome.webp)

## A first minute in Sunfall Pass

Ask the guide for a clue, then select the chest east of camp. The outline identifies the target. The action row offers a one-step approach and an inspection. Approaching stops within reach. Open the cache and watch for a journal entry and the change in supplies.

![A player at camp has selected the chest. The map shows a one-step route and the action row offers Approach Cache and Inspect Cache.](images/approach.webp)

The same sequence works at a guard. Walking into reach leaves the decision to engage with you. Trying a lock carries its own risk. A failed attempt can start combat. During a fight, the action row shows whose turn it is, the deadline, enemy health and available moves. Other groups keep playing.

On a phone the latest entry appears beneath the tools. Tap it to reach the full journal. See [the mobile layout in Night Market](images/phone.webp).

## Research behind the controls

These observations come from reviewing the previous client, published interaction guidance and scripted browser trials. The trials check behavior and layout. They do not measure how quickly new players learn the game.

| Friction in the previous client | Relevant evidence | Design decision |
| --- | --- | --- |
| Selecting a destination could immediately send movement, even when the player meant to examine an object. | [Foundry token controls](https://foundryvtt.com/article/tokens/) connect a ruler to a token and separate measuring a route from taking it. | Show a path on hover or keyboard focus. A tap on open ground walks there. A landmark gets its own named approach and interaction. |
| A player watching the journal could lose track of a fight. | [Foundry’s combat tracker](https://foundryvtt.com/article/combat/) groups turn state and encounter controls. | Replace exploration actions in place during combat. Use the server deadline for the countdown. |
| The same generic verb described conversations, locks and attacks. | [Xbox guidance on UI context](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/114) asks for the expected outcome of an interaction to be apparent in advance. | Label the action with the specific consequence. Keep noncombat inspection separate. |
| Players had to remember their goal and where to look for the next step. | [Xbox guidance on objective clarity](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/109) encourages reviewing goals during play. [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/basic/) recommends learning through interaction. | Keep the chapter visible alongside a short, situational hint. For example, after a guide gives a clue, a visible gate can become the next suggestion. |
| Character details, messages and tools competed for the same panel. | [Nielsen’s usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) emphasize visibility of system state, recognition and recovery. | Leave health, supplies and the journal mounted. Open one secondary tool at a time. Preserve rejected drafts and invalidate unavailable audiences. |
| Navigating past 192 independent buttons took too many keystrokes. | The [WAI keyboard grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) uses one tab stop and internal navigation. | Keep native cell buttons with a single tab stop. Arrows browse cells, Home and End move to row edges, and Enter selects. WASD moves the traveler. |
| A small screen compresses cells and moving weather can distract from targets. | W3C explains [target size and spacing](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) and [disabling interaction animation](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html). | The play map has a 26 CSS pixel minimum cell size, zoom, recentering and optional direction buttons. Reduced motion disables transitions, weather motion, rolls and pulsing effects. |

## What the client knows

The map renders the server’s player-specific projection. Dark clouds represent unknown cells. Dim cells represent remembered terrain that may have changed. Route previews use only the known cells. They do not grant movement or promise the way will stay open. Each step goes through the normal command handler. A newly visible guard can stop the walk.

Private Laravel Echo subscriptions receive change notifications from Reverb. The browser refreshes its own view. A local selection, portrait or animation has no authority over a roll, a turn or another character. See [architecture](architecture.md) and [security](security.md).

The portrait picker stores an illustration index for the current account and world in this browser. A host’s custom hero miniature takes priority on the map. The original generated landscape, fog, terrain, portrait and miniature sheets ship as WebP files. The service worker caches explicitly listed public illustrations and compiled fonts. It bypasses journals, game data, custom artwork and guide pages. Public asset fetches omit credentials.

## Recheck the experience

Use disposable accounts with the [local setup](setup.md). Keep real invitations, access links, direct messages and provider credentials out of screenshots.

1. Redeem a server invitation. Create a private Fantasy world. Confirm that a different player cannot see the world before receiving access.
2. Select a portrait, enter, tab onto the map and check that arrows change focus. Select the guide and choose **Ask guide**. Verify the clue in the journal.
3. Select a distant cache. Confirm that selecting it alone leaves position and supplies unchanged. Approach it, then open it. Check both supplies and the log.
4. Pan, zoom and recenter. Start walking and stop with Escape. Open a tool and close it while a draft is present.
5. Join with a second account and exchange a local message. Start a new draft and travel away. Confirm the previous local audience is unavailable and a send attempt keeps the draft. Choose a new audience before sending.
6. Approach a guard. Check that combat starts only after engaging. Verify the turn, timer and response to defending. Fill the journal and confirm the desktop action row remains in view.
7. Recheck with reduced motion, a narrow viewport and keyboard input. On a phone, tap the latest message to reach the composer. In the builder, check painting, undo and tile locks. In the guide, search by keyboard and follow a section link.
8. Use [verification](verification.md) for the automated suites, private-channel checks and load harness.
