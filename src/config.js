// Static game data. Everything tunable lives here so balancing never means hunting through logic.

export const UNIT_W = 8;            // px per horizontal grid unit at zoom 1
export const FLOOR_H = 28;          // px per floor at zoom 1
export const TICKS_PER_DAY = 1440;  // 1 tick = 1 in-game minute
export const START_MINUTE = 5 * 60;
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Calendar: twelve 30-day months, each year starting in January (December is days 331–360).
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Free Build Sandbox difficulty: starting money, and Easy's permanent satisfaction bonus.
export const DIFFICULTY = {
  easy: { label: 'Easy', money: 5_000_000, sat: 5, disasters: false, perks: ['+5 satisfaction on every unit'] },
  standard: { label: 'Standard', money: 2_500_000, sat: 0, disasters: true, bigFireDays: 180, perks: [] },
  hard: { label: 'Hard', money: 1_500_000, sat: 0, disasters: true, bigFireDays: 150, perks: [] },
};
export const MONTH_DAYS = 30;
// Major fires: one in every window of the difficulty's bigFireDays (Standard 6 months, Hard 5); −10 satisfaction
// tower-wide for two days afterwards.
export const BIG_FIRE = { sat: 10, shockDays: 2 };
// Property tax: from Tier 2 on, due at the end of every quarter (three months), 0.5% of the tower's value.
// Negative funds must be fixed within GRACE_DAYS or the city takes the tower over (game over).
export const TAX = { rate: 0.005, everyDays: 90, fromTier: 2 };
export const GRACE_DAYS = 2;
// Gambling dens with no Security Office in the tower: every unit feels less safe.
export const DEN_CRIME_SAT = 5;
// Cynthia's EDC reimburses this share of the first Gambling Den's cost the moment it is built.
export const DEN_REBATE = 0.5;
// Marketing campaigns (Finances → Marketing tab), each billed daily. `target` is the demand it lifts;
// boosts on the same demand compound.
export const MARKETING = {
  ota: { target: 'hotel', name: 'OTA Marketing Campaign', icon: '🌐', costPerDay: 100, boost: 0.10, desc: 'List every room on the big online travel agencies.' },
  influencer: { target: 'hotel', name: 'Influencer Program', icon: '🤳', costPerDay: 100, boost: 0.05, desc: 'Comped stays for travel creators who post about the tower.' },
  social: { target: 'hotel', name: 'Social Media Campaigns', icon: '📱', costPerDay: 250, boost: 0.15, desc: 'Paid ads across the social networks, aimed at travellers.' },
  officeSocial: { target: 'office', name: 'Social Media Campaigns', icon: '💼', costPerDay: 250, boost: 0.10, desc: 'Sponsored posts on the business networks, aimed at growing firms.' },
  journal: { target: 'office', name: 'Business Journal Listing', icon: '📰', costPerDay: 100, boost: 0.05, desc: 'A standing listing in the city\'s business journal.' },
};
export const MARKETING_TARGETS = { hotel: { label: 'Hotel', icon: '🏨', demand: 'hotel demand' }, office: { label: 'Offices', icon: '🏢', demand: 'office lease demand' } };
export const marketingBoost = (game, target = 'hotel') => Object.entries(MARKETING).reduce((m, [k, c]) => m * (c.target === target && game.marketing?.[k] ? 1 + c.boost : 1), 1);
// Cynthia, Economic Development Board: one growth challenge offered on January 10th of year one.
export const CHALLENGE = {
  offerDay: 9,             // day index 9 = January 10th
  days: 90, target: 20, points: 1000, cash: 300000, startBonus: 0.25, failCost: 50000, failSat: 10, failDays: 7,
  options: {
    offices: { title: 'Corporate talent pool', what: 'offices', kind: 'office' },
    hotel: { title: 'Tourism expansion', what: 'hotel rooms', kind: 'hotel' },
  },
};
// Loans (from Tier 2): borrow a lump sum, repay principal + interest in equal weekly payments. The shorter
// the term, the higher the annual rate. Tier 3 adds bigger loans and a 24-month term for all. Several loans may run
// at once, but only one of each amount.
export const LOANS = {
  fromTier: 2,
  amounts: [{ amount: 100000, tier: 2 }, { amount: 200000, tier: 2 }, { amount: 250000, tier: 3 }, { amount: 500000, tier: 3 }],
  terms: [{ months: 6, rate: 0.12, tier: 2 }, { months: 12, rate: 0.08, tier: 2 }, { months: 24, rate: 0.06, tier: 3 }],
};
export const loanAmounts = (tier) => LOANS.amounts.filter((a) => a.tier <= tier).map((a) => a.amount);
export const loanTerms = (tier) => LOANS.terms.filter((t) => t.tier <= tier);
export function loanQuote(amount, months) {
  const t = LOANS.terms.find((x) => x.months === months);
  const interest = Math.round(amount * t.rate * (months / 12));
  const weeks = Math.round((months * MONTH_DAYS) / 7);
  return { amount, months, rate: t.rate, interest, total: amount + interest, weeks, weekly: Math.round((amount + interest) / weeks) };
}        // game days per month (finance ledger)
export const BASE_TPS = 8;          // sim timing unit: durations are written as seconds × BASE_TPS
export const CLOCK_TPS = 6;         // ticks per real second at 1x (game clock pace; 75% of BASE_TPS)
export const SPEEDS = [0, 1, 2, 4, 8];

