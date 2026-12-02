# EMBERLINE GRAND PRIX

[![Bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/chongphoshun/makefun-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/chongphoshun/makefun-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A night-circuit top-down racer for the [make.fun bounty "Make the best racing game"](https://make.fun/bounty/best-racing-game-20261202-2000): 3 laps around the EMBERLINE CIRCUIT against 3 AI rivals — SABLE, ONYX and KESTREL — with boost pads, drifting, tire marks, sparks and a full HUD (lap, speedometer + RPM, position, lap/best/total timers, minimap).

## How to play

Open `game/index.html` in a desktop browser (or `node serve.ts`, then http://localhost:8080). No network, no libraries — plain canvas 2D.

- **Arrows / WASD** — drive and steer
- **Space / Down** — brake (hold to reverse)
- **P** — pause, **R** — restart, **Enter / click** — start

Race 3 laps. Hit the cyan boost pads, drift the hairpins, stay on the asphalt — the grass eats your speed and the walls eat it faster. Checkpoints at each quarter of the lap keep every lap honest.

## Shots

The four screenshots are deterministic renders of the game's own code (`?shot=1|2|3|4&seed=1`): the grid at lights-out, a drift through the CINDER SWEEP, a boost-pad overtake on the EMBERLINE STRAIGHT, and the finish with the results strip.

## Layout

- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `game/src/config.js` — tuning, palette, names
- `game/src/track.js` — the circuit (Catmull-Rom centreline, checkpoints, boost pads)
- `game/src/world.js` — physics, laps, AI, collisions, particles
- `game/src/render.js` — night circuit renderer + HUD
- `game/src/shots.js` — deterministic screenshot scenes
- `game/src/input.js`, `game/src/random.js`, `game/src/main.js` — input, seeded RNG, boot/loop

Built with Node 22, standard library only. MIT licensed.
