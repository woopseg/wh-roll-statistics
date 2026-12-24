# Warhammer Roll Statistics

For **Warhammer Fantasy Roleplay 4e** (`wfrp4e`) and **Imperium Maledictum** (`impmal`), Foundry VTT v13/v14.

A window with one row per player:

| Column | Meaning |
|---|---|
| Last 24 h | Tests rolled in the recent window (the "current session"; hours are configurable, 1 to 168) |
| All time | Tests rolled since statistics started |
| Avg 24 h | Average d100 result of tests rolled during the last 24 hours (lower is better; plain chat rolls are not included) |
| Avg all time | Average d100 result of all recorded tests (lower is better; plain chat rolls are not included) |
| Opposed won | Opposed tests won / taken part in, with a percentage, plus the same for the recent window |

The last row sums everyone.

Open it with the **hotkey** (default `Alt+R`, change it under *Game Settings > Configure Controls > Warhammer Roll Statistics*), from the **Token tools** on the left (dice icon), from *Game Settings > Module Settings > Roll statistics > Open*, or with `game.modules.get("wh-roll-statistics").api.open()`.

## What is counted
- Every system test (chat message type `test`). A WFRP 4e reroll is a new test. An Imperium Maledictum reroll rewrites the same message, so it is counted when the d100 value changes (a reroll that lands on the same number is missed).
- Adding SL, fate SL and edits do not count as new rolls.
- Opposed tests, for **both** sides: the attacker wins or loses, and so does the defender. Each side is attributed to the user who rolled that test. Ties (Imperium Maledictum, GM decides) and unopposed tests are not counted. If an opposed result is recalculated (a reroll), the new result replaces the old one instead of counting twice.
- Optional: plain `/roll` chat rolls (off by default; they never count as opposed).

## How the data is stored
Each client records its own user's rolls into a flag on that user, so no GM needs to be online and players need no extra permissions. The GM's own rolls are always recorded; the *Show the GM* setting only hides the row.

Rolls made before the module was installed: the GM can press **Rebuild from chat** in the window to recount from the chat log (it replaces the recorded data, and rolls already deleted from chat cannot be recovered). **Reset all** wipes everything.

## Install
Copy `wh-roll-statistics` into `Data/modules/` and enable it in a WFRP 4e or Imperium Maledictum world.

## Tests
`node --test tests/stats.test.mjs tests/extract.test.mjs tests/recorder.test.mjs`


### Opposed-test average

Hover over a player's **Opposed won** result to see the average d100 roll from that player's opposed tests only. Ordinary tests are excluded. After upgrading to a version that records opposed d100 values, use **Rebuild from chat** once to populate the average for older opposed tests still present in chat.

## Foundry installation

Install through Foundry using this Manifest URL:

https://github.com/woopseg/wh-roll-statistics/releases/download/v0.2.5/module.json