export const SKY_LOBBY_EVERY = 10;
// Sky lobbies (Tier 3) go on floors 20, 30, 40, 50 and 60; the ground lobbies stay on floors 0 and 1.
export const SKY_LOBBY_FLOORS = [20, 30, 40, 50, 60, 70, 80, 90].filter((f) => f <= 60);   // up to the height cap (floor 60)
export const isSkyLobbyFloor = (f) => SKY_LOBBY_FLOORS.includes(f);
export const WALK_SPEED = 3;        // units per tick
export const STAIR_TICKS = 3;       // ticks per flight
export const ELEV_SUBSTEPS = 4;     // elevator updates per tick: cars move 2 floors/tick
export const CAR_SPEED = 0.5;       // floors per substep (keep a divisor of 1)
// Escalators move people 25% faster than a standard elevator car (which covers CAR_SPEED × ELEV_SUBSTEPS floors a tick).
export const ESCALATOR_TICKS = 1 / (0.5 * 4 * 1.25);   // 0.4 of a tick per flight
export const DOOR_TICKS = 2;        // substeps the doors stay open
export const MAX_CARS = 8;
// Parking fee per car per day, set on the street-level ramp. $10 costs every unit 2 satisfaction, $15 costs 5.
export const PARKING_FEES = [{ fee: 0, label: 'Free', demand: 1, sat: 0 }, { fee: 5, label: '$5', demand: 1, sat: 0 }, { fee: 10, label: '$10', demand: 1, sat: 2 }, { fee: 15, label: '$15', demand: 1, sat: 5 }];
export const LAND = { step: 12, cost: 250000, costStep: 100000, maxWidth: 284 };   // 12 units at a time (the last purchase may be smaller, to reach exactly 284); each costs $100k more
// Units the next land purchase adds: a full step, or whatever is left up to the maximum width.
export const landStep = (game) => Math.max(0, Math.min(LAND.step, LAND.maxWidth - game.lotWidth));
export const EXTEND_COST = 10000;  // extending any elevator shaft costs this per added floor
export const SPEED_UPGRADE_RATE = 0.1; // each speed upgrade costs 10% of the base price
export const BALLROOM_BOOST = 0.05;   // +5% hotel demand per ballroom
export const MEETING_BOOST = 0.02;    // +2% hotel demand per meeting room
export const MEETING_MIN_OCC = 0.4;   // meeting rooms are booked only on days after the hotel was over 40% full
export const MAX_SPEED_LV = 4;     // +25% car speed per level
// Optimized Routing: a one-time shaft upgrade that makes every car in the shaft 10% faster.
export const ROUTING = { bonus: 0.1, rate: 0.15 };   // cost: 15% of the base price
export const WAIT_STRESS_AFTER = 6;  // minutes of waiting before stress builds
// Waiting-line markers: an orange dot after 12 s, red after 24 s (real seconds at 1x speed).
export const WAIT_WARN = 12 * 8, WAIT_BAD = 24 * 8;

// Rating ladder. Population thresholds follow the genre's classic 300 / 1,000 / ~5,000 / ~10,000 curve,
// scaled for a fully agent-simulated tower. See docs/RESEARCH.md.
// For now the tower tops out at floor 60: the higher tiers still unlock rooms, basement depth and features.
export const HEIGHT_CAP = 60;
// Cash gift paid on reaching a tier (shown on the tier-up banner, booked under Grants).
export const TIER_GIFTS = { 2: 750_000, 3: 1_000_000 };
export const TIERS = [
  null,
  { name: 'Walk-up', maxFloor: 20, minFloor: -3 },
  { name: 'Mid-rise', maxFloor: 35, minFloor: -5, req: { pop: 50, points: 500 } },
  { name: 'High-rise', maxFloor: HEIGHT_CAP, minFloor: -7, req: { pop: 1000, points: 10000 } },
  { name: 'Skyscraper', maxFloor: HEIGHT_CAP, minFloor: -9, req: { pop: 2500, sat: 58, has: { suite: 2 }, services: ['medical', 'recycling'], vip: true } },
  { name: 'Supertall', maxFloor: HEIGHT_CAP, minFloor: -10, req: { pop: 5000, sat: 60, has: { metro: 1 }, services: ['medical', 'recycling', 'parking'], vip: true, cleanDays: 2 } },
  { name: 'Landmark', maxFloor: HEIGHT_CAP, minFloor: -10, req: { pop: 8000, has: { spire: 1 } } },
];
export const MAX_TIER = TIERS.length - 1;

// Pedestrian limits per uninterrupted run, and how many vehicles a trip may use.
export const MAX_STAIR_RUN = 3;
export const MAX_ESCALATOR_RUN = 5;
export const MAX_VEHICLE_LEGS = 3;

// Building-wide services: each unit covers this many people once the tower passes `from` population.
export const SERVICES = {
  medical: { room: 'clinic', per: 1000, from: 800, penalty: 10, label: 'Medical care' },
  recycling: { room: 'recycling', per: 900, from: 800, penalty: 10, label: 'Recycling' },
  parking: { room: 'parking', perStall: 2, penalty: 8, label: 'Parking', only: ['office', 'residential', 'hotel'], minTier: 2, mult: { hotel: 0.5 } },   // hotel guests feel a shortage half as much   // demand comes from offices, homes, hotel rooms and restaurants
};

export const SHAFT_TYPES = new Set(['elevator', 'express', 'service']);
export const isShaft = (e) => !!e && SHAFT_TYPES.has(e.type);
export const PEDESTRIAN = new Set(['stairs', 'escalator']);
export const isTransitType = (t) => SHAFT_TYPES.has(t) || PEDESTRIAN.has(t);

export const POWER = {
  baseGridCap: 120,     // kW
  priceOffPeak: 1.2,    // $ per kWh
  pricePeak: 2.6,
  peakStart: 16, peakEnd: 21,
  exportPrice: 0.4,
  batteryRate: 80,      // kW per bank
  batteryEff: 0.9,
  solarPeak: 30,        // kW per array at noon
};

export const RENT_LEVELS = [
  { name: 'Low', mult: 0.75, attract: 1.5, sat: 6 },
  { name: 'Standard', mult: 1, attract: 1, sat: 0 },
  { name: 'Premium', mult: 1.35, attract: 0.55, sat: -8 },
];

