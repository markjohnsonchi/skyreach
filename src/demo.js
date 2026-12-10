// A pre-built showcase tower (Sandbox rules) so new players and contributors can see every system running.
import { place } from './world.js';
import { spawnTenants, placeAgent, hireStaff } from './agents.js';
import { refreshVenues } from './economy.js';
import { ROOMS, TICKS_PER_DAY } from './config.js';

export function buildDemo(game) {
  const X = Math.max(0, Math.floor((game.lotWidth - 98) / 2));
  const put = (type, floor, x, top) => place(game, type, floor, X + x, ROOMS[type].w, top, { free: true });
  // Lay rooms left to right; any leftover space up to `end` becomes floor panels (decorative above ground),
  // so every floor is complete and the floor above it is fully supported.
  const decor = ['decorplants', 'decorart', 'decorwater', 'decorlounge', 'decorwall'];
  const row = (floor, x, types, end) => {
    for (const t of types) { put(t, floor, x); x += ROOMS[t].w; }
    // Restrooms go into spare space on office and hotel floors (everyone at work needs one each day).
    for (let k = 0; k < 2 && floor > 0 && floor < 15 && end - x >= ROOMS.restroom.w; k++) { put('restroom', floor, x); x += ROOMS.restroom.w; }
    if (end > x) place(game, floor > 0 ? decor[(floor + (x > 50 ? 2 : 0)) % decor.length] : 'floorpanel', floor, X + x, end - x, floor, { free: true });
  };
  const L = 45, R = 98;   // west wing ends at the shafts; east wing at the lot edge

  place(game, 'lobby2', 0, X, 45, 0, { free: true });   // grand double-height lobby (floors 0–1)
  place(game, 'lobby', 0, X + 53, 45, 0, { free: true });
  const a = put('elevator', -2, 45, 14);
  const b = put('elevator', 0, 49, 14);
  

  // Parking: a two-lane ramp from the street on −1 with a second ramp straight below it; spaces run off each.
  put('ramp', -1, 0); place(game, 'parking', -1, X + 16, 12, -1, { free: true });
  row(-1, 28, ['battery', 'battery'], L);
  put('ramp', -2, 0); place(game, 'parking', -2, X + 16, 15, -2, { free: true });
  row(-2, 31, ['recycling'], L);
  put('substation', -3, 16);
  row(-1, 53, ['sushibar', 'pizzeria', 'steakhouse', 'florist'], R);
  row(-2, 53, ['pump', 'pump', 'substation', 'telecom']);   // utilities: water for 120 rooms up to floor 28, 800 kW, data for 30 units
  row(1, 53, ['taqueria', 'maintenance', 'security', 'eventhall'], R);
  for (let f = 2; f <= 6; f++) {
    row(f, 0, f % 2 ? ['officelg', 'officelg', 'officelg', 'office'] : ['office', 'office', 'office', 'office', 'office'], L);
    row(f, 53, f === 5 ? ['officelg', 'conference', 'office'] : f % 2 ? ['officelg', 'office', 'office', 'officelg'] : f === 4 ? ['office', 'datacenter', 'office'] : ['office', 'cowork', 'office', 'office'], R);
  }
  row(7, 0, ['garden', 'cafe', 'bakery', 'shop', 'office'], L);
  row(7, 53, ['garden', 'clinic', 'restroom', 'housekeeping', 'security'], R);
  for (let f = 8; f <= 12; f++) {
    row(f, 0, ['apartment', 'apartment', 'apartment', 'office'], L);
    row(f, 53, ['apartment', f % 2 ? 'condo' : 'apartment', 'apartment', 'twin'], R);
  }
  row(13, 0, ['twin', 'twin', 'twin', 'twin', 'twin', 'twin', 'office'], L);
  row(13, 53, ['housekeeping', 'twin', 'twin', 'twin', 'twin', 'twin'], R);
  row(14, 0, ['suite', 'suite', 'suite', 'twin', 'office'], L);
  row(14, 53, ['hotel', 'hotel', 'hotel', 'twin', 'twin', 'twin', 'twin', 'twin'], R);
  row(15, 0, Array(7).fill('solar'));
  row(15, 53, Array(7).fill('solar'));

  // Shaft A: local service, 3 cars. Shaft B: express from the lobby to the upper half.
  if (a) a.cars.push(...[1, 2].map(() => ({ ...a.cars[0], passengers: [], assigned: [] })));
  if (b) {
    b.cars.push({ ...b.cars[0], passengers: [], assigned: [] });
    for (let f = 1; f <= 6; f++) b.served[f] = false;
  }
  // Stairs stand in front of the rooms on the east side, one flight per floor.
  for (let f = 0; f <= 13; f++) put('stairs', f, 54);
  // Two fully staffed housekeeping teams and two security offices (6 each) for the nightly rounds.
  for (const e of game.entities.values()) if (e.type === 'housekeeping' || e.type === 'security') while (hireStaff(game, e));
  game.power.gridCap = 520;

  refreshVenues(game);
  const hour = (game.tick % TICKS_PER_DAY) / 60;
  for (const e of game.entities.values()) {
    const kind = ROOMS[e.type].kind;
    if (!['office', 'residential', 'datacenter'].includes(kind) || game.rng.chance(0.15)) continue;
    e.leased = true;
    const before = game.agents.length;
    spawnTenants(game, e);
    for (const ag of game.agents.slice(before)) if (ag.kind === 'resident' || (hour >= 9 && hour < 17)) placeAgent(game, ag, e);
  }
  return game;
}
