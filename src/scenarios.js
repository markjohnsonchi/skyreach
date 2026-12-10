// Scenario definitions: starting conditions + win objectives.
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

export const SCENARIOS = [
  {
    id: 'climb', name: 'The Climb', tag: 'Campaign',
    desc: 'A standard lot and $1.5M. Grow from a single lobby to a 100-floor Landmark crowned by a Sky Spire.',
    money: 1_500_000, lotWidth: 100, tier: 1,
    goals: [
      { label: 'Reach Tier 5 (Supertall)', progress: (g) => `Tier ${g.tier} / 5`, done: (g) => g.tier >= 5 },
      { label: 'Earn Landmark status', progress: (g) => (g.tier >= 6 ? 'done' : 'build the Sky Spire'), done: (g) => g.tier >= 6 },
    ],
  },
  {
    id: 'netzero', name: 'Net Zero Heights', tag: 'Challenge',
    desc: 'Grid power is capped and pricey. House 600 people and run a whole day on under 10% grid energy.',
    money: 1_500_000, lotWidth: 90, tier: 1, gridCap: 70, priceMult: 2,
    goals: [
      { label: 'Population 600', progress: (g) => `${g.population()} / 600`, done: (g) => g.population() >= 600 },
      { label: 'A full day under 10% grid energy', progress: (g) => `yesterday ${pct(g.gridShareYesterday())}`,
        done: (g) => g.population() >= 600 && g.gridShareYesterday() < 0.1 },
    ],
  },
  {
    id: 'crunch', name: 'Downtown Crunch', tag: 'Challenge',
    desc: 'A 56-unit sliver lot and $900k. Reach 500 people with average elevator waits under 4 minutes.',
    money: 900_000, lotWidth: 56, tier: 1, fixedLot: true,
    goals: [
      { label: 'Population 500', progress: (g) => `${g.population()} / 500`, done: (g) => g.population() >= 500 },
      { label: 'Avg elevator wait < 4 min (yesterday)', progress: (g) => `yesterday ${g.avgWaitYesterday().toFixed(1)} min`,
        done: (g) => g.population() >= 500 && g.stats.yesterday.waitCount > 50 && g.avgWaitYesterday() < 4 },
    ],
  },
  {
    id: 'resort', name: 'Vertical Resort', tag: 'Challenge',
    desc: 'Tourism boom, office slump. Earn $40,000 profit in a single day.',
    money: 1_400_000, lotWidth: 110, tier: 2, market: { office: 0.45, residential: 0.9, hotel: 1.6, retail: 1.4 },
    goals: [
      { label: 'Daily profit of $40,000', progress: (g) => `best ${money(g.bestDayProfit)}`, done: (g) => g.bestDayProfit >= 40000 },
    ],
  },
  {
    id: 'sandbox', name: 'Sandbox', tag: 'Free build',
    desc: '$25M, Tier 5 unlocked, a wide lot. Build whatever you like, Sky Spire included.',
    money: 25_000_000, lotWidth: 160, tier: 5, gridCap: 600,
    goals: [],
  },
];

function pct(v) { return isFinite(v) ? Math.round(v * 100) + '%' : '—'; }

export const scenarioById = (id) => SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