// kind: what the simulation does with it. placement: lobby | roof | basement | deep | top | any
export const ROOMS = {
  lobby:       { name: 'Lobby', cat: 'Core', w: 1, drag: 'h', cost: 2000, tier: 1, kind: 'lobby', placement: 'lobby', power: 0.05, color: '#d8d2c4',
                 desc: 'Entrance hall on the ground floor or floor 1. Drag to size. Higher up, build Sky Lobbies (Tier 3).' },
  lobby2:      { name: 'Lobby - 2 FLR', cat: 'Core', w: 1, drag: 'h', floors: 2, cost: 5000, tier: 1, kind: 'lobby', placement: 'lobby', power: 0.1, color: '#e6dcc8',
                 desc: 'Double-height grand lobby spanning the ground floor and floor 1. Waiting for elevators here is 40% less stressful.' },
  skylobby:    { name: 'Sky Lobby', cat: 'Core', w: 1, drag: 'h', cost: 4000, tier: 3, kind: 'lobby', placement: 'sky', power: 0.08, color: '#bcd8ec',
                 desc: 'A glass-walled transfer lobby high in the tower, on floors 20, 30, 40, 50 and 60. Express elevators stop here. Drag to size.' },
  // Floor: fill-in panels for empty floor space. Decorative panels cost double and lift the surroundings
  // of every room on the same floor within DECOR_RANGE units either side.
  floorpanel:  { name: 'Blank Floor', cat: 'Floor', w: 1, drag: 'h', cost: 150, tier: 1, kind: 'floor', color: '#b9b4aa',
                 desc: 'Plain finished floor space: a corridor people walk through. Drag to fill gaps and support rooms above. Rooms and elevators can be built straight over it; the bulldozer removes it one tile at a time. Demolished rooms leave blank floor behind.' },
  skybridge:   { name: 'Skybridge', cat: 'Floor', w: 1, drag: 'h', cost: 8000, tier: 3, kind: 'floor', placement: 'skybridge', power: 0.05, color: '#a9cfe6',
                 desc: 'An all-glass walkway braced by an aluminium truss, spanning open air between two Sky Lobbies on the same floor. Above ground only; needs no support below. Drag from one Sky Lobby to the other. Costs double a Sky Lobby per tile.' },
  decorplants: { name: 'Planter Walk', cat: 'Floor', w: 1, drag: 'h', cost: 300, tier: 2, kind: 'floor', decor: true, color: '#6fae5f',
                 desc: 'Raised planters and trees. Decorative: lifts the environment of rooms within 20 units either side on this floor.' },
  decorart:    { name: 'Art Corridor', cat: 'Floor', w: 1, drag: 'h', cost: 300, tier: 2, kind: 'floor', decor: true, color: '#c98a5a',
                 desc: 'Framed artwork under gallery lights. Decorative: lifts the environment of rooms within 20 units either side on this floor.' },
  decorwater:  { name: 'Water Feature', cat: 'Floor', w: 1, drag: 'h', cost: 300, tier: 2, kind: 'floor', decor: true, color: '#5fa8d3',
                 desc: 'A cascading wall fountain and reflecting pool. Decorative: lifts the environment of rooms within 20 units either side on this floor.' },
  decorlounge: { name: 'Lounge Nook', cat: 'Floor', w: 1, drag: 'h', cost: 300, tier: 2, kind: 'floor', decor: true, color: '#8a6fb0',
                 desc: 'Armchairs, rugs and reading lamps. Decorative: lifts the environment of rooms within 20 units either side on this floor.' },
  decorwall:   { name: 'Living Wall', cat: 'Floor', w: 1, drag: 'h', cost: 300, tier: 2, kind: 'floor', decor: true, color: '#3f8f5a',
                 desc: 'A floor-to-ceiling moss and fern wall. Decorative: lifts the environment of rooms within 20 units either side on this floor.' },
  stairs:      { name: 'Stairs', cat: 'Core', w: 4, cost: 10000, tier: 1, kind: 'stairs', color: '#9aa3ad',
                 desc: 'Connects a floor to the one above. People are comfortable climbing up to 3 flights in a row.' },
  escalator:   { name: 'Escalator', cat: 'Core', w: 6, cost: 20000, upkeep: 40, power: 1.5, tier: 1, kind: 'escalator', color: '#a7b4c2',
                 desc: 'High-capacity link to the floor above, 25% faster than riding an elevator and with no waiting. People always take escalators for trips of 1–2 floors when there is one. People ride up to 5 in a row. Great around lobbies and shops.' },
  elevator:    { name: 'Elevator', cat: 'Core', w: 4, drag: 'v', cost: 80000, perFloor: 2000, perCar: 20000, upkeepCar: 120, tier: 1, kind: 'elevator',
                 etype: 'standard', capacity: 16, speed: 1, maxSpan: 30, color: '#2b2f3a',
                 desc: 'Local elevator, up to 30 floors. Drag vertically. Zone which floors it serves.' },
  service:     { name: 'Service Elevator', cat: 'Core', w: 4, drag: 'v', cost: 70000, perFloor: 1500, perCar: 15000, upkeepCar: 80, tier: 2, kind: 'elevator',
                 etype: 'service', capacity: 10, speed: 1, maxSpan: 30, staffOnly: true, color: '#3b3630',
                 desc: 'Staff only. Keeps housekeepers and security out of tenant elevators.' },
  express:     { name: 'Express Elevator', cat: 'Core', w: 6, drag: 'v', cost: 500000, perFloor: 2500, perCar: 40000, upkeepCar: 250, tier: 3, kind: 'elevator',
                 etype: 'express', capacity: 40, speed: 2, maxSpan: 110, color: '#2a2a38',
                 desc: 'Fast, 40-person cars that stop only at lobbies and basements. Link sky lobbies to the ground.' },
  office:      { name: 'Office Suite', cat: 'Work', w: 9, cost: 40000, tier: 1, kind: 'office', parkSpaces: 1, occupants: 6, rent: 1100, power: 4, color: '#8fb3dd',
                 desc: '6 workers, weekdays around 9–5 with a lunch rush. Pays rent daily while leased.' },
  officelg:    { name: 'Office Suite LG', cat: 'Work', w: 12, cost: 65000, tier: 2, kind: 'office', parkSpaces: 2, data: true, occupants: 8, rent: 1450, power: 5, color: '#7ea6d6',
                 desc: '33% bigger floor plate for 8 workers. Slightly cheaper per desk.' },
  callcenter:  { name: 'Call Center', cat: 'Work', w: 18, cost: 50000, tier: 2, kind: 'office', parkSpaces: 2, occupants: 14, rent: 1800, power: 6, color: '#6fa0d8',
                 desc: '14 agents in headsets working the phones in tight cubicles. Cheap per seat, and busy all day.' },
  cowork:      { name: 'Co-work Hub', cat: 'Work', w: 18, cost: 60000, tier: 3, kind: 'office', parkSpaces: 2, casual: true, data: true, flex: true, occupants: 10, rent: 2200, power: 6, color: '#77c7c0',
                 desc: '10 members on flexible hours, some on weekends too. Spreads out the rush.' },
  datacenter:  { name: 'Data Center', cat: 'Work', w: 18, cost: 150000, tier: 3, kind: 'datacenter', data: true, rent: 4200, power: 45, color: '#3a4256',
                 desc: 'No people, huge rent, enormous constant power draw. Outages cost penalties.' },
  studio:      { name: 'Studio', cat: 'Residences', w: 8, cost: 75000, tier: 1, kind: 'residential', occupants: 1, rent: 520, power: 1.5, color: '#efc79a',
                 desc: 'A compact one-room apartment for a single renter paying daily. Same preferences as apartments: higher floors, quiet neighbours, a short walk to transit.' },
  apartment:   { name: 'Apartment', cat: 'Residences', w: 12, cost: 100000, tier: 1, kind: 'residential', occupants: 3, rent: 900, power: 2.5, color: '#e8bd8a',
                 desc: '3 renters paying daily. Prefer higher floors, quiet neighbours and a short walk to transit.' },
  condo:       { name: 'Condo', cat: 'Residences', w: 12, cost: 125000, tier: 1, kind: 'residential', sale: 110000, occupants: 3, power: 2.5, color: '#f0c9a0',
                 desc: 'Sold once for a lump sum (more on high floors). If unhappy owners leave, you must buy the unit back.' },
  reception:   { name: 'Reception', cat: 'Hotel', w: 20, cost: 200000, tier: 1, kind: 'reception', staff: 1, maxStaff: 5, hireCost: 10000, staffWage: 110, upkeep: 200, power: 2, color: '#d9b98a',
                 desc: 'Hotel front desk. Hotel rooms cannot take guests until a reception is open. Level 1 has 1 receptionist handling 40 rooms a night; upgrade up to level 5 (5 receptionists, 200 rooms).' },
  hotel:       { name: 'Single', cat: 'Hotel', w: 4, cost: 22000, tier: 1, kind: 'hotel', occupants: 1, rent: 200, power: 1.2, color: '#c3a9df',
                 desc: 'One guest a night. Check-in 17:00–23:00, pays at checkout. Must be cleaned daily or pests appear.' },
  twin:        { name: 'Twin Room', cat: 'Hotel', w: 6, cost: 32000, tier: 2, kind: 'hotel', occupants: 2, rent: 300, power: 1.8, color: '#b99ad8',
                 desc: 'Two guests a night. The workhorse of hotel income, and a big morning elevator load.' },
  suite:       { name: 'Hotel Suite', cat: 'Hotel', w: 10, cost: 45000, tier: 3, kind: 'hotel', suite: true, occupants: 3, rent: 400, power: 3, color: '#a77fd0',
                 desc: 'Luxury suite. VIP critics stay here. Needed for Tier 4.' },
  hotelsign:   { name: 'Rooftop HOTEL Sign', cat: 'Hotel', w: 12, cost: 40000, tier: 2, kind: 'sign', placement: 'roof', upkeep: 40, power: 1.5, color: '#ff2d3d',
                 desc: 'Red neon letters spelling HOTEL on a steel frame. Goes on the roof, with open sky above it, and glows all night.' },
  gamblingden: { name: 'Gambling Den', cat: 'Commerce', menuGroup: 'bar', variantOf: 'tavern', w: 8, cost: 90000, tier: 1, unlock: 'gamblingden', patrol: true, kind: 'commercial', spend: 45, capacity: 8, open: [12, 24], visitRate: 0.05, upkeep: 350, power: 5, color: '#b0203a',
                 desc: 'A row of slot machines under a flashing sign. Big takings and +10% hotel demand, but a little more crime: it needs a nightly security patrol, and without a Security Office the whole tower feels less safe. Unlocked by Cynthia.' },
  ballroom:    { name: 'Ballroom', cat: 'Hotel', w: 20, floors: 2, cost: 250000, tier: 2, kind: 'ballroom', upkeep: 500, power: 6, color: '#d8b46a',
                 desc: 'Double-height ballroom (2 floors) for weddings, galas and conferences. Booked for evening events on some days (more often when hotel demand is high), paying $2,000 on weekdays and $4,000 on weekends. Each ballroom also raises hotel demand by 5%.' },
  meeting:     { name: 'Meeting Room', cat: 'Hotel', w: 8, cost: 50000, tier: 2, kind: 'meeting', rent: 600, upkeep: 50, power: 2, color: '#b7c4d6',
                 desc: 'Bookable hotel meeting room. It is booked, and earns $600, on any day after a night when the hotel was over 40% occupied; then it is set up classroom-style from 09:00 to 17:00. Otherwise it stands empty. Each meeting room raises hotel demand by 2%.' },
  // Food & drink: six café styles. `group` is what visitors look for; `variantOf` folds them under one palette entry.
  cafe:        { name: 'Coffee House', cat: 'Commerce', group: 'cafe', groupName: 'Café & Quick Eats', w: 10, cost: 60000, tier: 1, kind: 'commercial', spend: 15, capacity: 14, open: [7, 21], visitRate: 0.05, upkeep: 250, power: 5, color: '#e9a07a',
                 desc: 'Espresso and pastries. Busy at breakfast and the office lunch rush.' },
  bakery:      { name: 'Bakery', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 8, cost: 65000, tier: 1, kind: 'commercial', spend: 11, capacity: 10, open: [6, 18], visitRate: 0.05, upkeep: 200, power: 6, color: '#f2c88a',
                 desc: 'Opens at dawn. Cheap, quick and loved by early commuters.' },
  sandwich:    { name: 'Sandwich Shop', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 8, cost: 65000, tier: 1, kind: 'commercial', spend: 12, capacity: 10, open: [7, 19], visitRate: 0.05, upkeep: 200, power: 4, color: '#9ccf7a',
                 desc: 'Subs and wraps made to order. Built for the office lunch rush.' },
  juicebar:    { name: 'Juice Bar', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 6, cost: 30000, tier: 1, kind: 'commercial', spend: 9, capacity: 6, open: [7, 19], visitRate: 0.04, upkeep: 120, power: 3, color: '#9fdc7c',
                 desc: 'Tiny footprint, tiny margins. Fills awkward gaps.' },
  noodlebar:   { name: 'Noodle Bar', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 10, cost: 65000, tier: 1, kind: 'commercial', spend: 16, capacity: 14, open: [11, 22], visitRate: 0.05, upkeep: 260, power: 6, color: '#e8604c',
                 desc: 'Steaming bowls at lunch and late into the evening.' },
  burger:      { name: 'Burger Joint', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 12, cost: 75000, tier: 1, kind: 'commercial', spend: 13, capacity: 20, open: [10, 23], visitRate: 0.065, upkeep: 320, power: 7, color: '#f5b335',
                 desc: 'High volume, long hours. Packs in the lunch crowd.' },
  tearoom:     { name: 'Tea Room', cat: 'Commerce', group: 'cafe', variantOf: 'cafe', w: 8, cost: 30000, tier: 2, kind: 'commercial', spend: 18, capacity: 8, open: [9, 19], visitRate: 0.035, upkeep: 220, power: 3, color: '#c9b6e4',
                 desc: 'Quiet and pricey. A calm afternoon stop for residents.' },
  // Retail: six shop styles.
  shop:        { name: 'Fashion Boutique', cat: 'Commerce', group: 'shop', groupName: 'Shops', w: 8, cost: 35000, tier: 2, kind: 'commercial', spend: 28, capacity: 8, open: [10, 20], visitRate: 0.035, upkeep: 300, power: 4, color: '#e58fae',
                 desc: 'Clothing racks and a changing room. Strong on weekends.' },
  bookshop:    { name: 'Bookshop', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 10, cost: 30000, tier: 2, kind: 'commercial', spend: 18, capacity: 10, open: [9, 21], visitRate: 0.035, upkeep: 220, power: 3, color: '#b98a5a',
                 desc: 'Browsers linger. Low spend, steady trade, long hours.' },
  electronics: { name: 'Electronics', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 12, cost: 60000, tier: 2, kind: 'commercial', spend: 55, capacity: 10, open: [10, 21], visitRate: 0.028, upkeep: 500, power: 9, color: '#5b8bd9',
                 desc: 'Big-ticket gadgets. Few customers, big receipts, heavy power draw.' },
  quickmart:   { name: 'Quick Mart', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 6, cost: 25000, tier: 2, kind: 'commercial', spend: 10, capacity: 5, open: [6, 24], visitRate: 0.045, upkeep: 140, power: 2.5, color: '#2f9e5a',
                 desc: 'Snacks, cold drinks and phone chargers, open early till late. Small, busy and handy anywhere.' },
  florist:     { name: 'Florist', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 6, cost: 16000, tier: 2, kind: 'commercial', spend: 16, capacity: 4, open: [8, 19], visitRate: 0.03, upkeep: 120, power: 1.5, color: '#f29bc4',
                 desc: 'A small, cheerful kiosk. Fits anywhere.' },
  toystore:    { name: 'Toy Store', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 10, cost: 38000, tier: 2, kind: 'commercial', spend: 24, capacity: 10, open: [10, 20], visitRate: 0.04, upkeep: 280, power: 4, color: '#ffcf5a',
                 desc: 'Weekend family magnet, quiet on weekdays.' },
  sportshop:   { name: 'Sports Shop', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 12, cost: 45000, tier: 2, kind: 'commercial', spend: 32, capacity: 12, open: [10, 21], visitRate: 0.035, upkeep: 340, power: 5, color: '#4fbf8f',
                 desc: 'Trainers, bikes and gear. Busy after work.' },
  salon:       { name: 'Hair Salon', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 10, cost: 42000, tier: 3, kind: 'commercial', spend: 38, capacity: 6, open: [9, 20], visitRate: 0.03, upkeep: 300, power: 4, color: '#d98fb8',
                 desc: 'Cuts, colour and styling at three chairs. Tier 3.' },
  petshop:     { name: 'Pet Shop', cat: 'Commerce', group: 'shop', variantOf: 'shop', w: 10, cost: 36000, tier: 3, kind: 'commercial', spend: 26, capacity: 8, open: [9, 20], visitRate: 0.035, upkeep: 260, power: 3, color: '#7cc47a',
                 desc: 'Pet food, toys, an aquarium wall and a grooming corner. Tier 3.' },
  // Dining: six restaurant styles.
  restaurant:  { name: 'Bistro', cat: 'Commerce', group: 'restaurant', groupName: 'Restaurants', w: 12, cost: 60000, tier: 2, kind: 'commercial', spend: 45, capacity: 16, open: [17, 23], visitRate: 0.04, upkeep: 450, power: 6, color: '#d9775a',
                 desc: 'Candlelit dinners. Residents, hotel guests and critics dine here.' },
  steakhouse:  { name: 'Steakhouse', cat: 'Commerce', group: 'restaurant', variantOf: 'restaurant', w: 14, cost: 80000, tier: 2, kind: 'commercial', spend: 65, capacity: 18, open: [17, 23], visitRate: 0.035, upkeep: 600, power: 8, color: '#8a4a2e',
                 desc: 'Dark wood and big bills. Top dinner spend.' },
  sushibar:    { name: 'Sushi Bar', cat: 'Commerce', group: 'restaurant', variantOf: 'restaurant', w: 10, cost: 55000, tier: 2, kind: 'commercial', spend: 40, capacity: 12, open: [11, 22], visitRate: 0.04, upkeep: 400, power: 5, color: '#e9e2cf',
                 desc: 'Counter seating. Serves both lunch and dinner.' },
  pizzeria:    { name: 'Pizzeria', cat: 'Commerce', group: 'restaurant', variantOf: 'restaurant', w: 12, cost: 45000, tier: 2, kind: 'commercial', spend: 26, capacity: 20, open: [11, 23], visitRate: 0.055, upkeep: 380, power: 7, color: '#e8553e',
                 desc: 'Wood-fired oven. Cheap, cheerful, open all day.' },
  taqueria:    { name: 'Taqueria', cat: 'Commerce', group: 'restaurant', variantOf: 'restaurant', w: 10, cost: 40000, tier: 2, kind: 'commercial', spend: 22, capacity: 14, open: [11, 23], visitRate: 0.05, upkeep: 320, power: 5, color: '#2bb3a3',
                 desc: 'Bright and busy from lunch to late.' },
  finedining:  { name: 'Fine Dining', cat: 'Commerce', group: 'restaurant', variantOf: 'restaurant', w: 16, cost: 140000, tier: 3, kind: 'commercial', spend: 110, capacity: 14, open: [18, 23], visitRate: 0.025, upkeep: 900, power: 8, color: '#2e2a3a',
                 desc: 'White tablecloths and a sommelier. Few covers, huge spend. Critics love it.' },
  bank:        { name: 'Bank', cat: 'Commerce', w: 10, cost: 120000, tier: 3, kind: 'commercial', spend: 18, capacity: 14, open: [9, 17], visitRate: 0.05, upkeep: 450, power: 4, color: '#2a3a5a',
                 desc: 'Tellers, a vault and an ATM. Busy over lunch with office workers and on weekdays with visitors; earns a fee per customer.' },
  printshop:   { name: 'Print & Copy', cat: 'Commerce', w: 10, cost: 55000, tier: 1, kind: 'commercial', spend: 14, capacity: 10, open: [8, 20], visitRate: 0.045, upkeep: 220, power: 6, color: '#2f6fe4',
                 desc: 'Copiers, wide-format printing and a service counter. Office workers drop in during the day.' },
  // Bars & Gaming: evening venues for workers after their shift, residents and hotel guests.
  tavern:      { name: 'Tavern', cat: 'Commerce', group: 'bar', groupName: 'Bars & Gaming', w: 10, cost: 75000, tier: 1, kind: 'commercial', spend: 18, capacity: 16, open: [15, 24], visitRate: 0.04, upkeep: 300, power: 5, color: '#9a6a3a',
                 desc: 'Dark wood, brass taps and a dartboard. Fills up when the offices let out.' },
  countrybar:  { name: 'Country Bar', cat: 'Commerce', group: 'bar', variantOf: 'tavern', w: 14, cost: 90000, tier: 2, kind: 'commercial', noisy: true, spend: 24, capacity: 24, open: [17, 24], visitRate: 0.05, upkeep: 500, power: 8, color: '#c2873f',
                 desc: 'Boots, neon and a mechanical bull. Loud: upsets homes and hotels one floor above and below.' },
  hotelbar:    { name: 'Hotel Bar', cat: 'Commerce', group: 'bar', variantOf: 'tavern', w: 12, cost: 100000, tier: 1, requires: 'reception', kind: 'commercial', spend: 30, capacity: 16, open: [16, 24], visitRate: 0.04, upkeep: 350, power: 6, color: '#8a2f3a',
                 desc: 'Velvet booths, a marble bar and a crystal chandelier. Lifts hotel demand by 10%. Opens once the tower has a Hotel Reception.' },
  saturdays:   { name: "Saturday's", cat: 'Commerce', group: 'bar', variantOf: 'tavern', w: 12, cost: 100000, tier: 2, kind: 'commercial', spend: 22, capacity: 22, open: [16, 24], visitRate: 0.05, upkeep: 380, power: 8, color: '#2fb5c8',
                 desc: 'Polished concrete, LED strips and the game on every screen. The after-work crowd loves it.' },
  eventhall:   { name: 'Event Hall', cat: 'Commerce', group: 'bar', variantOf: 'tavern', w: 20, floors: 2, cost: 300000, tier: 3, kind: 'commercial', noisy: true, spend: 35, capacity: 40, open: [18, 23], visitRate: 0.12, upkeep: 900, power: 10, color: '#c45bb5',
                 desc: 'Double-height hall (2 floors). Evening events draw big outside crowds. Loud: upsets homes and hotels one floor above and below.' },
  ramp:        { name: 'Parking Ramp', cat: 'Services', w: 16, cost: 120000, tier: 2, kind: 'ramp', placement: 'basement', upkeep: 80, power: 0.4, color: '#a39a86',
                 desc: 'Driveway down from the street. The first ramp costs $120,000; each additional ramp costs half that. The first ramp goes on floor −1. A ramp directly under another ramp opens its whole level: other ramps there, linked by Parking Spaces, give access too and can lead further down. Parking Spaces only work when linked into this network.' },
  parking:     { name: 'Parking Space', cat: 'Services', w: 15, drag: 'h', step: 3, cost: 5000, tier: 2, kind: 'parking', placement: 'basement', upkeep: 60, power: 0.3, color: '#8d939b',
                 desc: 'Basement only. Drag to size in square stalls (3 units, $5,000 each); each stall covers the demand of 2 cars. Only works when it touches a Parking Ramp on its floor, directly or through other Parking Spaces.' },
  metro:       { name: 'Metro Station', cat: 'Services', w: 34, floors: 2, cost: 1000000, tier: 4, kind: 'metro', placement: 'deep', unique: true, upkeep: 2000, power: 8, color: '#6b7fa8',
                 desc: 'Two floors, both at −3 or deeper (a concourse over the platform), one per tower. A train calls every 3 hours. Floods the lower levels with shoppers; a quarter of tenants, guests and visitors arrive and leave by train each day, cutting parking demand by 25%. Needed for Tier 5.' },
  maintenance: { name: 'Maintenance Hub', cat: 'Services', w: 8, cost: 60000, tier: 1, kind: 'maintenance', staff: 1, maxStaff: 4, hireCost: 2500, staffWage: 90, upkeep: 150, power: 2, color: '#e0b14a',
                 desc: 'Starts with 1 mechanic (hire up to 4). Every rented unit needs a maintenance visit once every 7 days; each mechanic services up to 10 units a day (08:00–18:00). Units left overdue lose satisfaction.' },
  housekeeping:{ name: 'Housekeeping', cat: 'Services', w: 10, cost: 70000, tier: 1, kind: 'housekeeping', staff: 2, maxStaff: 6, hireCost: 1000, staffWage: 75, upkeep: 120, power: 1, color: '#9fd3c7',
                 desc: 'Starts with 2 housekeepers (hire up to 6). Each cleans up to 10 rooms a day, working alongside the others: every occupied office, shop, café, restaurant, home and restroom nightly (22:00–08:00), and hotel rooms after checkout (10:00–18:00).' },
  security:    { name: 'Security Office', cat: 'Services', w: 12, cost: 55000, tier: 2, kind: 'security', staff: 2, maxStaff: 6, hireCost: 5000, staffWage: 80, upkeep: 120, power: 1.5, color: '#5d7896',
                 desc: 'Starts with 2 officers (hire up to 6). Every leased space needs a security patrol each night (22:00–06:00); each officer covers 30. Hiring the first extra officer adds two more CCTV monitors. Officers also rush to fires. Needed for Tier 3.' },
  clinic:      { name: 'Medical Clinic', cat: 'Services', w: 18, maxUpgrades: 1, cost: 200000, tier: 3, kind: 'clinic', upkeep: 500, power: 3, color: '#e7eef5',
                 desc: 'Covers medical needs for 1,000 people. Demand appears past 800 population. Upgrade once (half the build cost) for +50% capacity and a second patient bay.' },
  recycling:   { name: 'Recycling Center', cat: 'Services', w: 18, floors: 2, maxUpgrades: 2, cost: 220000, tier: 3, kind: 'recycling', placement: 'basement', truckAccess: true, upkeep: 350, power: 4, color: '#6f9a6a',
                 desc: 'Basement only, 2 floors tall. Must sit next to a Parking Ramp, a Parking Space or another linked Recycling Center (they can be daisy-chained) so trucks can reach it through the parking network. Handles waste for 900 people. Demand appears past 800 population. Upgrade twice (half the build cost each) for +50% capacity per upgrade: a second truck bay, then extra baling.' },
  conference:  { name: 'Conference Room', cat: 'Services', w: 8, cost: 90000, tier: 2, kind: 'conference', data: true, upkeep: 300, power: 3, color: '#8fa8c8',
                 desc: 'Shared meeting space in two styles (boardroom or huddle room, alternating as placed). Offices within 5 floors get +6 satisfaction. Needs data (from a Telecom Room) and a nightly clean.' },
  shuttle:     { name: 'Shuttle Stop', cat: 'Services', w: 18, cost: 220000, tier: 2, kind: 'shuttle', placement: 'b1ramp', upkeep: 200, power: 1, color: '#2f9e8f',
                 parkCut: 0.15, maxUpgrades: 5,
                 desc: 'A shuttle bus stop on B1, placed right next to the B1 Parking Ramp. Cuts the tower\'s total parking demand by 15%. Each of up to 5 upgrades (same price again) adds a shuttle line and cuts another 15% of what is left.' },
  mailroom:    { name: 'Mailroom & Shipping', cat: 'Services', w: 12, cost: 50000, tier: 1, kind: 'mailroom', maxUpgrades: 5, upkeep: 120, power: 1.5, color: '#c8a06a',
                 desc: 'Mailboxes and a parcel counter. Each leased office, studio, apartment or sold condo uses one mailbox; starts with 20, each of 5 upgrades ($10,000 each) adds 20 more mailboxes and another row on the wall. Units without mail service lose 20 satisfaction.' },
  restroom:    { name: 'Restrooms', cat: 'Services', w: 6, cost: 40000, tier: 1, kind: 'restroom', upkeep: 60, power: 0.3, color: '#bfe3ef',
                 uses: 50, desc: 'Everyone working in the tower needs a restroom once a day. Each restroom handles 50 uses, then closes until housekeeping cleans it. Also raises satisfaction of offices on its floor and the floors next to it, and lifts hotel demand by 5%. Needs water.' },
  garden:      { name: 'Sky Garden', cat: 'Services', w: 10, cost: 20000, tier: 3, kind: 'garden', upkeep: 80, power: 1, color: '#7cc47f',
                 desc: 'Raises satisfaction of everyone within 3 floors.' },
  substation:  { name: 'Electric Substation', cat: 'Utilities', w: 12, cost: 275000, tier: 1, kind: 'substation', placement: 'low', critical: true, capacity: 400, upkeep: 300, color: '#c9a227',
                 desc: 'CRITICAL. Ground floor or basement. Steps grid power down for the tower and distributes up to 400 kW. Without one, nothing in the tower runs: no lights, no elevators.' },
  pump:        { name: 'Water Pump Room', cat: 'Utilities', w: 12, cost: 225000, tier: 1, kind: 'pump', critical: true, serves: 60, upkeep: 200, power: 4, color: '#3f8fc4',
                 desc: 'CRITICAL. Supplies water to 60 rooms anywhere in the tower, at any height; add more pump rooms (or upgrade) as the tower grows. Homes, hotel rooms, restaurants, restrooms and housekeeping cannot operate without water. Needs power.' },
  telecom:     { name: 'Telecom Room', cat: 'Utilities', w: 10, cost: 200000, tier: 2, kind: 'telecom', placement: 'low', critical: true, serves: 60, upkeep: 250, power: 3, color: '#6a5acd',
                 desc: 'CRITICAL for business tenants. Ground floor or basement: where the fibre and carrier lines enter the building, producing data for up to 60 Office Suite LG, Co-work Hub, Data Center and Conference Room units. Needs power.' },
  solar:       { name: 'Solar Array', cat: 'Utilities', w: 6, cost: 25000, tier: 2, kind: 'solar', placement: 'roof', color: '#3d5a80',
                 desc: 'Needs open sky above it. Produces up to 30 kW around noon. One upgrade: bi-facial panels (same price as the array) for +50% power.' },
  battery:     { name: 'Battery Bank', cat: 'Utilities', w: 5, cost: 45000, tier: 3, kind: 'battery', placement: 'basement', storage: 400, color: '#4f7d5c',
                 desc: 'Stores 400 kWh. Charges off-peak or from solar, discharges at peak and during shortages.' },
  spire:       { name: 'Sky Spire', cat: 'Landmark', w: 20, cost: 3000000, tier: 5, kind: 'commercial', landmark: true, placement: 'top', unique: true, spend: 30, capacity: 60, open: [9, 23], visitRate: 0.18, upkeep: 1500, power: 12, color: '#9ad0ff',
                 desc: 'Observation deck crowning floor 60, the top of the tower. Tourists pour in. Earns Landmark status.' },
};

