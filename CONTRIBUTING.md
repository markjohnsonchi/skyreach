# Contributing to Skyreach

Thanks for helping build Skyreach!

## Getting started

1. Clone the repo and run `python3 serve.py` (or any static server) in it.
2. Open `http://localhost:8642/?demo` to load the demo tower with every system running.
3. Run `./tests/run.sh` before and after your change.

No bundler, no framework, no dependencies. The code is plain ES modules that run directly in the browser.

## Ground rules

- **Keep the simulation headless.** `game.js`, `world.js`, `transit.js`, `agents.js`, `economy.js`, `events.js` and `save.js` must never touch the DOM, so they can be tested and later moved into a Web Worker.
- **Data lives in `config.js`.** New rooms and balance changes should mostly be config edits.
- **Determinism.** Use `game.rng`, never `Math.random()`, inside the simulation.
- **Originality.** All art, names, sounds and text must be original or under a compatible licence (CC0/CC-BY), credited in `CREDITS.md`. Don't use assets, names or trade dress from other games.
- **Tests.** If you change simulation behaviour, add or adjust a case in `tests/sim.test.js`.

## Adding a room type

1. Add an entry to `ROOMS` in `src/config.js` (name, category, width, cost, tier, `kind`, power, colour, description).
2. If it needs new behaviour, handle its `kind` in `economy.js` (power draw, income, leasing) and/or `agents.js` (who visits it).
3. Give it a look in `Renderer.drawRoom` (`src/render.js`).
4. Add a test.

## Pull requests

- Keep PRs focused, with one feature or fix each.
- Describe what changed and how you tested it. Include a screenshot for visual changes.
- Check the good first issues listed in `docs/DESIGN.md`.

## Music

`src/music.js` composes and synthesises the soundtrack. `tests/music.html` renders stretches of each track offline and checks levels; open it in a normal browser (headless Chrome's `--dump-dom` stalls offline audio, so read its title over `--remote-debugging-port` instead).
