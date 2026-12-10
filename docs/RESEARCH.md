# Genre research: SimTower, Yoot Tower, 2D Tower, Project Highrise

Notes from community guides, fan wikis, Steam threads and store pages (December 2026). Skyreach is an **original** game: we adopt genre *mechanics* (which aren't protected) and re-express them with our own names, numbers, art and twists. We do not copy names, characters, art, music, scenarios or trade dress.

Several detailed sources (GameFAQs, Neoseeker, the SimTower and The Tower Fandom wikis, StrategyWiki) blocked automated reading. Reddit threads did not show up in searches. So the facts below come from the pages that were readable, and conflicts between sources are noted.

## What the classics do

### Rating ladder (SimTower)
- Sources mostly agree on 2★ = 300 population; 3★ = 1,000 + a security office; 4★ = 5,000 + hotel suites + a favourable VIP visit + medical and recycling demand met; 5★ = 10,000 + metro station; top "Tower" rating = 15,000 + a cathedral on the top floor (100). One FAQ gives 10,000 for the Tower rating instead. [relentlessoptimizer][hubpages][wikipedia]
- Limits: 100 floors up, 9 down. Lobby on floor 1, sky lobbies every 15 floors. [wikipedia][roadwolf]

### Transport (SimTower)
- Standard elevators span at most 30 floors, with up to 8 cars per shaft. Express elevators stop only at lobby floors and basements, carry about 42 per car, and span the tower. Service elevators are for staff. Max 24 shafts in total. [roadwolf][wikipedia]
- Sims climb at most 4 sets of stairs or 7 escalators per trip. [roadwolf]
- Below 3★, sims won't change transportation more than twice, so towers stall around floor 30 until express elevators arrive. [patcoston]
- Players tune elevators: express-to-lobby in the morning rush, standby/waiting floors, alternating odd/even shafts. [oocities][roadwolf]

### Tenants and stress
- Stress comes from elevator waits, noise from neighbouring commercial space, distance to elevators/stairs, and unmet demand for medical, parking, recycling and clean hotel rooms. Red areas that persist "for a few days" mean the tenant leaves. [wikipedia][roadwolf]
- Offices: 6 workers, about 9–5 on weekdays, lunch rush 12–1 at fast food, some stay late. Rent is collected quarterly. [roadwolf][oocities]
- Condos: sold once. Owners who leave unhappy are bought out. Price is set before sale. [roadwolf][patcoston]
- Hotels: single, twin and suite rooms. Check-in in the evening, checkout from early morning, paid at checkout. Rooms need daily cleaning by housekeeping or roaches appear and spread. [roadwolf][patcoston]
- Food and shops: fast food runs from mid-morning to evening, restaurants evenings only, retail depends on traffic generators like the metro and theatres, party halls are noisy. [roadwolf]

### Events
- Fires, which security fights by travelling via fire stairs. Bomb threats with a ransom. VIP visits that gate star ratings. Hidden treasure. A cosmetic end-of-year flyby. [wikipedia][roadwolf]

### Yoot Tower (sequel) differences
- Location-based scenarios with different height limits, buildable items and budgets. [wikipedia]
- VIPs gate each star and need a specific facility (e.g. a hotel suite or a particular store). [carbon-izer VIPs]
- Player-run shops with monthly upkeep. A trash facility (restaurants get condemned without it). A power room. Parking that works automatically. Escalators from 1★. Sky bridges between towers. Billboards. [carbon-izer Tokyo/Hawaii][wikipedia]

### 2D Tower (Steam, 2026; billed as a reimagining by the original designer)
- Stairs, escalators, elevators and a paternoster. Control over where cars park and how long doors stay open. Individual-agent simulation. Fires, power outages and traffic jams. VIP visits test your layout. Tenants are unhappy when stuck waiting or near busy corridors. Steam Workshop support. [steam 2D Tower]

### Project Highrise (modern reference)
- Utilities with capacity tiers (power, phone, water, trash), tenant service needs, prestige and buzz, contracts, and noise and smell adjacency. [steam threads]
- Player frustrations: hidden unhappiness ("tenants move out before you notice"), unclear rules (what counts as a lobby? noise rules?), costs that jump suddenly. [steam threads]
- SimTower reviewers also complained about slow income (quarterly rent). [wikipedia]

## What Skyreach adopted, and how we made it our own

| Genre mechanic | Skyreach implementation |
|---|---|
| Star ladder 300 / 1k / 5k / 10k / 15k | Tiers at 300 / 1,000 / 2,500 / 5,000 + a **Landmark** rating at 8,000. Scaled because every person is a simulated agent |
| 3★ needs security | Tier 3 needs a **Security Office**, whose officers physically travel to fires |
| 4★ VIP visit + suites + medical/recycling | Tier 4 needs 2 **Hotel Suites**, Medical and Recycling coverage, and a **VIP critic** who stays overnight. The review depends on their stress, suite pests and power cuts |
| 5★ metro | Tier 5 needs a **Metro Station** (floor −3 or deeper), a second VIP review, parking coverage and 2 brownout-free days |
| Cathedral on floor 100 | **Sky Spire** observation deck on floor 100: a tourist magnet that earns Landmark status |
| Standard ≤30 floors / express lobby-only / service | Same three classes. Express has 40-person, double-speed cars. Service is staff-only |
| 4 stairs / 7 escalators per trip | Max 4 flights of stairs or 7 escalators *in a row* |
| Transfer limit | At most 3 vehicles (2 transfers) per trip, so sky lobbies are essential |
| Rush-hour / standby settings | Per-shaft parking (lobby / spread / stay) and an automatic morning-rush return to the lobby |
| Condos sold once, bought back | Condos sell for a floor-scaled lump sum. Unhappy owners force a buyback at full price |
| Hotel tiers, housekeeping, roaches | Hotel Room / Twin / Suite. Pay at checkout. **Housekeeping** staff clean 10:00–18:00. Rooms still dirty at 18:00 get **pests**, which spread overnight |
| Noise, distance to elevator | Commercial neighbours (−12), Event Halls through the floor slab (−15), more than 25 units from transit (up to −15) |
| Medical / recycling / parking demand | Building-wide **Services** coverage that kicks in past 800 people (parking past 1,500) |
| Fires and security | Fires spread every 30 min. Security responds. Without it the city brigade charges $60k. Burned rooms must be rebuilt |
| Fast food vs restaurant | Café (lunch rush) and Restaurant (dinner, high spend). Event Hall is the noisy party venue |

### Deliberate modernisations (fixing known pain points)
- **Visible unhappiness.** Each room lists its top complaints with point values: elevator waits, stairs, noise, services, pests and so on. This answers the "hidden unhappiness" complaint.
- **Daily rent** instead of quarterly, to fix slow cash flow.
- **Group-control dispatch.** Big queues automatically get several cars and assignments are sticky, so players tune zoning rather than micromanage.
- **Gentler move-outs.** Tenants leave after 3 straight bad days, giving players time to react.
- Kept from v0.1: an energy grid, solar and batteries, market cycles, rent tiers, the Mood/Power/Traffic overlays, and challenge scenarios.
- Intentionally *not* adopted: bomb/ransom events, holiday flybys and hidden treasure. These are too tied to the original games' identity or tone.

## Sources
- [SimTower, Wikipedia](https://en.wikipedia.org/wiki/SimTower)
- [Yoot Tower, Wikipedia](https://en.wikipedia.org/wiki/Yoot_Tower)
- [SimTower review, cheats and guide, roadwolf.ca](https://blog.roadwolf.ca/node/112)
- [SimTower strategy, Patrick Coston](https://patcoston.com/st/strategy.aspx)
- [Metropolis of SimTowers tips, oocities](https://www.oocities.org/timessquare/8615/st_tips.html)
- [SimTower Reference, relentlessoptimizer](https://relentlessoptimizer.com/gaming/2021/03/13/simtower-reference/)
- [SimTower article, HubPages](https://discover.hubpages.com/games-hobbies/SimTower-Architectual-Mayhem-a-Hundred-Stories-Up)
- [Carbon-izer Yoot Tower guides: Tokyo](http://www.carbon-izer.com/yoot/tokyo.html), [Hawaii](http://www.carbon-izer.com/yoot/hawaii.html), [VIPs](http://www.carbon-izer.com/yoot/vips.html)
- [2D Tower on Steam](https://store.steampowered.com/app/4718420)
- Project Highrise Steam discussions: [pro tips](https://steamcommunity.com/app/423580/discussions/0/343786195662412688/), [beginner questions](https://steamcommunity.com/app/423580/discussions/0/2961642818658759894/)