export const CATEGORIES = ['Core', 'Floor', 'Work', 'Residences', 'Hotel', 'Commerce', 'Services', 'Utilities', 'Landmark'];

// Rooms that cannot operate without running water.
// Nightly housekeeping: which rooms need a clean every night, and the housekeepers' shifts.
export const HOUSEKEEPING = { missedSat: 8, missedSatMax: 24, perDay: 10, nightStart: 22, nightEnd: 8, dayStart: 10, dayEnd: 18, pestsAfter: 20 * 60 };
export const needsNightlyClean = (e) => {
  if (SHAFT_TYPES.has(e.type) || PEDESTRIAN.has(e.type)) return false;   // elevators, stairs, escalators are never cleaned
  const k = ROOMS[e.type]?.kind;
  return k === 'restroom' || k === 'conference' || k === 'commercial' && !ROOMS[e.type].landmark || ((k === 'office' || k === 'residential') && e.leased);
};

// Nightly security patrols: every leased space gets one visit between 22:00 and 06:00.
export const SECURITY = { perNight: 30, nightStart: 22, nightEnd: 6, penalty: 20 };

// Skills: tower-wide upgrades bought with skill points from the Skills menu (none at Tier 1).
export const SKILLS = [
  { id: 'speedqueen', name: 'Speed Queen', tier: 2, cost: 5000, icon: 'washer',
    desc: 'This upgrade to the washers and dryers lets each housekeeper in the tower clean one additional unit per day.' },
  { id: 'netcams', name: 'Networked Cameras', tier: 2, cost: 5000, icon: 'camera',
    desc: 'This security upgrade lets every guard in the tower patrol one additional unit per night.' },
  { id: 'carpool', name: 'Car Pool', tier: 2, cost: 5000, icon: 'car',
    desc: 'This upgrade permanently reduces all tower parking demand by 10%.' },
];
export const hasSkill = (game, id) => !!game?.skills?.[id];
export const cleansPerDay = (game) => HOUSEKEEPING.perDay + (hasSkill(game, 'speedqueen') ? 1 : 0);
export const patrolsPerNight = (game) => SECURITY.perNight + (hasSkill(game, 'netcams') ? 1 : 0);
export const CARPOOL_CUT = 0.1;
export const needsPatrol = (e) => !!ROOMS[e.type]?.patrol || (!!e.leased && ['office', 'residential', 'datacenter', 'hotel'].includes(ROOMS[e.type]?.kind));

