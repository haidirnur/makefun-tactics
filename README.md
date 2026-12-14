# Ember Banner Tactics

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/haidirnur/makefun-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/haidirnur/makefun-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game that plays offline in a desktop
browser from its own static files — entered in the
[make.fun "best turn-based tactics game" bounty](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
by **haidirnur** (referral: `16t6wrwd`).

Six heroes. Three battlefields. One banner that refuses to burn.

## The game

- **Grid tactics with real positioning** — 12×9 maps where thornwood gives
  cover (+2 DEF, +18 evade), cinder hills extend ranged weapons by 1, banner
  ruins mend, ashwater blocks, bridges choke, and lava cracks burn 3 HP/turn.
- **Six hero classes, five foe classes** — Vanguard, Lancer, Ash Archer,
  Pyremancer, Dawn Cleric and Thorn Scout against Cinder Brutes, Ash
  Skirmishers, Hexbows, Ashcallers and the horned Cinder Warlord. Every class
  has a distinct silhouette, weapon band and a cooldown ability: Shieldwall,
  Skylance Charge, Arrow Rain, Emberburst, Dawn Mend, Smoke Step, Cinder Nova.
- **Readable turns** — a turn-order strip (heroes then foes, by speed, acted
  units dimmed), blue movement tiles with costs, a red attack band, path
  preview, and a damage forecast (hit %, damage, crit %, counterattack)
  before you commit. Flanking grants +12 hit / +2 damage / +8 crit.
- **An enemy that fights back** — the cinder planner scores every reachable
  tile × target with the real forecast: it secures kills, hunts healers,
  uses cover and area abilities, and avoids suicide trades.
- **Three missions that end** — Ember Ford, Thornwood Ambush and The Cinder
  Throne, each with an objective, par, turn limit, score, 1–3 stars, and
  unlock/best-score progress saved on the device.
- **Feel** — floating damage, crit bursts, movement tweens, phase banners,
  a battle log that explains every miss, and fully synthesised WebAudio
  cues plus an ember drone (M to mute). No image or audio files at all.

## Controls

- **Mouse:** click a hero → blue tile to move → red foe for the forecast →
  click the foe again to strike. Ability / Wait / Undo / End Turn buttons.
- **Keyboard:** arrows/WASD cursor, Enter confirm, Tab next hero, Q ability,
  Space wait, U undo, E end turn, P/Esc pause, H help, M mute, R restart.

## Run it

```sh
node serve.ts        # serves game/ at http://127.0.0.1:8080
```

Or open `game/index.html` through any static server. The hand-in program:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

copies `game/` + `screenshots/` to the output directory and writes
`dossier.json` via the vendored kit library (`vendor/makefun-game.ts`,
unchanged). Screenshot scenes are real played positions: `?shot=1..4&seed=7`.

## Layout

- `game/src/config.js` — terrain, classes, abilities, the three missions
- `game/src/rules.js` — pure battle rules (movement, forecast, combat, upkeep)
- `game/src/ai.js` — the enemy planner (also drives simulation/screenshots)
- `game/src/render.js` — canvas board, units, overlays, panel, screens
- `game/src/audio.js` — WebAudio synth cues and drone
- `game/src/shots.js` — staged screenshot scenes, reached by real play
- `game/src/main.js` — input, screens, enemy-phase playback, progress

MIT © 2026 haidirnur. Original names, art and sound; no commercial game copied.
