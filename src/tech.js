// ============================================================================
// Upgrades: turns base stats + a player's research into the stats actually used.
// Part of the simulation: no DOM, no rendering.
// ============================================================================
const TIERS = [{ alloy: 150, data: 30, time: 20 }, { alloy: 300, data: 80, time: 35 }, { alloy: 500, data: 150, time: 50 }];
const DOCTRINE_COST = [50, 110, 180];
const FORGE_DAMAGE = [1, 1.07, 1.14, 1.22];
// faction-wide effects of each doctrine tier
const DOCTRINE = {
  concord: { shield: [1, 1.08, 1.16, 1.25], damage: [1, 1, 1.05, 1.1] },
  dominion: { damage: [1, 1.06, 1.12, 1.18], hull: [1, 1, 1.05, 1.1] },
  corsairs: { speed: [1, 1.06, 1.12, 1.18], damage: [1, 1, 1.05, 1.1] },
};

// every buildable thing with the fields the rules expect
function baseDefs(data) {
  const defs = {};
  const cls = { small: 0, medium: 1, large: 2, structure: 3 };
  for (const [id, d] of Object.entries(data.ships)) defs[id] = { ...d, id, cls: cls[d.size] };
  for (const [id, d] of Object.entries(data.structures)) {
    defs[id] = { ...d, id, cls: 3, structure: true, fighter: false, squad: 1, speed: 0, accel: 0, role: d.kind };
  }
  return defs;
}

// ------------------------------------------------------------ fleet points
// what a squad of a ship costs in a points battle, from its resource cost (balance files do not change it)
const POINTS_RANGE = [500, 50000];
function branchDiscount(sub) {
  return sub==='militia' ? .75 : sub==='vassal' ? .7 : 1;
}
function squadPoints(def,sub) {
  const c = (def && def.cost) || {};
  return Math.max(1, Math.round(((c.alloy || 0) + (c.flux || 0)) * branchDiscount(sub) / 5));
}
// the fleet an unchosen side gets: a share of its points for each class, as squads of each type
// when the unit cap is too small to field them all, every class is scaled down together
function pointsFleet(ids, defs, points, cap = Infinity, sub) {
  const share = [0.18, 0.14, 0.2, 0.23, 0.25];
  const squads = [];
  let ships = 0;
  for (let i = 0; i < 5; i++) {
    squads[i] = Math.floor((points * share[i]) / squadPoints(defs[ids[i]],sub));
    ships += squads[i] * defs[ids[i]].squad;
  }
  const k = Math.min(1, cap / Math.max(1, ships));
  const out = {};
  for (let i = 0; i < 5; i++) {
    const n = k < 1 ? Math.max(squads[i] > 0 ? 1 : 0, Math.floor(squads[i] * k)) : squads[i];
    if (n > 0) out[ids[i]] = n;
  }
  return out;
}

// ------------------------------------------------------------ balance files
// percentages from a balance file (100 = unchanged): for everyone, per faction, per unit
const BALANCE_STATS = ['hull', 'armor', 'shield', 'damage', 'range', 'speed', 'cost', 'buildTime'];
function cleanBalance(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const block = (b) => {
    const out = {};
    for (const k of BALANCE_STATS) if (b && Number.isFinite(b[k]) && b[k] !== 100) out[k] = Math.max(10, Math.min(1000, b[k]));
    return out;
  };
  const group = (g) => {
    const out = {};
    for (const [id, b] of Object.entries(g || {}).slice(0, 200)) {
      const clean = block(b);
      if (/^[a-z0-9_]{1,24}$/i.test(id) && id !== '__proto__' && Object.keys(clean).length) out[id] = clean;
    }
    return out;
  };
  const clean = { all: block(raw.all), factions: group(raw.factions), units: group(raw.units) };
  return Object.keys(clean.all).length || Object.keys(clean.factions).length || Object.keys(clean.units).length ? clean : null;
}
function balanceFactor(balance, faction, id, stat) {
  let m = 1;
  for (const b of [balance.all, Object.hasOwn(balance.factions, faction) && balance.factions[faction], Object.hasOwn(balance.units, id) && balance.units[id]]) {
    if (b && b[stat] !== undefined) m *= b[stat] / 100;
  }
  return m;
}
function applyBalance(def, balance, faction) {
  const f = (stat) => balanceFactor(balance, faction, def.id, stat);
  for (const k of ['hull', 'armor', 'shield', 'speed', 'buildTime']) def[k] *= f(k);
  for (const g of def.guns) g.w.damage *= f('damage'), g.w.range *= f('range');
  if (def.cost) def.cost = { ...def.cost, alloy: Math.round(def.cost.alloy * f('cost')), flux: Math.round(def.cost.flux * f('cost')) };
}