// Utility upgrades: up to four, each costing 50% of the room's original price for +50% of its original capacity.
// Rooms the inspector can flip (mirror left-to-right): restrooms, mailrooms, recycling, housekeeping and all utilities.
// Solar Array upgrade: bi-facial panels (one only) cost the original install price and generate 50% more power.
export const BIFACIAL = { boost: 0.5 };
export const solarOutput = (e, sun) => POWER.solarPeak * sun * (e.bifacial ? 1 + BIFACIAL.boost : 1);
export const FLIPPABLE = new Set(['restroom', 'mailroom', 'recycling', 'housekeeping', 'substation', 'pump', 'telecom', 'solar', 'battery']);
// Telecom server racks: 2 at first, a 3rd after the first upgrade, a 4th after the third.
export const telecomRackCount = (e) => { const u = e.upgrades ?? (e.upgraded ? 1 : 0); return u >= 3 ? 4 : u >= 1 ? 3 : 2; };
export const UTILITY_UPGRADE = { costRate: 0.24, capStep: 0.5, max: 4, kinds: new Set(['substation', 'pump', 'telecom']) };
export const utilLevel = (e) => e.upgrades ?? (e.upgraded ? 1 : 0);
export const utilMult = (e) => 1 + UTILITY_UPGRADE.capStep * utilLevel(e);

