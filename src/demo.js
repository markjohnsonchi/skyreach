// A pre-built showcase tower (Sandbox rules) so new players and contributors can see every system running.
import { place } from './world.js';
import { spawnTenants, placeAgent } from './agents.js';
import { refreshVenues } from './economy.js';
import { ROOMS, TICKS_PER_DAY } from './config.js';

export function buildDemo(game) {
  const X = Math.max(0, Math.floor((game.lotWidth - 98) / 2));
  const put = (type, floor, x, top) => place(game, type, floor, X + x, ROOMS[type].w, top, { free: true });
  const row = (floor, x, types) => { for (const t of types) { put(t, floor, x); x += ROOMS[t].w; } };

  place(game, 'lobby2', 0, X, 45, 0, { free: true });   // grand double-height lobby (floors 0–1)
  place(game, 'lobby', 0, X + 56, 42, 0, { free: true });
  const a = put('elevator', -2, 45, 14);
  const b = put('elevator', 0, 49, 14);
  for (let f = 0; f <= 13; f++) put('stairs', f, 53);

  row(-1, 0, ['parking', 'parking', 'battery', 'battery']);   // 2 × 5 stalls
  row(-2, 0, ['parking', 'recycling']);
  row(-1, 56, ['sushibar', 'pizzeria', 'steakhouse', 'florist']);
  row(1, 56, ['restaurant', 'maintenance', 'security', 'eventhall']);
  for (let f = 2; f <= 6; f++) {
    row(f, 0, f % 2 ? ['officelg', 'officelg', 'officelg', 'office'] : ['office', 'office', 'office', 'office', 'office']);
    row(f, 56, f % 2 ? ['officelg', 'office', 'office', 'officelg'] : ['office', 'office', 'cowork', 'cowork']);
  }
  row(7, 0, ['garden', 'cafe', 'bakery', 'shop', 'office']);
  row(7, 56, ['garden', 'clinic', 'garden', 'condo']);
  for (let f = 8; f <= 12; f++) {
    row(f, 0, ['apartment', 'apartment', 'apartment', 'office']);
    row(f, 56, ['apartment', f % 2 ? 'condo' : 'apartment', 'apartment', 'twin']);
  }
  row(13, 0, ['twin', 'twin', 'twin', 'twin', 'twin', 'twin', 'office']);
  row(13, 56, ['housekeeping', 'twin', 'twin', 'twin', 'twin', 'twin', 'twin']);
  row(14, 0, ['suite', 'suite', 'suite', 'twin', 'office']);
  row(14, 56, ['hotel', 'hotel', 'hotel', 'twin', 'twin', 'twin', 'twin', 'twin']);
  row(15, 0, Array(7).fill('solar'));
  row(15, 56, Array(7).fill('solar'));

  // Shaft A: local service, 3 cars. Shaft B: express from the lobby to the upper half.
  if (a) a.cars.push(...[1, 2].map(() => ({ ...a.cars[0], passengers: [], assigned: [] })));
  if (b) {
    b.cars.push({ ...b.cars[0], passengers: [], assigned: [] });
    for (let f = 1; f <= 6; f++) b.served[f] = false;
  }
  game.power.gridCap = 400;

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
