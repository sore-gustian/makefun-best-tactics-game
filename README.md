# Emberfall Tactics

![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)
![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/sore-gustian/makefun-best-tactics-game/rank.svg)
![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/sore-gustian/makefun-best-tactics-game/reward.svg)

A turn-based tactics game built for the make.fun bounty
[Make the best turn-based tactics game](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

Four heroes — a knight, an archer, a mage and a healer — hold an
ember-lit ford against the ash horde across three battles of rising
difficulty: the ford crossing, a grove ambush, and Warlord Vex at the
gate. Every hero moves on highlighted blue tiles, then strikes enemies
inside the red attack band (or waits). Terrain matters: forests give
cover, hills add damage and extend ranged reach, and rivers block
movement while archers shoot across them. Defenders counterattack, so
positioning is a real decision, and each hero has a signature special
on a cooldown — Bulwark, Volley, Fireball and Radiance.

The enemy AI scores every tile it can reach: it hunts soft targets,
finishes wounded heroes, prefers cover and high ground, and weighs how
exposed a tile leaves it. Battles end with a star rating for speed and
survivors, heroes level up between battles, and the campaign closes
with a boss fight.

Everything is drawn in code on a canvas — layered terrain, distinct
unit silhouettes, movement and attack-range highlighting, projectiles,
particles, floating damage numbers, turn banners and synthesized
WebAudio (sword, bow, fire, healing chimes). No images, no libraries,
no network requests.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
npx serve game
```

- **Click a hero** — select; blue tiles are movement, red rings are targets
- **Click a blue tile** — move there, then attack or click the hero to wait
- **Tab** — cycle to the next ready hero
- **F** — use the selected hero's special ability
- **E** — end turn
- **Arrow keys / WASD + Enter** — full keyboard play
- **Esc** — cancel selection, **M** — mute

## Layout

- `game/` — the playable static game (`index.html` + `src/main.js`)
- `screenshots/` — real renders of the game (selection, combat, enemy turn, victory)
- `main.ts` — entry program that hands the game and dossier to the grader
- `vendor/makefun-game.ts` — the make.fun dossier library, unchanged

MIT licensed.