// Shuttle Stop upgrade level (0–5); stops upgraded once in older saves count as level 1.
export const shuttleLevel = (e) => e.upgrades ?? (e.upgraded ? 1 : 0);
// Parking demand cut at a level: 15%, compounding by another 15% of what's left per upgrade (15%, 28%, 39%… 62%).
export const shuttleCutAt = (lv) => 1 - Math.pow(1 - ROOMS.shuttle.parkCut, lv + 1);

// Reception: each receptionist checks in guests for up to 40 hotel rooms a night.
export const RECEPTION = { perNight: 40 };

// Mail: each Mailroom & Shipping serves 20 units, +20 per upgrade (up to 5).
export const MAIL = { base: 20, perUpgrade: 20, penalty: 20, upgradeCost: 10000 };
export const needsMail = (e) => ['office', 'residential'].includes(ROOMS[e.type]?.kind) && !!e.leased;

// Maintenance: every rented unit (offices, homes, data centers, hotel rooms) needs a visit once every 7 days.
export const MAINTENANCE = { everyDays: 7, perDay: 10, start: 8, end: 18, graceDays: 2 };
export const needsMaintenance = (e) => ['office', 'residential', 'datacenter', 'hotel'].includes(ROOMS[e.type]?.kind) && (!!e.leased || ROOMS[e.type].kind === 'hotel');

