# Skyreach design notes

## Pillars

1. **Flow is the game.** The tower is a circulatory system. Every decision comes down to whether people can get where they need to go, on time and calmly.
2. **Readable systems.** Every number that matters can be seen, through overlays, the inspector, the finance screen or the utilities card. No hidden dice.
3. **Modern problems.** Energy, sustainability, flexible work and market cycles replace pure rent-collecting.

## Time and scale

- 1 tick = 1 in-game minute; 1,440 ticks per day; a week has 5 workdays and a weekend.
- 1× speed = 8 ticks per second (about 3 real minutes per day). Speeds 1/2/4/8×.
- The grid is a lot width in *units* (8 px) × floors (28 px). Rooms span whole floors.
- Elevators update 4 sub-steps per tick (2 floors/tick), so they keep up with game-time realism while still being watchable.

## Core loop

Build → people lease or visit → they move through the building → stress builds or eases → satisfaction → rent, retention and tier progression → more money and height → build.

## Systems

See [RESEARCH.md](RESEARCH.md) for the genre research behind these mechanics.

### Construction (`world.js`)
- Rooms need a full floor beneath them. Basements need a full floor above.
- Lobbies go on floor 0 and every 15th floor (sky lobbies). Elevators, escalators and stairs carve through lobbies.
- Special placements: solar needs open sky; parking, recycling and batteries are basement-only; the Metro goes on floor −3 or deeper (one per tower); the Sky Spire goes on floor 100 (one per tower).

### Transport (`transit.js`)
| Type | Span | Car capacity | Notes |
|---|---|---|---|
| Stairs | 1 floor | – | Max 3 flights in a row; adds stress |
| Escalator | 1 floor | – | Max 5 in a row; no stress |
| Elevator | ≤ 30 floors | 16 | Zoning per floor |
| Service | ≤ 30 floors | 10 | Staff only |
| Express | any | 40, double speed | Stops only at floors ≤ 0 and multiples of 15 |

- A trip may use at most 3 vehicles. Routes are found with a Dijkstra search over (floor, vehicles used, last pedestrian mode) and refreshed every 20 ticks with queue congestion included.
- Group control: each hall call keeps the cars already heading to it, and gets one extra car per car-load waiting. Idle cars park at the lobby, spread out, or stay where they stopped. On weekdays from 6:30 to 9:30 empty cars return to the lobby (can be switched off per shaft).

### People (`agents.js`)
| Kind | Schedule |
|---|---|
| Worker | Weekdays ~7:30–9:30 arrival, café lunch rush 11:45–13:00, leaves ~16:45–18:30. 15% stay late and dine. Co-work is flexible |
| Resident | Out in the morning, back in the afternoon or evening. Evening outings to restaurants, shops, event halls and gardens |
| Guest | Checks in 17:00–23:00, often dines, checks out 6:30–11:00 and pays |
| VIP critic | Stays in a suite overnight, dines, reviews at checkout |
| Visitor | Spawned by venues (more with parking, metro and festivals) |
| Housekeeper / Security | Live at their hub and travel to jobs. Use service elevators. Housekeepers clean nights and hotel turnovers by day; security patrols at night |

Stress is tracked **per cause**: waiting more than 6 min, stairs, trips longer than 25 min, power cuts, being turned away, pests, fire and getting stranded. Rooms show their top complaints.

### Satisfaction and tenants (`economy.js`)
- Target satisfaction = `92 − 1.3·stress` plus modifiers:
  - Bonus: garden within 3 floors +8, low rent +6.
  - Penalties: noise −12/−15, distance to transit up to −15, unmet services up to −10 each, pests −20, no power −25, no access −40, premium rent −8.
- After 3 consecutive midnights below 30%, the tenant moves out. Condo owners leaving force a buyback.

### Hotels
- Pay at checkout. A dirty room creates a cleaning job. Rooms still dirty at 18:00 get pests, which spread to adjacent hotel rooms overnight (50% each). Pest rooms can't be let and upset their neighbours.

### Services
- Medical (1,000 people per clinic) and Recycling (900 people per centre) apply from 800 population. Parking (600 people per deck) applies from 1,500.

### Events (`events.js`)
- Daily: storm, heatwave or festival. Fires once the tower is past Tier 2 with 500+ people: about 4% per day, 12% during heatwaves.
- Fires spread to neighbours and the floor above every 30 min (30% chance) and gut a room after 5 h. Security officers extinguish on arrival. Without security, the brigade comes after 2.5 h and bills $60k.
- Elevators do not break down: they run whenever the tower has power.

### Utilities

- **Electric Substation** (critical, ground floor or basement): every kW the tower uses flows through substations, 400 kW each. With none, nothing is powered and elevators stop; load above their capacity goes unserved (shed by priority like a brownout).
- **Water Pump Room** (critical, needs power): supplies 60 water-using rooms up to 30 floors above itself, filled from the bottom up. Dry homes and hotel rooms can't be let and their satisfaction collapses; dry restaurants close; dry restrooms give no bonus; dry housekeeping can't clean.
- **Restrooms**: +5 satisfaction for offices within one floor, when they have water.

### Energy
- Unchanged from v0.1: grid capacity with peak pricing, solar needing open sky, battery arbitrage and load shedding.

### Progression
| Tier | Height | Requirement |
|---|---|---|
| 1 Walk-up | 20 | Start |
| 2 Mid-rise | 35 | 300 pop |
| 3 High-rise | 60 | 1,000 pop, 55% satisfaction, Security Office |
| 4 Skyscraper | 85 | 2,500 pop, 58%, 2 Hotel Suites, medical + recycling met, VIP review |
| 5 Supertall | 100 | 5,000 pop, 60%, Metro Station, all services met, VIP review, 2 brownout-free days |
| 6 Landmark | 100 | 8,000 pop, Sky Spire on floor 100 |

## Roadmap ideas

Good first contributions are marked ★.

- ★ Sound: ambient city, elevator dings, UI clicks (all original or CC0)
- ★ More rooms: clinic, gym, school, rooftop restaurant, helipad, metro station (basement)
- Destination dispatch: passengers pick their floor in the lobby and cars group riders by destination
- ★ Door dwell time per shaft (longer = fuller cars, slower trips)
- Paternoster lifts and sky bridges between twin towers
- Cinema and other traffic generators for retail
- Double-deck cars and shaft-sharing (multiple cars per shaft in different zones)
- Fire safety: sprinklers, security office, fire events that spread without them
- Recycling and water systems feeding a sustainability rating
- Facade customisation and tower naming, with a photo mode
- Mod support: load room definitions and scenarios from JSON
- Steam-style achievements stored locally
- Web Worker simulation for 10k+ agents
- Accessibility pass: colour-blind safe overlays, full keyboard building
- Mobile and touch controls
