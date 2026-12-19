[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mg-mg-mg/gullstamp/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mg-mg-mg/gullstamp/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

# GULLSTAMP — coastal airmail

Fly four sorties over Haneulmok Bay. Thread moving rings, drop mailbags near lighthouses, and bring the plane to a full stop on short coastal strips. Wind shifts your approach, bird strikes damage the airframe, and fuel can run out before the runway.

Fly with a keyboard and mouse wheel. Canvas 2D draws the bay and cockpit, and Web Audio synthesizes the engine, wind, and cues. The game uses no libraries and makes no network requests during play.

## How to play

Run `node serve.ts` from the repository root to serve `game/` statically. Open `http://localhost:8080/` in desktop Chrome to load `game/index.html`. Use the left and right arrows to choose a sortie, then press Enter for the briefing and again to fly.

| Control | Action |
| --- | --- |
| W / S or mouse wheel | Increase or decrease throttle |
| ↑ / ↓ | Pitch up or down |
| ← / → | Bank in the air or steer on the ground |
| Space | Drop a mailbag |
| G | Toggle landing gear |
| B | Hold to brake on the ground |
| P | Pause or resume |
| Enter | Confirm, start, or continue |

## Files

| File | Role |
| --- | --- |
| `game/src/config.js` | Simulation constants, limits, and layout |
| `game/src/rng.js` | Seeded random number generator |
| `game/src/world.js` | Map geometry, terrain heights, wind, and flock positions |
| `game/src/flight.js` | Flight dynamics, bird strikes, and ground contact |
| `game/src/mission.js` | Sortie definitions, objective adjudication, and scoring |
| `game/src/camera.js` | Chase camera, projection, and near-plane clipping |
| `game/src/terrain.js` | Sky, clouds, terrain mesh, and fog |
| `game/src/landmarks.js` | Villages, runways, rings, lighthouses, and delivery panels |
| `game/src/aircraft.js` | Aircraft artwork and its ground shadow |
| `game/src/instruments.js` | Dials, HUD, warnings, and target cues |
| `game/src/effects.js` | Birds, drops, wind streaks, and particles |
| `game/src/audio.js` | Engine, wind, and event sound synthesis |
| `game/src/input.js` | Keyboard, mouse wheel, and focus handling |
| `game/src/state.js` | Fixed simulation ticks, scene transitions, and telemetry |
| `game/src/scene-title.js` | Sortie selection and route map |
| `game/src/scene-briefing.js` | Briefing and flight limits |
| `game/src/scene-flight.js` | Flight rendering and approach, touchdown, and crash overlays |
| `game/src/scene-result.js` | Grades, landing reports, and failure details |
| `game/src/shots.js` | Screenshot queries and deterministic control recordings |
| `game/src/main.js` | Browser setup, animation loop, and debug snapshots |
| `game.test.js` | Node unit and replay tests, run with `node --test game.test.js` |
| `main.ts` | Node 22 submission entry point that packages the game, screenshots, and dossier |
| `shots.json` | Screenshot filenames and capture queries |