export const WATER_KINDS = new Set(['residential', 'hotel', 'housekeeping', 'restroom']);
// Rooms that need the building data network (a Telecom Room).
export const needsData = (type) => !!ROOMS[type]?.data;
export const needsWater = (type) => WATER_KINDS.has(ROOMS[type]?.kind) || ROOMS[type]?.group === 'restaurant' || type === 'restaurant';

// Parking spaces each room needs: offices 1, Office Suite LG and Co-work Hubs 2, restaurants 2, every occupied home and hotel room 1, cafés none.
export const parkSpacesOf = (type) => ROOMS[type]?.parkSpaces ?? (ROOMS[type]?.group === 'restaurant' ? 2 : ['residential', 'hotel'].includes(ROOMS[type]?.kind) ? 1 : 0);

export const STALL_W = 3;            // parking stall width in units (square: 24 px wide × 24 px tall)
export const stallsOf = (e) => Math.floor(e.w / STALL_W);
export const isLobbyType = (t) => ROOMS[t]?.kind === 'lobby';
// Lobbies and floor panels are open circulation space: shafts may be built straight through them.
export const isCarvable = (t) => ROOMS[t]?.kind === 'lobby' || ROOMS[t]?.kind === 'floor';
export const DECOR_RANGE = 20;   // units either side of a decorative floor panel
export const DECOR_BONUS = 6;    // satisfaction for rooms in range (and +15% trade for shops)

