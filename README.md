# Velocity Drift — Sunset Grand Prix

[![Competition](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/aira-catur/velocity-drift-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/aira-catur/velocity-drift-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

Entry for the [Best Racing Game](https://make.fun/bounty/best-racing-game-20261202-2000) competition on make.fun: an original top-down racing game that runs in a desktop browser from plain static files — no build step, no network requests, no libraries, no image or audio assets (every car and the whole circuit are drawn with canvas vector shapes and every sound is synthesized live with WebAudio).

## The game

You are car #07 in crimson, on the grid of the Sunset Grand Prix — a circuit with a shape you can recognise at a glance: a long main straight, a sweeping right-hander, a tight hairpin at the top, an S-bend through the middle and a curling left loop back home. Three laps, six cars, one winner.

- **A start that feels like a start** — 3-2-1-GO countdown with beeps, the whole field on the grid, then the pack launches together.
- **Real driving** — acceleration, braking and reverse, steering that bites less the faster you go, and a handbrake drift (Space) that kicks the tail out through the S-bends, with smoke, skid marks and a scrape you can see.
- **Corners that reward braking early** — the hairpin punishes late braking; carry speed through the sweepers and you gain a car length a corner.
- **Five rivals who race differently** — NOVA, KESTREL, JUNO, ORION and VESPER each have their own top speed, nerve and aggression, and a gentle rubber band keeps the field close for the whole race.
- **Contact with consequences** — cars shove each other, walls spark and cost speed, grass drags you down.
- **A finish line that means something** — cross it after lap 3 and the final standings open with every driver's time or gap, your best lap and your best race (saved in this browser).
- **Feel you can see** — speed lines at full chat, a camera that follows your car, a live minimap of the whole circuit, and an engine hum that climbs with your speed.

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and visit http://localhost:8080). WASD or arrow keys drive, Space drifts, P pauses, M mutes, R restarts, Enter or click starts.

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only): copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — make.fun's dossier library, copied from the competition kit unchanged.
- `game/` — the playable game: `index.html` plus ES modules under `game/src/` (`track.js` grows the sunset circuit, `physics.js` drives the cars, `ai.js` races the rivals, `race.js` runs the countdown, laps and standings, `render.js` paints it all, `audio.js` synthesizes every sound).
- `screenshots/` — three real renders of the game itself (countdown on the grid, a mid-race fight, the final standings), staged deterministically through the game's own `?shot=` scenes listed in `shots.json`.
- `serve.ts` — a tiny static server for local play-testing; not part of the hand-in.

## License

MIT — see `LICENSE`.
