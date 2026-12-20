# Canyon Courier — Ember Gorge Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/dai-lizhi/canyon-courier-ember-gorge-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/dai-lizhi/canyon-courier-ember-gorge-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An original dusk air-post flight game built for the
[make.fun bounty](https://make.fun/bounty/best-flight-game-20261220-1200)
"Make the best flight game".

You fly the evening parcels in a cream-and-ember biplane over Ember Gorge:
chase view over terraced rust mesas, the turquoise Serpent River, cottonwood
groves, saguaro flats, the adobe town of Solace Flats, a windmill, a water
tower and drifting hot-air balloons — the aeroplane in frame with its
instrument panel lit, turquoise parcel rings ahead with a crate swinging at
their hearts, and altitude, speed and heading on the HUD at all times.
Thread every ring on your route, ride the thermals over the mesa caps, mind
the crosswind and the fuel, then bring her home to the edge-lit Riverbend
strip before the light goes.

## How to play

- **Steer:** arrow keys or WASD (pull back to climb), or move the mouse —
  offset from centre banks and pitches the plane.
- **Throttle:** Shift / Ctrl (or E / Q), hold the mouse button to pour on
  power, **Space** for the air brake.
- **P** pauses, **M** mutes, **1–3** pick a route, **Enter** takes off,
  **R** restarts, **T** returns to the title after landing.
- Three routes: Ember Gorge Post (5 rings), Riverbend Circuit (7 rings) and
  Dusk Crown Express (9 rings in a freshening crosswind). Centred rings and
  combos score more; finishing banks time, fuel and landing bonuses. Fly
  too slowly and she stalls; arrive at the strip aligned, gentle and slow
  for a feather landing — or meet a mesa early.

The HUD carries a compass tape, ALT / SPD / HDG / V-S readouts, a mission
card with distance to the next ring, a target marker, fuel and daylight
bars, and a live minimap of the gorge with your flown trail. The panel below
shows lit altimeter, airspeed, heading and fuel gauges, an attitude ball, a
throttle quadrant, and STALL / MAIL / THERMAL lamps. Engine, wind, ring
chimes and landing thumps are synthesised with WebAudio — no audio files.

## Run it

Plain static files, no build step, no network requests — every mesa, cloud
and rivet is drawn in code on canvas.

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. `?shot=1` … `?shot=4`
stage the ring approach, title, final approach and delivered screens used
for the screenshots.

## Layout

- `game/index.html` + `game/style.css` — page shell
- `game/src/world.js` — gorge height field, routes, scenery anchors
- `game/src/game.js` — flight model, ring/landing rules, scoring
- `game/src/render.js` — chase-view renderer, plane, panel and HUD
- `game/src/audio.js` — WebAudio synthesis (engine, wind, chimes)
- `game/src/main.js` — input, title/pause/end screens, main loop
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`

MIT licensed; see `LICENSE`.