export const COMMERCE_GROUPS = ['cafe', 'shop', 'restaurant', 'bar'];
// Every shop, café and restaurant serves at most 8 customers per unit of width a day. When a category sells
// out and sims are still asking for it, the whole tower loses 5 satisfaction until a day passes with
// demand fully met.
export const COMMERCE = { perTile: 8, penalty: 5, fromTier: { shop: 3 }, salesMult: { cafe: 1.5, restaurant: 1.5, shop: 1.5, bar: 1.65, gamblingden: 1.5 }, labels: { cafe: 'Cafés & Quick Eats', shop: 'Shops', restaurant: 'Restaurants', bar: 'Bars & Gaming' } };
// Street demand: shoppers and diners the city sends each day whether or not the tower has the venues for them.
// Daily total = (base + perPop × population) × Retail demand × metro, split across the three categories and
// spread over each category's busy hours.
export const STREET = { base: 6, perPop: 0.08, metro: 1.5, split: { cafe: 0.4, shop: 0.25, restaurant: 0.2, bar: 0.15 } };
export function streetWeight(group, h) {
  if (group === 'cafe') return h >= 7 && h < 10 ? 0.6 : h >= 11 && h < 14 ? 1 : h >= 14 && h < 18 ? 0.4 : h >= 18 && h < 21 ? 0.3 : 0;
  if (group === 'shop') return h >= 16 && h < 19 ? 1 : h >= 10 && h < 20 ? 0.5 : 0;
  if (group === 'bar') return h >= 19 ? 1 : h >= 16 ? 0.4 : 0;   // bars: after work, busiest late
  return h >= 18 && h < 22 ? 1 : h >= 11 && h < 14 ? 0.5 : 0;   // restaurants: dinner, and a lighter lunch
}
// Hospitality demand starts at zero and builds 1/8 at a time with what the tower offers visitors
// (capped at 8/8). Each test takes the set of room types built (undamaged) and the tier.
export const HOTEL_DRAWS = [
  ['A café or quick eats', (b) => b.group.has('cafe')],
  ['A shop', (b) => b.group.has('shop')],
  ['A restaurant', (b) => b.group.has('restaurant')],
  ['An office', (b) => b.kind.has('office')],
  ['Parking, a shuttle stop or the metro', (b) => b.type.has('ramp') || b.type.has('shuttle') || b.type.has('metro')],
  ['A conference room or event hall', (b) => b.type.has('conference') || b.type.has('eventhall')],
  ['A meeting room', (b) => b.type.has('meeting')],
  ['A ballroom', (b) => b.type.has('ballroom')],
  ['Tier 3 reached', (b, tier) => tier >= 3],
];
export const dailyCapOf = (e) => (ROOMS[e.type]?.kind === 'commercial' && !ROOMS[e.type].landmark ? ROOMS[e.type].w * COMMERCE.perTile : Infinity);
export const soldOut = (e) => (e.servedToday || 0) >= dailyCapOf(e);
export const groupOf = (type) => ROOMS[type]?.group || type;
// The build-menu style group: usually the same as `group`, but a room can sit in another group's menu
// (the Gambling Den shows under Bars & Gaming) while behaving as its own thing.
export const menuGroupOf = (d) => d?.menuGroup || d?.group;

export const LEASABLE = new Set(['office', 'residential', 'datacenter']);
// Skill points: 1 per $1,000 earned, 1 per hour with satisfaction above 75%, 1 per rentable space placed,
// and 1 the first time each space is leased, sold or occupied.
export const POINTS = { perDollars: 1000, satAbove: 75, satHigh: 80, satTiers: [[90, 4], [85, 3], [80, 2], [75, 1]] };   // points an hour: above 75% 1, 80% 2, 85% 3, 90% 4
export const satPointsPerHour = (sat) => (POINTS.satTiers.find(([above]) => sat > above) || [0, 0])[1];
export const RENTABLE_KINDS = new Set(['office', 'residential', 'datacenter', 'hotel']);
// Build-menu sections that only open once the tower reaches Tier 2.
export const TIER2_CATEGORIES = new Set(['Residences', 'Landmark']);