// stats of one unit type for one player. `levels` is that player's research,
// `has` says which tech buildings they currently own.
// a faction's sub-faction (falls back to the first), and the ships a player of it can build
const subOf = (data, faction, sub) => data.factions[faction].subs[sub] || Object.values(data.factions[faction].subs)[0];
const subKey = (data, faction, sub) => (Object.hasOwn(data.factions[faction].subs, sub) ? sub : Object.keys(data.factions[faction].subs)[0]);
const rosterOf = (data, faction, sub) => [...data.factions[faction].units, subOf(data, faction, sub).unit];

function effectiveDef(data, base, faction, levels, has, sub) {
  const def = { ...base, cost: base.cost && { ...base.cost }, aura: base.aura && { ...base.aura }, flags: {}, level: levels[base.id] || 0 };
  def.buildSpeed = 1; def.researchSpeed = 1;
  for (const system of base.systems || []) def.flags[system] = true;
  const guns = base.weapons.map((m) => {
    const w = data.weapons[`${m.weapon}_${faction}`] || data.weapons[m.weapon];
    return { at: m.at, reach:m.reach, muzzles:m.muzzles, w: { ...w, vs: w.vs || [1, 1, 1, 1], effects: { ...(w.effects || {}) } } };
  });

  for (const tier of (data.upgrades[base.id] || []).slice(0, def.level)) {
    for (const [k, v] of Object.entries(tier.stats || {})) if (def[k] !== undefined) def[k] *= v;
    for (const [k, v] of Object.entries(tier.add || {})) def[k] += v;
    for (const [k, v] of Object.entries(tier.aura || {})) if (def.aura) def.aura[k] *= v;
    for (const g of guns) {
      if (tier.only && g.w.type !== tier.only) continue;
      for (const [k, v] of Object.entries(tier.weapon || {})) if (g.w[k] !== undefined) g.w[k] *= v;
      for (const [k, v] of Object.entries(tier.weaponAdd || {})) g.w[k] = (g.w[k] || 1) + v;
    }
    if (tier.costScale) def.cost = { ...def.cost, alloy: Math.round(def.cost.alloy * tier.costScale), flux: Math.round(def.cost.flux * tier.costScale) };
    for (const f of tier.flags || []) def.flags[f] = true;
  }

  const forge = has.forge ? levels.forge || 0 : 0, bay = has.bay ? levels.bay || 0 : 0;
  const doctrine = DOCTRINE[faction] || {}, rank = levels[`doctrine_${faction}`] || 0;
  const damage = FORGE_DAMAGE[forge] * (doctrine.damage ? doctrine.damage[rank] : 1);
  for (const g of guns) {
    g.w.damage *= damage;
    if (def.flags.pierce) g.w.effects.pierce = true;
    if (def.flags.through) g.w.through = true;
  }
  if (!def.structure) {
    if (bay >= 1) def.hull *= 1.1, def.armor *= 1.1;
    if (bay >= 2) def.shield *= 1.12;
    if (bay >= 3) def.flags.repair = true;
    if (doctrine.hull) def.hull *= doctrine.hull[rank];
    if (doctrine.shield) def.shield *= doctrine.shield[rank];
    if (doctrine.speed) def.speed *= doctrine.speed[rank];
  }
  // what the sub-faction always does
  if (sub === 'redjaw') for (const g of guns) g.w.vs = g.w.vs.map((v, i) => (i === 3 ? v * 1.25 : v));
  if (sub === 'blight') for (const g of guns) g.w.effects.burn = Math.max(g.w.effects.burn || 0, 2.5);
  if (sub === 'nullcourt') for (const g of guns) g.w.effects.drain = 1.25;
  if (sub === 'starwatch') {
    for (const g of guns) g.w.range *= 1.06;
    def.sight *= 1.25;
  }
  if (!def.structure) {
    if (base.faction === 'alien' && def.size === 'small') def.stealth = true;
    if (sub === 'line') {
      def.armor *= 1.2;
      for (const g of guns) g.w.damage *= 1.1;
    }
    if (sub === 'ops' || sub === 'silent') def.flags.lurk = true;
    if (sub === 'silent') def.flags.quickCloak = true;
    if (sub === 'engineers') def.flags.repair = true;
    if (sub === 'artisans') { def.shield *= 1.15; def.flags.mend = true; }
    if (sub === 'zealot') for (const g of guns) if (g.w.type === 'beam') g.w.damage *= 1.25;
    if (sub === 'militia' || sub === 'vassal') {
      const k = branchDiscount(sub);
      for (const key of ['alloy','flux']) def.cost[key] = Math.round(def.cost[key]*k);
      if (sub === 'militia') def.hull *= 0.85;
      else def.shield *= 0.75;
    }
    if (sub === 'aegis') def.shield *= 1.15;
    if (sub === 'verdant') def.flags.mend = true;
    if (sub === 'ghost') def.flags.lurk = true;
    // evens out sub-factions whose passive is worth more than another's
    const tough = (sub && data.factions[faction].subs[sub][data.fleet ? 'fleetDurability' : 'durability']) || 1;
    def.hull *= tough; def.armor *= tough; def.shield *= tough;
  }
  def.guns = guns;
  if (data.balance) applyBalance(def, data.balance, faction);
  return def;
}
