# Skyreach

An open-source vertical city builder. Lay a lobby, stack offices, apartments, hotels and shops, and keep thousands of simulated people moving through your elevators. Add the lights, the solar roof and the batteries, and keep the tenants happy enough to stay.

Skyreach is an original game in the classic tower-sim genre. Its mechanics are researched from the genre's classics (see [docs/RESEARCH.md](docs/RESEARCH.md)) and rebuilt with modern systems:

- **Agent simulation.** Every worker, resident, hotel guest, visitor, VIP critic, mechanic, housekeeper and security officer has a schedule and a stress level with tracked causes.
- **Classic transport rules.** Standard elevators span 30 floors. Express elevators stop only at lobbies, so sky lobbies every 15 floors are essential. Service elevators are staff-only. People take at most 3 flights of stairs (5 escalators) in a row, and change vehicles at most twice per trip.
- **Smart elevators.** Group-control dispatch, per-floor zoning, and parking and morning-rush settings.
- **Tenants.** Offices (standard and the 33%-larger LG suite), rental apartments, condos (sold once, bought back if owners leave), and hotel rooms, twins and suites (pay at checkout; housekeeping needed or pests spread).
- **Needs.** Noise, distance to transit, and medical, recycling and parking coverage. Each room shows its top complaints, so unhappiness is never hidden.
- **Grand lobbies and real parking.** A double-height *Lobby - 2 FLR* calms elevator crowds. Parking is built stall by stall, one car per space: each Office Suite needs 1 space, Office Suite LG and Co-work Hubs 2, restaurants 2, cafés none.
- **Hazards.** Spreading fires that security officers must physically reach, plus breakdowns, storms and heatwaves.
- **Original soundtrack and sound.** Three ~5-minute pieces synthesised live with the Web Audio API (no audio files): the calm "Glass Atrium" and "Evening Skyline", and the upbeat "Morning Rush". Building plays a short construction sound. Music, sounds, volume and skip are on the home screen and in the ☰ menu.
- **Utilities.** Critical Electric Substations (no substation, no power), Water Pump Rooms (homes, hotels, restaurants, restrooms and housekeeping need water) and Telecom Rooms (Office Suite LG, Co-work Hubs and Data Centers need the data it produces).
- **Parking.** Parking Ramps drop from floor −1 straight down; Parking Spaces only work when linked to a ramp, directly or through other spaces. Click the street-level ramp to charge $5 or $10 per car per day.
- **Land.** Buy 12 more units of lot on either side for $250,000 by clicking just past the lot edge. Peak pricing, solar that needs open sky, battery arbitrage and brownouts.
- **Progression.** Five tiers plus a Landmark rating. Tiers 4 and 5 require a VIP critic's overnight review. Crown floor 100 with the Sky Spire.
- **Commerce with character.** Six styles each of café, shop and restaurant (bakery, noodle bar, bookshop, electronics, sushi bar, fine dining…). Each has its own hours, spend, size and look.
- **Retro pixel-art look.** Procedurally painted cut-away interiors at double pixel density for every room, detailed elevators (landing doors, floor numbers, cables, sliding cab doors with riders), animated people, sliding elevator doors, a day/night cycle with drifting clouds, street lamps and a lit skyline. No image assets are needed beyond the logo.
- **Scenarios.** *The Climb* campaign, plus *Downtown Crunch*, *Vertical Resort*, and a Sandbox.

## Run it

No build step and no dependencies. Serve the folder with any static server:

```sh
python3 serve.py
# open http://localhost:8642
```

(ES modules don't load from `file://`, so you do need the server.)

Useful URL parameters for development:

| Param | Effect |
|---|---|
| `?demo` | Load the pre-built demo tower (Sandbox rules) |
| `?scenario=crunch` | Start a scenario directly (`climb`, `crunch`, `resort`, `sandbox`) |
| `&ff=600` | Fast-forward N in-game minutes on load |
| `&speed=0..4` | Starting speed (0 = paused) |
| `&overlay=power` | Start with an overlay (`satisfaction`, `power`, `traffic`) |
| `&inspect=elevator` | Open the inspector on the first entity of a type |

## Controls

| Input | Action |
|---|---|
| Click / drag | Build with the selected tool. Drag sideways to build a row, drag a lobby horizontally, drag an elevator vertically |
| Drag (Inspect tool), right/middle-drag | Pan |
| Scroll / pinch / Ctrl+scroll | Pan / zoom |
| `WASD` / arrows | Pan |
| `Space` | Pause |
| `1`–`4` | Speed |
| `Esc` | Back to Inspect, then close, then menu |
| `X` | Demolish tool |
| `O` | Cycle overlays |
| `F` / `M` | Finances / messages |
| `Ctrl/⌘+S` | Save (the game also autosaves every in-game midnight) |

## Tests

```sh
./tests/run.sh            # headless simulation tests (Node, or macOS's built-in JavaScriptCore)
```

`tests/smoke.html` drives the real UI with synthetic pointer events. Open it through the dev server and read the page title for results.

## Project layout

```
index.html, style.css   UI shell
src/config.js           All tunable data: rooms, tiers, power, speeds
src/game.js             Game state + per-tick pipeline (no DOM; runs headless)
src/world.js            Grid, placement rules, construction, demolition
src/transit.js          Route planning + elevator car controller
src/agents.js           People: plans, trips, arrivals, staff jobs
src/economy.js          Power grid, market, leasing, satisfaction, daily books, tiers
src/events.js           Weather, festivals, fires, breakdowns
src/scenarios.js        Scenario definitions and win conditions
docs/RESEARCH.md        Genre research and what we adopted
src/save.js             Save / load (localStorage)
src/render.js           Canvas renderer
src/sprites.js          Procedural pixel-art room sprites and people
assets/                 Logo (logo.svg) and emblem/favicon (emblem.svg)
src/ui.js, input.js     DOM UI and input handling
src/main.js             Bootstraps everything and runs the loop
docs/DESIGN.md          Game design notes and roadmap
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.

## License

MIT. See [LICENSE](LICENSE). All code and art are original. Skyreach is not affiliated with any existing tower-simulation game.
