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
  

  // Parking: a Shuttle Stop beside the B1 ramp, a second ramp straight below, and spaces off both ramps.
  put('ramp', -1, 16); place(game, 'floorpanel', -1, X, 1, -1, { free: true }); place(game, 'parking', -1, X + 1, 15, -1, { free: true });
  put('shuttle', -1, 32);   // the Shuttle Stop sits on the ramp's right-hand side
  place(game, 'floorpanel', -1, X + 44, 1, -1, { free: true });
  put('ramp', -2, 16); place(game, 'floorpanel', -2, X, 1, -2, { free: true }); place(game, 'parking', -2, X + 1, 15, -2, { free: true }); place(game, 'parking', -2, X + 32, 12, -2, { free: true });
  place(game, 'floorpanel', -2, X + 44, 1, -2, { free: true });
  // A third ramp on B3 gives trucks a way to the two-floor Recycling Center (B3–B4) beside it.
  put('ramp', -3, 16); put('substation', -3, 0);
  put('battery', -4, 0); put('battery', -4, 5);
  row(-1, 53, ['sushibar', 'pizzeria', 'steakhouse', 'florist'], R);
  row(-2, 53, ['pump', 'pump', 'substation']);   // utilities: water for 120 rooms up to floor 28, 800 kW
  put('telecom', -3, 53);                          // data for 60 units, under the pump rooms
  row(1, 53, ['taqueria', 'maintenance', 'eventhall'], R);
  for (let f = 2; f <= 6; f++) {
    row(f, 0, f % 2 ? ['officelg', 'officelg', 'officelg', 'office'] : f === 2 ? ['office', 'office', 'office', 'mailroom'] : ['office', 'office', 'office', 'office', 'office'], L);
    if (f === 2) { row(2, 53, ['office', 'office'], 71); place(game, 'decorwall', 2, X + 91, R - 91, 2, { free: true }); continue; }   // the event hall's upper storey sits between; beyond it a living wall
    row(f, 53, f === 5 ? ['officelg', 'conference', 'office'] : f % 2 ? ['officelg', 'office', 'office', 'officelg'] : f === 4 ? ['office', 'datacenter', 'office'] : ['office', 'cowork', 'office', 'office'], R);
  }
  row(7, 0, ['garden', 'cafe', 'bakery', 'shop', 'office'], L);
  row(7, 53, ['clinic', 'housekeeping', 'security'], R);   // one 12-wide security office, fully staffed
  for (let f = 8; f <= 12; f++) {
    row(f, 0, ['apartment', 'apartment', 'apartment', 'office'], L);
    row(f, 53, ['apartment', f % 2 ? 'condo' : 'apartment', 'apartment', 'twin'], R);
  }
  row(13, 0, ['reception', 'twin', 'twin', 'twin', 'office'], L);
  row(13, 53, ['housekeeping', 'twin', 'twin', 'twin', 'twin', 'twin'], R);
  row(14, 0, ['suite', 'suite', 'suite', 'twin', 'office'], L);
  row(14, 53, ['hotel', 'hotel', 'hotel', 'twin', 'twin', 'twin', 'twin', 'twin'], R);
  // Fill the floor behind the elevator shafts (they run in front of it): lobby on the ground floor, blank
  // floor above and below.
  place(game, 'lobby', 0, X + 45, 8, 0, { free: true });
  for (const f of [1, -1, -2]) place(game, 'floorpanel', f, X + 45, 8, f, { free: true });
  for (let f = 2; f <= 14; f++) place(game, 'floorpanel', f, X + 45, 8, f, { free: true });
  put('recycling', -4, 32);   // B3–B4 on the ramp's far side (hangs from the B2 floor laid above)
  // Homes and hotel rooms need parking too: two more levels of spaces below, off ramps stacked under B3's.
  // Blank floor east of the telecom room (B3) and the recycling center (B4) holds up the spaces below.
  place(game, 'floorpanel', -3, X + 63, 26, -3, { free: true });
  put('ramp', -4, 16); place(game, 'floorpanel', -4, X + 50, 39, -4, { free: true });
  for (const f of [-5, -6]) {
    put('ramp', f, 16); place(game, 'floorpanel', f, X, 1, f, { free: true }); place(game, 'parking', f, X + 1, 15, f, { free: true });
    place(game, 'parking', f, X + 32, 57, f, { free: true });
  }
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
  // Two full housekeeping teams (6 each) and two security offices with 4 officers each (20 patrols per officer).
  for (const e of game.entities.values()) {
    if (e.type === 'housekeeping') while (hireStaff(game, e));
    if (e.type === 'security') for (let k = 0; k < 4; k++) hireStaff(game, e);
    if (e.type === 'maintenance') hireStaff(game, e);
    if (e.type === 'mailroom') e.upgrades = 5;   // 120 mailboxes for the whole tower
    if (e.type === 'shuttle') e.upgrades = 5;    // all six shuttle lines: 62% less parking demand
    if (e.type === 'reception') for (let k = 0; k < 3; k++) hireStaff(game, e);   // four receptionists keep the evening line moving
  }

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
