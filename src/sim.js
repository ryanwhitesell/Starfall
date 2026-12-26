// ============================================================================
// Simulation: game rules only. Fixed 30 Hz step, no DOM, no rendering.
// Same data + same setup + same commands => same result on every machine,
// which is what lets online players share only their commands.
//
// setup = { mode: 'war'|'fleet', map, seed, cap, fleetSize, custom: {ships, weapons},
//           players: [{ faction, sub, team, control: 'human'|'ai'|'net', level }] }
// ============================================================================
const TAU = Math.PI * 2;
const DT = 1 / 30;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
const makeRng = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// damage type vs. layer: [shield, armour, hull]
const DAMAGE_TABLE = {
  kinetic: [0.7, 1.0, 1.3],
  thermal: [1.0, 1.3, 1.0],
  plasma: [1.25, 1.0, 0.95],
  explosive: [0.7, 1.3, 1.3],
  ion: [1.75, 0.7, 0.7],
};
// repairs, ordered by the player: a share of a thing's health comes back each second, for alloy
// selling a finished building returns this share of what it cost; headquarters cannot be sold
const SELL = 0.5;
const REPAIR = { rate: 0.035, share: 0.3, base: 0.05, quiet: 3 };
const STRIKE = { flux: 200, cooldown: 90, delay: 2.5, radius: 34, damage: 900, damageType: 'thermal', vs: [1, 1, 1, 0.8] };
// large ships are not launched by the yard: they wait in hyperspace until their owner drops them in
const WARP = { delay: 2.5, keepOut: 150, charge: 1.5 };
const CELL = 40;
const FX_BUDGET = 240;   // most cosmetic events reported per step
const DETECT = 30;       // how close an enemy must be to see through a cloak
const RAM = { damageType: 'kinetic' };

// match rules chosen on the setup screen: [least, most, standard]. `bonus` is one percentage per player.
const RULES = { alloy: [0, 20000, 600], flux: [0, 10000, 150], data: [0, 5000, 0], income: [25, 400, 100], richness: [25, 400, 100], build: [50, 400, 100], research: [50, 400, 100], squads: [1, 6, 1], tier: [0, 3, 0], allies: [0, 1, 1], short: [0, 1, 0] };
function cleanRules(raw) {
  const out = {};
  for (const [key, [lo, hi, def]] of Object.entries(RULES)) {
    const v = raw && Number.isFinite(raw[key]) ? raw[key] : def;
    out[key] = clamp(Math.floor(v), lo, hi);
  }
  out.bonus = Array.from({ length: 8 }, (_, i) => (Array.isArray(raw?.bonus) && Number.isFinite(raw.bonus[i]) ? clamp(Math.round(raw.bonus[i]), 50, 200) : 100));
  return out;
}

function createSim(data, setup) {
  const custom = setup.custom
    ? { ...data, ships: { ...data.ships, ...setup.custom.ships }, weapons: { ...data.weapons, ...setup.custom.weapons } }
    : data;
  // fleet battles are one head-on clash, so sub-factions need their own balance there
  const content = { ...custom, fleet: setup.mode === 'fleet', balance: cleanBalance(setup.balance) };
  // a fleet battle can start with every ship already upgraded
  const rules = cleanRules(setup.rules);
  const tier = setup.mode === 'fleet' ? (Number.isFinite(setup.tier) ? Math.max(0, Math.min(3, Math.floor(setup.tier))) : 0) : rules.tier;
  const BASE = baseDefs(content);
  const maxRadius = Math.max(...Object.values(BASE).map(d => d.radius || 0));
  const war = setup.mode !== 'fleet';
  const map = setup.map;
  const cap = setup.cap || 100;
  const sim = {
    mode: setup.mode || 'war', setup, data: content, ships: [], shots: [], beams: [], zones: [], wrecks: [], strikes: [], warps: [], walls: [], fields: [], events: [],
    time: 0, tick: 0, size: map.size, squads: new Map(), byId: new Map(), winner: -1, cap,
    nodes: (war ? map.nodes : []).map((n, i) => { const amount = (n.amount * rules.richness) / 100; return { ...n, id: i, amount, max: amount, owner: 0 }; }),
    players: setup.players.map((p, i) => ({
      id: i, faction: p.faction, sub: subKey(content, p.faction, p.sub), roster: rosterOf(content, p.faction, p.sub), abilityReady: 40, side: p.team, control: p.control, level: p.level || 'normal', alive: p.control !== 'closed',
      alloy: war ? Math.round((rules.alloy * rules.bonus[i]) / 100) : 0, flux: war ? Math.round((rules.flux * rules.bonus[i]) / 100) : 0, data: war ? Math.round((rules.data * rules.bonus[i]) / 100) : 0, alloyRate: 0, fluxRate: 0, dataRate: 0,
      supply: 0, draw: 0, power: 1, boost: 0, boostReady: 0, strikeReady: 0, income: 1, econ: (rules.income * rules.bonus[i]) / 10000, lastAlert: -9,
      points: setup.mode === 'fleet' && Number.isFinite(p.points) ? clamp(Math.floor(p.points), POINTS_RANGE[0], POINTS_RANGE[1]) : null,
      units: 0, queued: 0, kills: 0, lost: 0, levels: tier ? Object.fromEntries(Object.keys(content.ships).map((id) => [id, tier])) : {}, projects: [], has: {}, defs: {}, reserve: [],
    })),
  };
  const P = sim.players;
  const useFields = war || P.some(p=>p.faction==='human' || p.faction==='alien');
  const waves = setup.waves, defense = waves?.variant === 'defense', assembly = waves?.variant === 'assembly';
  if (waves) {
    sim.wave = { ...waves, index: 0, period: Math.round(waves.seconds / DT), done: false };
    P.forEach((pl,p) => {
      pl.invader = defense && pl.control === 'ai';
      const start = map.starts[p], heading = datan2(-start.z,-start.x);
      const offset = war && !pl.invader ? 85 : 0;
      pl.drop = { x:start.x+dcos(heading)*offset, z:start.z+dsin(heading)*offset };
      pl.batch = [];
      pl.spent = 0;
    });
  }
  const buildK = rules.build / 100, researchK = rules.research / 100, allyBuild = rules.allies === 1, shortGame = rules.short === 1;
  const rnd = makeRng(setup.seed ?? map.seed ?? 1);
  let nextId = 1, nextSquad = 1, fxLeft = FX_BUDGET;

  // ---------------------------------------------------------------- spatial grid
  const HALF = map.size + 80;
  const GW = Math.ceil((HALF * 2) / CELL);
  const cells = Array.from({ length: GW * GW }, () => []);
  // the same ships again, fighters apart from larger craft, for keeping ships of a kind off each other
  const kinds = [0, 1].map(() => Array.from({ length: GW * GW }, () => []));
  const masks = new Int32Array(GW * GW);
  let used = [];
  const cellAt = (v) => clamp(((v + HALF) / CELL) | 0, 0, GW - 1);

  function rebuildGrid() {
    for (let i = 0; i < used.length; i++) { const k = used[i]; cells[k].length = kinds[0][k].length = kinds[1][k].length = 0; masks[k] = 0; }
    used.length = 0;
    for (const s of sim.ships) {
      const k = cellAt(s.z) * GW + cellAt(s.x);
      const list = cells[k];
      if (!list.length) used.push(k);
      list.push(s);
      if (s.def.kind !== 'gate') kinds[s.def.fighter ? 1 : 0][k].push(s);   // ships pass through a ring
      masks[k] |= 1 << s.side;
    }
  }

  // every ship within reach cells; `skip` leaves out cells holding only that side
  function near(x, z, r, fn, skip = 0) {
    const x0 = cellAt(x - r), x1 = cellAt(x + r), z0 = cellAt(z - r), z1 = cellAt(z + r);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = cz * GW + cx;
        if (!(masks[k] & ~skip)) continue;
        const list = cells[k];
        for (let i = 0; i < list.length; i++) fn(list[i]);
      }
    }
  }

  // ---------------------------------------------------------------- tech
  const defOf = (p, type) => (P[p].defs[type] ||= effectiveDef(content, BASE[type], P[p].faction, P[p].levels, P[p].has, P[p].sub));
  sim.def = defOf;
  sim.base = BASE;

  function refreshTech(p) {
    P[p].defs = {};
    for (const s of sim.ships) {
      if (s.p !== p) continue;
      const old = s.def, def = defOf(p, s.type);
      s.hull *= def.hull / old.hull; s.armor *= def.armor / (old.armor || 1); s.shield *= def.shield / (old.shield || 1);
      s.def = def;
      s.guns.forEach((g, i) => (g.w = def.guns[i].w));
    }
  }

  // ---------------------------------------------------------------- creation
  // the one place a gun's state is made: new ships and captured ones start with the same fields
  const mountGun = (g, cd) => ({ w: g.w, at: g.at, reach: g.reach, muzzles: g.muzzles, hot: g.muzzles?.map(() => ({ time: -99, barrel: 0, aim: 0 })), next: 0, cd, burst: 0, gap: 0, target: 0 });
  function addSquad(p, type, x, z, heading, count, temporary) {
    const def = defOf(p, type);
    const squad = { id: nextSquad++, p, type, members: [] };
    sim.squads.set(squad.id, squad);
    const c = dcos(heading), s = dsin(heading);
    const n = count || def.squad;
    for (let i = 0; i < n; i++) {
      // wedge formation; a single ship sits on the point itself
      const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      const gap = def.radius * 2.6;
      const fx = n === 1 ? 0 : -row * gap + gap * 1.5, fz = n === 1 ? 0 : (i ? side * row * gap : 0);
      const sx = x + fx * c - fz * s, sz = z + fx * s + fz * c;
      const height = (rnd() - 0.5) * (def.fighter ? 7 : 3);
      const ship = {
        id: nextId++, p, side: P[p].side, type, def, squad: squad.id, alive: true,
        x: sx, z: sz, y: def.structure ? -5 : def.role === 'capital' ? -2 : height, heading,
        progress: 1, queue: null, work: 0, work2: 0, rallyX: null, rallyZ: 0, node: null, wreck: null,
        px: sx, pz: sz, ph: heading, speed: 0, bank: 0, pbank: 0,
        hull: def.hull, armor: def.armor, shield: def.shield,
        offX: fx, offZ: fz,
        order: { kind: 'idle', x: sx, z: sz, target: 0 },
        target: 0, scan: rnd() * 0.4, breakTime: 0, breakDir: rnd() < 0.5 ? -1 : 1,
        lastHit: -99, repairing: false, shieldFlash: 0, shieldDX: 0, shieldDZ: 0,
        cloak: false, cloakTime: 0, fired: -99, spotted: -99, group: false, frenzy: 0, weak: 0, marked: 0, jamAt: 0, ramCd: 0, stood: false, life: 0, temporary: !!temporary,
        burn: 0, burnTime: 0, burnBy: -1, slow: 0, slowTime: 0, shred: 0, stun: 0, pulse: rnd() * 6,
        guns: def.guns.map((g) => mountGun(g, 0.4 + rnd())),
      };
      if (def.produces || def.kind === 'production') ship.queue = [];
      sim.ships.push(ship);
      sim.byId.set(ship.id, ship);
      squad.members.push(ship.id);
      if (!def.structure && !temporary) P[p].units++;
    }
    return squad;
  }

  const facing = (p) => datan2(-(map.starts[p].z || 0), -(map.starts[p].x || 0));
  sim.facing = facing;
  const only = (squad) => sim.byId.get(squad.members[0]);
  const claimNode = (s) => {
    if (!s.def.extracts) return;
    const node = sim.nodes.find((n) => !n.owner && n.kind === s.def.extracts && dlen(n.x - s.x, n.z - s.z) < 1);
    if (node) { node.owner = s.id; s.node = node; }
  };

  // a mixed battle group of about `size` ships, for fleet battles
  // the ships the player chose, as [type, squads, most ships of that type]; null for the standard mix
  function chosenFleet(p) {
    // in a points battle the side may spend its points and no more; a side that chose nothing gets the standard mix for them
    const budget = P[p].points;
    const own = Object.keys(content.ships).filter((id) => content.ships[id].custom && content.ships[id].faction === P[p].faction).sort();
    const all = [...P[p].roster, ...own];
    const capital = (id) => content.ships[id].role === 'capital';
    const build = (pick) => {
      const plan = [];
      let left = budget;
      for (const id of [...all.filter(capital), ...all.filter((id) => !capital(id))]) {
        let squads = Object.hasOwn(pick, id) && Number.isFinite(pick[id]) ? Math.min(500, Math.floor(pick[id])) : 0;
        if (budget !== null) { const each = squadPoints(BASE[id],P[p].sub); squads = Math.min(squads, Math.floor(left / each)); left -= Math.max(0, squads) * each; }
        if (squads < 1) continue;
        const def = defOf(p, id), per = def.role === 'capital' ? 80 : def.per;
        plan.push([id, squads, per ? Math.max(1, Math.floor(cap / per)) : Infinity]);
      }
      return plan.length ? plan : null;
    };
    const pick = setup.players[p].fleet;
    if (budget === null) return pick ? build(pick) : null;
    return (pick && build(pick)) || build(pointsFleet(P[p].roster, BASE, budget, cap,P[p].sub));
  }
  function fleet(p, size) {
    const ids = P[p].roster;
    const start = map.starts[p], heading = facing(p);
    const c = dcos(heading), s = dsin(heading);
    let plan = chosenFleet(p);
    if (!plan) {
      plan = [];
      const share = [0.46, 0.18, 0.2, 0.13];
      const capitals = Math.max(1, Math.round(size / 110));
      plan.push([ids[4], capitals]);
      for (let role = 0; role < 4; role++) {
        const squad = defOf(p, ids[role]).squad;
        plan.push([ids[role], Math.max(1, Math.round((size * share[role]) / squad))]);
      }
      if (size >= 100) plan.push([ids[5], 1]);
    }
    let left = Math.min(size, cap), slot = 0;
    const perRow = Math.ceil(Math.sqrt(size / 4)) + 2;
    for (const [type, squads, most = Infinity] of plan) {
      let have = 0;
      for (let i = 0; i < squads && left > 0 && have < most; i++) {
        const def = defOf(p, type);
        const n = Math.min(def.squad, left, most - have);
        have += n;
        const row = Math.floor(slot / perRow), col = slot % perRow;
        const fx = -row * 34, fz = (col - (perRow - 1) / 2) * 34;
        slot += def.role === 'capital' ? 2 : 1;
        addSquad(p, type, start.x * 0.82 + fx * c - fz * s, start.z * 0.82 + fx * s + fz * c, heading, n);
        left -= n;
      }
    }
  }

  sim.spawn = (p, type, x, z, heading) => addSquad(p, type, x, z, heading, 1);
  P.forEach((pl, p) => {
    if (!pl.alive || setup.mode === 'range') return;
    if (assembly || pl.invader) return;
    if (!war) return fleet(p, setup.fleetSize || cap);
    const at = map.starts[p], heading = facing(p);
    addSquad(p, 'nexus', at.x, at.z, heading);
    // the first squad stands in front of the base; any more line up beside it
    for (let i = 0; i < rules.squads; i++) {
      const side = i % 2 ? 1 : -1, off = i ? Math.ceil(i / 2) * 36 * side : 0;
      addSquad(p, content.factions[pl.faction].units[0], at.x + dcos(heading) * 55 - dsin(heading) * off, at.z + dsin(heading) * 55 + dcos(heading) * off, heading);
    }
  });

  const get = (id) => { const s = sim.byId.get(id); return s && s.alive ? s : null; };

  // ---------------------------------------------------------------- targeting
  // nearest enemy worth shooting, searching outwards ring by ring
  function findTarget(s, range, w, except) {
    let best = null, bestScore = Infinity, seen = 0;
    const side = s.side, keep = 1 << side;
    const cx = cellAt(s.x), cz = cellAt(s.z);
    const rings = Math.ceil((range + maxRadius) / CELL);
    for (let r = 0; r <= rings; r++) {
      for (let dz = -r; dz <= r; dz++) {
        const z = cz + dz;
        if (z < 0 || z >= GW) continue;
        const step = dz === -r || dz === r ? 1 : r * 2 || 1;
        for (let dx = -r; dx <= r; dx += step) {
          const x = cx + dx;
          if (x < 0 || x >= GW) continue;
          const k = z * GW + x;
          if (!(masks[k] & ~keep)) continue;
          const list = cells[k];
          for (let i = 0; i < list.length; i++) {
            const o = list[i];
            if (o.side === side || !o.alive || o.id === except) continue;
            const ox = o.x - s.x, oz = o.z - s.z, d = Math.sqrt(ox * ox + oz * oz);
            if (d > range + o.def.radius) continue;
            if (o.cloak) { if (d > DETECT + o.def.radius) continue; o.spotted = sim.time; }
            seen++;
            // prefer what this weapon is good against
            const score = (d + 20) / (0.35 + (w ? w.vs[o.def.cls] : 1)) * (o.def.structure && !o.def.weapons.length ? 1.8 : 1);
            if (score < bestScore) { bestScore = score; best = o; }
          }
        }
      }
      if (best && (seen > 40 || r >= 2)) break;
    }
    return best;
  }

  // ---------------------------------------------------------------- damage
  function damage(ship, amount, weapon, fromX, fromZ, x, y, z, by, quiet) {
    if (!ship.alive) return;
    const mult = DAMAGE_TABLE[weapon.damageType] || DAMAGE_TABLE.thermal;
    const effects = weapon.effects;
    let left = amount * (weapon.vs ? weapon.vs[ship.def.cls] : 1) * (ship.marked > 0 ? 1.3 : 1), layer = 'hull';
    ship.lastHit = sim.time;
    if (ship.shield > 0) {
      const vsShield = mult[0] * ((effects && effects.drain) || 1);
      const dealt = left * vsShield;
      if (dealt <= ship.shield) { ship.shield -= dealt; left = 0; } else { left -= ship.shield / vsShield; ship.shield = 0; }
      layer = 'shield';
      const d = dlen(fromX - ship.x, fromZ - ship.z) || 1;
      ship.shieldFlash = 1; ship.shieldDX = (fromX - ship.x) / d; ship.shieldDZ = (fromZ - ship.z) / d;
    }
    if (left > 0 && effects && effects.pierce) { ship.hull -= left * 0.5 * mult[2]; left *= 0.5; }
    if (left > 0 && ship.armor > 0) {
      const m = mult[1] * (1 + ship.shred);
      const dealt = left * m;
      if (dealt <= ship.armor) { ship.armor -= dealt; left = 0; } else { left -= ship.armor / m; ship.armor = 0; }
      layer = 'armor';
    }
    if (left > 0) { ship.hull -= left * mult[2]; layer = 'hull'; }
    if (effects) {
      if (effects.armorShred) ship.shred = Math.max(ship.shred, effects.armorShred);
      if (effects.slow) { ship.slow = effects.slow; ship.slowTime = 1.5; }
      if (effects.burn && layer !== 'shield') { ship.burn = effects.burn; ship.burnTime = 4; ship.burnBy = by; }
      if (effects.jam && sim.time >= ship.jamAt) { ship.stun = Math.max(ship.stun, effects.jam); ship.jamAt = sim.time + 2.5; }
    }
    if (!quiet && fxLeft > 0) { fxLeft--; sim.events.push({ t: 'hit', layer, x, y, z, weapon, big: ship.def.cls > 0 }); }
    if (ship.def.structure) {
      const pl = P[ship.p];
      if (sim.time - pl.lastAlert > 1) { pl.lastAlert = sim.time; sim.events.push({ t: 'alert', p: ship.p, x: ship.x, z: ship.z }); }
      if (pl.has.overcharge && sim.time >= pl.boostReady) { pl.boost = 10; pl.boostReady = sim.time + 60; }
    }
    if (ship.hull <= 0) {
      if (ship.def.flags.lastStand && !ship.stood) { ship.stood = true; ship.hull = ship.def.hull * 0.3; }
      else kill(ship, by);
    }
  }

  // damage every enemy of `side` in a circle, weaker towards the edge
  function blast(by, side, x, z, radius, amount, weapon, skip) {
    near(x, z, radius + maxRadius, (o) => {
      if (!o.alive || o.side === side || o === skip) return;
      const d = dlen(o.x - x, o.z - z) - o.def.radius;
      if (d < radius) damage(o, amount * (1 - 0.6 * Math.max(0, d) / radius), weapon, x, z, o.x, o.y, o.z, by, true);
    }, 1 << side);
  }

  const captors = [];
  function kill(ship, by) {
    if (!ship.alive) return;
    ship.alive = false;
    const def = ship.def, pl = P[ship.p];
    if (ship.node) ship.node.owner = 0;
    if (!def.structure && !ship.temporary) { pl.units--; pl.lost++; }
    if (ship.queue) for (const q of ship.queue) pl.queued -= q.n;
    sim.events.push({ t: 'death', x: ship.x, y: ship.y, z: ship.z, radius: def.radius, p: ship.p, cls: def.cls, heading: ship.heading, speed: ship.speed, kind: def.kind, model: def.structure ? `${def.model}_${P[ship.p].faction}` : def.model });
    const value = def.cost ? def.cost.alloy / def.squad : 200;
    if (by >= 0 && P[by].side !== ship.side) {
      const killer = P[by];
      killer.kills++;
    }
    if (war && !def.structure && !ship.temporary) {
      sim.wrecks.push({ x: ship.x, z: ship.z, alloy: value * 0.3, age: 0, type: def.cls < 2 ? ship.type : null });
      if (sim.wrecks.length > 160) sim.wrecks.shift();
      // salvage pirates sometimes take the ship instead of the scrap
      if (def.cls < 2) {
        for (const c of captors) {
          if (!c.alive || c.side === ship.side || dlen(c.x - ship.x, c.z - ship.z) > c.def.capture) continue;
          const owner = P[c.p];
          if (owner.units + owner.queued >= cap || rnd() > (c.def.flags.heist ? 0.3 : 0.12)) continue;
          const prize = only(addSquad(c.p, ship.type, ship.x, ship.z, ship.heading, 1));
          prize.hull = prize.def.hull * 0.6; prize.shield = 0;
          sim.events.push({ t: 'captured', x: ship.x, y: ship.y, z: ship.z, p: c.p });
          break;
        }
      }
    }
    if (def.flags.explode) {
      sim.events.push({ t: 'burst', x: ship.x, y: ship.y, z: ship.z, radius: 12, p: ship.p });
      blast(ship.p, ship.side, ship.x, ship.z, 12, 20, { damageType: 'explosive' });
    }
  }

  // ---------------------------------------------------------------- economy, construction, research
  const costOf = (def) => def.cost || { alloy: 0, flux: 0 };
  const affords = (p, c, k = 1) => P[p].alloy >= (c.alloy || 0) * k && P[p].flux >= (c.flux || 0) * k && P[p].data >= (c.data || 0) * k;
  const pay = (p, c, k) => {
    const t = P[p];
    t.alloy += (c.alloy || 0) * k; t.flux += (c.flux || 0) * k; t.data += (c.data || 0) * k;
  };
  sim.affords = affords;

  // Shared by the placement check and the construction overlay.
  const supplyRadius = (p,s) => s.progress >= 1 && (s.p === p || (allyBuild && s.side === P[p].side)) ? s.def.buildRange : 0;
  const clearance = (def,s) => s.def.radius + def.radius + 4;
  const fieldClearance = def => def.radius + 16;
  const enemyBuffer = 90, snapRadius = 34;
  sim.buildZones = (p,type) => {
    const def = defOf(p,type), supply = [], blocked = [], fields = [];
    if (def.extracts) {
      for (const n of sim.nodes) {
        if (n.kind !== def.extracts || n.owner) continue;
        const at = sim.placement(p,type,n.x,n.z);
        if (at.ok || at.reason === 'Not enough resources') fields.push({x:n.x,z:n.z,r:snapRadius});
      }
    } else {
      for (const s of sim.ships) {
        if (!s.alive || !s.def.structure) continue;
        const r = supplyRadius(p,s);
        if (r) supply.push({x:s.x,z:s.z,r});
        blocked.push({x:s.x,z:s.z,r:Math.max(clearance(def,s),s.side === P[p].side ? 0 : enemyBuffer)});
      }
      for (const n of sim.nodes) blocked.push({x:n.x,z:n.z,r:fieldClearance(def)});
    }
    return {supply,blocked,fields};
  };

  // where may this structure go? extractors snap to a free resource field
  sim.placement = (p, type, x, z) => {
    let node = null;
    const no = (reason) => ({ ok: false, reason, x, z, node });
    if (!BASE[type] || !BASE[type].structure || type === 'nexus') return no('Cannot be built');
    const def = defOf(p, type), side = P[p].side;
    if (def.extracts) {
      let best = snapRadius;
      for (const n of sim.nodes) {
        const d = dlen(n.x - x, n.z - z);
        if (n.kind === def.extracts && d < best) { best = d; node = n; }
      }
      if (!node) return no(def.extracts === 'alloy' ? 'Needs an asteroid field' : 'Needs a nebula cloud');
      x = node.x; z = node.z;
      if (node.owner) return no('Field already taken');
    }
    if (Math.abs(x) > sim.size || Math.abs(z) > sim.size) return no('Outside the battle area');
    if (def.limit && owned(p, type) >= def.limit) return no(`Limit of ${def.limit} reached`);
    let supplied = false, needs = !def.requires;
    for (const s of sim.ships) {
      if (!s.alive) continue;
      if (s.p === p && s.type === def.requires && s.progress >= 1) needs = true;
      if (!s.def.structure && !def.extracts) continue;
      const d = dlen(s.x - x, s.z - z);
      if (!s.def.structure) {
        if (s.p === p && d < 45) supplied = true;
        continue;
      }
      if (d < supplyRadius(p,s)) supplied = true;
      if (s.side !== side && d < enemyBuffer) return no('Too close to the enemy');
      if (d < clearance(def,s)) return no('Blocked');
    }
    if (!needs) return no(`Needs a ${BASE[def.requires].name}`);
    if (!supplied) return no(def.extracts ? 'Too far: send ships to the field' : 'Too far from your base');
    if (!def.extracts && sim.nodes.some((n) => dlen(n.x - x, n.z - z) < fieldClearance(def))) return no('Blocked by a resource field');
    if (!affords(p, def.cost)) return { ok: false, reason: 'Not enough resources', x, z, node };
    return { ok: true, reason: '', x, z, node };
  };

  function build(cmd) {
    const at = sim.placement(cmd.p, cmd.type, cmd.x, cmd.z);
    if (!at.ok) return;
    const def = defOf(cmd.p, cmd.type);
    pay(cmd.p, def.cost, -1);
    const s = only(addSquad(cmd.p, cmd.type, at.x, at.z, facing(cmd.p)));
    s.progress = 0; s.hull = def.hull * 0.25; s.shield = 0;
    claimNode(s);
    sim.events.push({ t: 'placed', x: at.x, z: at.z, p: cmd.p });
  }

  // how many of a type this player has, alive or on order
  function owned(p, type) {
    let n = 0;
    for (const s of sim.ships) {
      if (s.p !== p) continue;
      if (s.type === type) n++;
      if (s.queue) for (const q of s.queue) if (q.type === type) n += q.n;
    }
    if (waves) for (const r of P[p].batch) if (r.type === type) n += r.n;
    for (const r of P[p].reserve) if (r.type === type) n += r.n;
    for (const w of sim.warps) if (w.p === p && w.type === type) n += w.n;
    return n;
  }
  const limitOf = (def) => {
    const per = def.role === 'capital' ? 80 : def.per;
    return per ? Math.max(1, Math.floor(cap / per)) : Infinity;
  };
  sim.limitOf = limitOf;

  // what a yard would build: {locked: reason or '', n: ships, cost}
  sim.order = (yard, unit) => {
    const def = defOf(yard.p, unit), pl = P[yard.p];
    const list = pl.roster;
    const custom = def.custom && def.faction === pl.faction;
    if ((!list.includes(unit) && !custom) || def.builtAt !== yard.type) return { locked: 'Cannot be built here', n: 0 };
    if (def.role === 'capital' && !yard.def.flags.unlockCapital) return { locked: 'Needs Drydock Mk II', n: 0 };
    if (limitOf(def) < Infinity && owned(yard.p, unit) >= limitOf(def)) return { locked: `Limit of ${limitOf(def)} reached`, n: 0 };
    const free = cap - pl.units - pl.queued;
    if (free <= 0) return { locked: `Unit cap ${cap} reached`, n: 0 };
    const n = Math.min(def.squad, free), k = n / def.squad;
    const c = costOf(def);
    return { locked: '', n, cost: { alloy: Math.round(c.alloy * k), flux: Math.round(c.flux * k) } };
  };
  function produce(yard, unit) {
    if (!BASE[unit] || yard.progress < 1 || !yard.queue || yard.queue.length >= 6) return;
    const o = sim.order(yard, unit);
    if (o.locked || !affords(yard.p, o.cost)) return;
    pay(yard.p, o.cost, -1);
    P[yard.p].queued += o.n;
    yard.queue.push({ type: unit, n: o.n, cost: o.cost });
  }

  const labs = (p) => sim.ships.filter((s) => s.alive && s.p === p && s.type === 'lab' && s.progress >= 1);
  sim.slots = (p) => labs(p).reduce((n, s) => n + (s.def.flags.slot2 ? 2 : 1), 0);
  sim.tierCost = (type, level) => {
    if (type.startsWith('doctrine_')) return { data: DOCTRINE_COST[level], time: 0 };
    const t = TIERS[level], k = [1, 1.2, 1.5, 0.8][BASE[type].cls] * (BASE[type].role === 'capital' ? 1.4 : 1);
    return { alloy: Math.round(t.alloy * k), data: Math.round(t.data * k), time: t.time };
  };
  // the next tier that can be started, or the reason it can't
  sim.nextResearch = (p, type) => {
    const pl = P[p], level = pl.levels[type] || 0;
    if (level >= 3) return { level, reason: 'Complete' };
    const cost = sim.tierCost(type, level);
    if (type.startsWith('doctrine_')) return { level, cost, reason: affords(p, cost) ? '' : 'Not enough resources' };
    const busy = pl.projects.some((q) => q.type === type);
    const slots = sim.slots(p);
    const reason = busy ? 'In progress' : !slots ? 'Needs a Laboratory' : pl.projects.length >= slots ? 'Laboratories busy' : !affords(p, cost) ? 'Not enough resources' : '';
    return { level, cost, reason };
  };
  function research(p, type) {
    if (!content.upgrades[type]) return;
    if (type.startsWith('doctrine_') && type !== `doctrine_${P[p].faction}`) return;
    const next = sim.nextResearch(p, type);
    if (next.reason) return;
    pay(p, next.cost, -1);
    if (!next.cost.time) return finishResearch(p, type, next.level);
    P[p].projects.push({ type, level: next.level, work: 0, time: next.cost.time, cost: next.cost });
  }
  function finishResearch(p, type, level) {
    P[p].levels[type] = level + 1;
    sim.events.push({ t: 'research', p, type, level: level + 1 });
    refreshTech(p);
  }

  function strike(p, x, z) {
    const pl = P[p];
    if (!pl.has.strike || sim.time < pl.strikeReady || pl.flux < STRIKE.flux) return;
    pl.flux -= STRIKE.flux;
    pl.strikeReady = sim.time + STRIKE.cooldown;
    sim.strikes.push({ p, side: pl.side, x, z, time: STRIKE.delay });
    sim.events.push({ t: 'strikeWarn', x, z, p });
  }

  sim.warpsIn = (p, type) => war && P[p].control !== 'ai' &&
    (defOf(p,type).role === 'capital' || (!waves && defOf(p,type).cls === 2 && !defOf(p,type).structure));
  // ships may drop out of light speed anywhere except on top of an enemy base
  sim.warpSpot = (p, x, z, obstacles = sim.ships) => {
    const edge = map.size - 10;
    x = Math.max(-edge, Math.min(edge, x)); z = Math.max(-edge, Math.min(edge, z));
    const near = obstacles.some((s) => s.alive && s.def.structure && s.side !== P[p].side && dlen(s.x - x, s.z - z) < WARP.keepOut);
    return { ok: !near, x, z, reason: near ? 'Too close to an enemy base' : '' };
  };
  function warpin(p, type, x, z) {
    const pl = P[p], i = pl.reserve.findIndex((r) => r.type === type);
    if (i < 0) return;
    const at = sim.warpSpot(p, x, z);
    if (!at.ok) return;
    const [r] = pl.reserve.splice(i, 1);
    if (waves) {
      pl.batch.push({...r, target: {x:at.x,z:at.z}});
      return;
    }
    sim.warps.push({ p, side: pl.side, type, n: r.n, x: at.x, z: at.z, time: WARP.delay });
    sim.events.push({ t: 'warpWarn', x: at.x, z: at.z, p, radius: defOf(p, type).radius });
  }
  function arrive(w) {
    const pl = P[w.p];
    if (!pl.alive) return;
    pl.queued -= w.n;
    const squad = addSquad(w.p, w.type, w.x, w.z, facing(w.p), w.n);
    for (const id of squad.members) {
      const ship = sim.byId.get(id);
      ship.jumpTick = sim.tick;
      for (const g of ship.guns) g.cd += WARP.charge;
    }
    sim.events.push({ t: 'warpIn', x: w.x, z: w.z, p: w.p, radius: defOf(w.p, w.type).radius, heading: facing(w.p) });
  }

  function eliminate(p) {
    P[p].alive = false;
    P[p].reserve = [];
    for (const s of sim.ships) if (s.p === p) kill(s, -1);
    sim.events.push({ t: 'eliminated', p });
  }

  // which tech does each player currently have, and is it powered?
  function survey() {
    const has = P.map(() => ({})), supply = P.map(() => 0), draw = P.map(() => 0), alive = P.map(() => false);
    for (const s of sim.ships) {
      if (!s.def.structure) continue;
      // a short game ends with the headquarters; otherwise every building that is not a defence must fall
      if (shortGame ? s.def.kind === 'nexus' : s.def.kind !== 'defence') alive[s.p] = true;
      if (s.progress < 1) continue;
      has[s.p][s.type] = true;
      for (const f in s.def.flags) has[s.p][f] = true;
      if (s.def.power > 0) supply[s.p] += s.def.power; else draw[s.p] -= s.def.power || 0;
    }
    P.forEach((pl, p) => {
      if (!pl.alive) return;
      if (war && !pl.invader && !alive[p]) return eliminate(p);
      const changed = !!has[p].forge !== !!pl.has.forge || !!has[p].bay !== !!pl.has.bay;
      pl.has = has[p]; pl.supply = supply[p]; pl.draw = draw[p];
      pl.power = draw[p] > supply[p] ? supply[p] / draw[p] : 1;
      if (changed) refreshTech(p);
    });
  }

  function economy() {
    for (const t of P) t.alloyRate = t.fluxRate = t.dataRate = 0;
    const gain = (t, kind, rate) => { t[kind] += rate * DT * t.income * t.econ; t[`${kind}Rate`] += rate * t.income * t.econ; };
    for (const s of sim.ships) {
      if (!s.alive) continue;
      const def = s.def, t = P[s.p];
      if (!def.structure) continue;
      if (s.progress < 1) {
        const step = (DT * buildK) / def.buildTime;
        s.progress = Math.min(1, s.progress + step);
        s.hull = Math.min(def.hull, s.hull + def.hull * 0.75 * step);
        if (s.progress >= 1) sim.events.push({ t: 'ready', x: s.x, z: s.z, p: s.p, radius: def.radius });
        continue;
      }
      if (def.income) { gain(t, 'alloy', def.income.alloy); gain(t, 'flux', def.income.flux); }
      if (def.dataRate) gain(t, 'data', def.dataRate);
      // a trade hub pays the same wherever it stands
      if (def.trade) gain(t, 'alloy', def.trade);
      if (def.tradeFlux) gain(t, 'flux', def.tradeFlux);
      const node = s.node;
      if (node) {
        if (def.flags.regrow) node.amount = Math.min(node.max, node.amount + 1.2 * DT);
        if (node.amount > 0) {
          node.amount = Math.max(0, node.amount - (def.flags.refine ? def.rate / 1.4 : def.rate) * DT);
          gain(t, def.extracts, def.rate);
        }
      }
      if (def.salvage) {
        let best = null, bestD = def.reach;
        for (const w of sim.wrecks) {
          const d = dlen(w.x - s.x, w.z - s.z);
          if (w.alloy > 0 && d < bestD) { best = w; bestD = d; }
        }
        s.wreck = best;
        if (best) {
          const take = Math.min(best.alloy, def.salvage * DT);
          best.alloy -= take;
          gain(t, 'alloy', take / DT);
          if (def.flags.data) gain(t, 'data', (take / DT) * 0.2);
        }
      }
      if (s.queue && s.queue.length) {
        // a parallel queue works on the first two orders at once
        const slots = def.flags.parallel ? Math.min(2, s.queue.length) : 1;
        for (let i = slots - 1; i >= 0; i--) {
          const key = i ? 'work2' : 'work';
          const unit = defOf(s.p, s.queue[i].type);
          s[key] += DT * def.buildSpeed * t.power * buildK;
          if (s[key] < unit.buildTime) continue;
          s[key] = 0;
          if (!i) { s.work = s.work2; s.work2 = 0; }
          const [item] = s.queue.splice(i, 1);
          if (waves && !sim.warpsIn(s.p, item.type)) {
            t.batch.push({type:item.type,n:item.n});
            continue;
          }
          if (sim.warpsIn(s.p, item.type)) {
            // still counts towards the unit cap while it waits
            t.reserve.push({ type: item.type, n: item.n });
            sim.events.push({ t: 'reserve', x: s.x, z: s.z, p: s.p, type: item.type });
            continue;
          }
          t.queued -= item.n;
          const heading = facing(s.p);
          const squad = addSquad(s.p, item.type, s.x + dcos(heading) * def.radius * 0.6, s.z + dsin(heading) * def.radius * 0.6, heading, item.n);
          const rx = s.rallyX ?? s.x + dcos(heading) * (def.radius + 34), rz = s.rallyX === null ? s.z + dsin(heading) * (def.radius + 34) : s.rallyZ;
          command({ kind: 'move', p: s.p, ids: squad.members, x: rx, z: rz });
        }
      }
    }
    P.forEach((t, p) => {
      if (!t.projects.length) return;
      const list = labs(p);
      const speed = list.reduce((v, s) => Math.max(v, s.def.researchSpeed), 0) * t.power * researchK;
      const slots = sim.slots(p);
      for (let i = 0; i < Math.min(slots, t.projects.length); i++) t.projects[i].work += DT * speed;
      const done = t.projects.filter((q) => q.work >= q.time);
      if (!done.length) return;
      t.projects = t.projects.filter((q) => q.work < q.time);
      for (const q of done) finishResearch(p, q.type, q.level);
    });
    if (sim.wrecks.length) {
      for (const w of sim.wrecks) w.age += DT;
      sim.wrecks = sim.wrecks.filter((w) => w.alloy > 0.01 && w.age < 90);
    }
  }

  // alloy per point of health restored
  function repairPrice(def) {
    const alloy = def.cost && def.cost.alloy ? def.cost.alloy : 0;
    return alloy ? (alloy * REPAIR.share) / (def.hull + def.armor) : REPAIR.base;
  }
  // what mending these would cost in all, and how many of them need it
  const sellable = (s, p) => s && s.alive && s.p === p && s.def.structure && s.progress >= 1 && s.def.kind !== 'nexus';
  sim.sellQuote = (ids, p) => {
    const q = { n: 0, alloy: 0, flux: 0, data: 0 };
    for (const id of ids) {
      const s = sim.byId.get(id);
      if (!sellable(s, p)) continue;
      q.n++;
      for (const k of ['alloy', 'flux', 'data']) q[k] += Math.floor((s.def.cost[k] || 0) * SELL);
    }
    return q;
  };
  sim.repairQuote = (ids, p) => {
    let alloy = 0, hurt = 0, going = 0;
    for (const id of ids) {
      const s = get(id);
      if (!s || s.p !== p || s.progress < 1) continue;
      const gap = s.def.hull - s.hull + (s.def.armor - s.armor);
      if (gap > 0.5) { hurt++; alloy += gap * repairPrice(s.def); }
      if (s.repairing) going++;
    }
    return { alloy: Math.round(alloy), hurt, going };
  };

  // ---------------------------------------------------------------- commands
  // every command names its player `p`, and may only move that player's things
  function command(cmd) {
    const p = cmd.p, pl = P[p];
    if (!pl || !pl.alive) return;
    switch (cmd.kind) {
      case 'build': return build(cmd);
      case 'research': return research(p, cmd.type);
      case 'strike': return strike(p, cmd.x, cmd.z);
      case 'dropZone': {
        if (!waves || (assembly && sim.wave.done)) return;
        const spot = sim.warpSpot(p, cmd.x, cmd.z);
        if (spot.ok) pl.drop = {x:spot.x,z:spot.z};
        return;
      }
      case 'waveAdd': return assembly && !sim.wave.done && queueWave(pl,cmd.type,pl.points);
      case 'waveClear':
        if (assembly && !sim.wave.done) { pl.batch.length = 0; pl.spent = pl.queued = 0; }
        return;
      case 'warpin': return warpin(p, cmd.type, cmd.x, cmd.z);
      case 'ability': return war ? castPower(sim, kit, p, cmd.x, cmd.z) : undefined;
      case 'resign': return eliminate(p);
      case 'sell': {
        if (!war) return;
        for (const id of Array.isArray(cmd.ids) ? cmd.ids.slice(0, 100) : []) {
          const s = get(id);
          if (!sellable(s, p)) continue;
          if (s.queue) for (const item of s.queue) pay(p, item.cost, 1);
          pay(p, s.def.cost, SELL);
          kill(s, -1);
        }
        return;
      }
      case 'repair': {
        for (const id of Array.isArray(cmd.ids) ? cmd.ids.slice(0, 700) : []) {
          const s = get(id);
          if (s && s.p === p) s.repairing = cmd.on !== false && s.progress >= 1;
        }
        return;
      }
      case 'unresearch': {
        const i = pl.projects.findIndex((q) => q.type === cmd.type);
        if (i >= 0) pay(p, pl.projects.splice(i, 1)[0].cost, 1);
        return;
      }
      case 'produce': case 'unqueue': case 'cancel': {
        const s = get(cmd.id);
        if (!s || s.p !== p || !s.def.structure) return;
        if (cmd.kind === 'produce') produce(s, cmd.unit);
        else if (cmd.kind === 'unqueue' && s.queue && s.queue.length) {
          const item = s.queue.pop();
          pay(p, item.cost, 1);
          pl.queued -= item.n;
          if (!s.queue.length) s.work = 0;
          if (s.queue.length < 2) s.work2 = 0;
        } else if (cmd.kind === 'cancel' && s.progress < 1) {
          pay(p, s.def.cost, 0.75);
          s.alive = false;
          if (s.node) s.node.owner = 0;
        }
        return;
      }
    }
    let list = [];
    for (const id of cmd.ids) { const s = get(id); if (s && s.p === p) list.push(s); }
    if (cmd.kind === 'rally') {
      for (const s of list) {
        if (s.queue) s.rallyX = cmd.x, s.rallyZ = cmd.z;
        else if (s.def.kind === 'gate') {
          const dx = cmd.x - s.x, dz = cmd.z - s.z, d = dlen(dx, dz);
          if (d < s.def.radius) continue;
          const k = Math.min(1, s.def.throw / d), edge = map.size - 10;
          s.rallyX = clamp(s.x + dx * k, -edge, edge); s.rallyZ = clamp(s.z + dz * k, -edge, edge);
          s.heading = datan2(dz, dx);
        }
      }
      return;
    }
    // buildings can be told what to shoot, but not where to go
    if (cmd.kind !== 'attack') list = list.filter((s) => !s.def.structure);
    if (!list.length) return;
    if (cmd.kind === 'stop') {
      for (const s of list) s.order = { kind: 'idle', x: s.x, z: s.z, target: 0 }, s.target = 0;
      return;
    }
    if (cmd.kind === 'attack') {
      for (const s of list) { s.order = { kind: 'attack', x: s.x, z: s.z, target: cmd.target }; s.target = cmd.target; }
      return;
    }
    // move: keep each squad's formation and set the squads out in ranks
    const squads = new Map();
    let ax = 0, az = 0;
    for (const s of list) {
      ax += s.x; az += s.z;
      let q = squads.get(s.squad);
      if (!q) squads.set(s.squad, (q = []));
      q.push(s);
    }
    ax /= list.length; az /= list.length;
    // sent into a ring: everyone aims for its centre and keeps its place in the formation for the far side
    const ring = cmd.kind === 'move' && cmd.target ? get(cmd.target) : null, through = ring && ring.def.kind === 'gate' && ring.side === P[p].side && ring.progress >= 1 ? ring : null;
    const heading = through ? through.heading : datan2(cmd.z - az, cmd.x - ax);
    const c = dcos(heading), sn = dsin(heading);
    const groups = [...squads.values()].map((members) => ({
      members,
      lateral: -(members[0].x - ax) * sn + (members[0].z - az) * c,
      width: members[0].def.radius * (members.length > 1 ? 4 + members[0].def.squad * 1.6 : 2.4) + 8,
      depth: members[0].def.radius * 2.4 + 18,
    }));
    // big ships lead, small ones follow on the flanks
    groups.sort((a, b) => b.members[0].def.radius - a.members[0].def.radius || a.lateral - b.lateral);
    const perRank = Math.max(4, Math.ceil(Math.sqrt(groups.length * 2)));
    let back = 0;
    for (let start = 0; start < groups.length; start += perRank) {
      const row = groups.slice(start, start + perRank).sort((a, b) => a.lateral - b.lateral);
      const total = row.reduce((a, g) => a + g.width, 0);
      let cursor = -total / 2;
      for (const g of row) {
        const lat = cursor + g.width / 2;
        cursor += g.width;
        for (const s of g.members) {
          const fx = s.offX - back, fz = (s.offZ + lat) || 0, lim = sim.size;
          if (through) { s.order = { kind: 'move', x: through.x, z: through.z, target: 0, gate: through.id, ox: fx * c - fz * sn, oz: fx * sn + fz * c }; s.target = 0; continue; }
          if (cmd.kind === 'move' && (s.type==='phase_leaper' || s.def.faction==='alien' && s.def.size==='small') &&
              (s.blinkAt || 0)<=sim.time && !s.stun) {
            const dx=cmd.x-s.x, dz=cmd.z-s.z, dist=dlen(dx,dz);
            if (dist>24) {
              const k=Math.min(1,(s.type==='phase_leaper'?85:38)/dist);
              s.x=s.px=clamp(s.x+dx*k,-lim,lim);
              s.z=s.pz=clamp(s.z+dz*k,-lim,lim);
              s.blinkAt=sim.time+18;
              s.jumpTick=sim.tick;
              sim.events.push({t:'warpIn',x:s.x,z:s.z,p,radius:s.def.radius,heading:s.heading});
            }
          }
          s.order = { kind: cmd.kind, x: clamp(cmd.x + fx * c - fz * sn, -lim, lim), z: clamp(cmd.z + fx * sn + fz * c, -lim, lim), target: 0 };
          s.target = 0;
        }
      }
      back += row.reduce((a, g) => Math.max(a, g.depth), 0);
    }
  }
  sim.command = command;

  // ---------------------------------------------------------------- movement
  function steer(s, wantHeading, wantSpeed) {
    const def = s.def;
    const diff = wrapAngle(wantHeading - s.heading);
    const maxTurn = def.turn * DT;
    const turn = clamp(diff, -maxTurn, maxTurn);
    s.heading = wrapAngle(s.heading + turn);
    const top = def.speed * (s.slowTime > 0 ? 1 - s.slow : 1);
    if (wantSpeed > top) wantSpeed = top;
    s.speed += clamp(wantSpeed - s.speed, -def.accel * DT, def.accel * DT);
    const lean = clamp(turn / maxTurn || 0, -1, 1) * (def.fighter ? 0.85 : 0.12);
    s.bank += (lean - s.bank) * 0.12;
  }

  function move(s) {
    const def = s.def, order = s.order;
    let target = s.target ? get(s.target) : null;
    if (def.structure) {
      // only the gun head turns
      if (order.kind === 'attack' && !get(order.target)) s.order = { kind: 'idle', x: s.x, z: s.z, target: 0 };
      if (target && def.turn && s.progress >= 1) {
        const diff = wrapAngle(datan2(target.z - s.z, target.x - s.x) - s.heading);
        s.heading = wrapAngle(s.heading + clamp(diff, -def.turn * DT, def.turn * DT));
      }
      return;
    }
    // idle ships don't chase far from where they were left
    if (target && order.kind === 'idle' && Math.abs(s.x - order.x) + Math.abs(s.z - order.z) > 140) { s.target = 0; s.scan = 2.5; target = null; }
    if (order.kind === 'attack' && !get(order.target)) { s.order = { kind: 'idle', x: s.x, z: s.z, target: 0 }; }

    if (target && order.kind !== 'move') {
      const dx = target.x - s.x, dz = target.z - s.z, d = Math.sqrt(dx * dx + dz * dz);
      const bearing = datan2(dz, dx);
      if (def.fighter) {
        // attack runs: close in, peel off, come round again
        const tooClose = 9 + target.def.radius * 1.4;
        if (s.breakTime > 0) {
          s.breakTime -= DT;
          steer(s, bearing + Math.PI + s.breakDir * 0.9, def.speed);
        } else {
          if (d < tooClose) { s.breakTime = 0.7 + rnd() * 0.9; s.breakDir = rnd() < 0.5 ? -1 : 1; }
          steer(s, bearing, def.speed * (d < 30 ? 0.75 : 1));
        }
      } else {
        const reach = (s.guns.length ? s.guns[0].w.range * 0.75 : 60) + target.def.radius * 0.5;
        if (def.ram) steer(s, bearing, d > def.radius + target.def.radius ? def.speed : def.speed * 0.25);
        else steer(s, bearing, d > reach ? def.speed : 0);
      }
      return;
    }

    const dx = order.x - s.x, dz = order.z - s.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > 3) {
      const bearing = datan2(dz, dx);
      const facingIt = Math.max(0.25, dcos(wrapAngle(bearing - s.heading)));
      steer(s, bearing, Math.sqrt(2 * def.accel * 0.6 * d) * facingIt);
    } else {
      steer(s, s.heading, 0);
      if (order.kind !== 'idle') s.order = { kind: 'idle', x: order.x, z: order.z, target: 0 };
    }
  }

  // where a ring sends ships, and whether it may
  sim.gateExit = (g) => sim.warpSpot(g.p, g.rallyX ?? g.x + dcos(g.heading) * 200, g.rallyX === null ? g.z + dsin(g.heading) * 200 : g.rallyZ);
  // anything of its owner's that flies into a ring is thrown; allies only when they were sent there
  function rings() {
    for (const g of sim.ships) {
      if (g.def.kind !== 'gate' || !g.alive || g.progress < 1 || P[g.p].power < 0.5) continue;
      let exit = null;
      const r = g.def.radius * 0.7, count = sim.ships.length;
      for (let i = 0; i < count; i++) {
        const s = sim.ships[i], o = s.order;
        if (s.side !== g.side || s.def.structure || !s.alive || s.stun > 0 || (s.gateAt || 0) > sim.time) continue;
        const dx = s.x - g.x, dz = s.z - g.z;
        if (dx * dx + dz * dz > r * r) continue;
        const sent = o.gate === g.id;
        if (!sent && (s.p !== g.p || !(o.kind === 'move' || (o.kind === 'attackMove' && !s.target)))) continue;
        exit ??= sim.gateExit(g);
        if (!exit.ok) break;
        const lim = map.size;
        s.gateAt = sim.time + g.def.throwWait;
        s.x = s.px = clamp(exit.x + dx, -lim, lim); s.z = s.pz = clamp(exit.z + dz, -lim, lim);
        s.heading = s.ph = g.heading; s.speed = s.def.speed;
        s.jumpTick = sim.tick;
        if (g.def.flags.sling) s.frenzy = Math.max(s.frenzy || 0, 4);
        // orders that led into the ring end beyond it; any other destination still stands
        if (sent || dlen(o.x - g.x, o.z - g.z) < g.def.radius * 2) s.order = { kind: o.kind, x: clamp(exit.x + (sent ? o.ox : dx) + dcos(g.heading) * 30, -lim, lim), z: clamp(exit.z + (sent ? o.oz : dz) + dsin(g.heading) * 30, -lim, lim), target: 0 };
        sim.events.push({ t: 'gate', x: g.x, z: g.z, tx: s.x, tz: s.z, p: s.p, radius: s.def.radius });
        sim.events.push({ t: 'warpIn', x: s.x, z: s.z, p: s.p, radius: s.def.radius, heading: g.heading });
      }
    }
  }

  // ships of a similar size push each other apart
  function separate(s) {
    const def = s.def, r = def.radius;
    const reach = def.fighter ? r * 2.3 : (r + maxRadius) * 1.12;
    const x0 = cellAt(s.x - reach), x1 = cellAt(s.x + reach), z0 = cellAt(s.z - reach), z1 = cellAt(s.z + reach);
    const same = kinds[def.fighter ? 1 : 0];
    let touched = 0;
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = same[cz * GW + cx];
        for (let i = 0; i < list.length; i++) {
          const o = list[i];
          if (o === s || !o.alive) continue;
          let dx = s.x - o.x, dz = s.z - o.z;
          const want = (r + o.def.radius) * 1.12;
          let d = dx * dx + dz * dz;
          if (d >= want * want) continue;
          d = Math.sqrt(d);
          if (d < 0.01) { dx = s.id < o.id ? 1 : -1; dz = 0; d = 1; }
          const push = ((want - d) / d) * 0.22;
          s.x += dx * push; s.z += dz * push;
          if (++touched >= 6) return;
        }
      }
    }
  }

  // ---------------------------------------------------------------- weapons
  const mountX = (s, at) => s.x + dcos(s.heading) * at[0] - dsin(s.heading) * at[2];
  const mountZ = (s, at) => s.z + dsin(s.heading) * at[0] + dcos(s.heading) * at[2];

  function inSights(s, w, o) {
    const dx = o.x - s.x, dz = o.z - s.z, reach = w.range + o.def.radius;
    if (dx * dx + dz * dz > reach * reach) return false;
    return w.arc >= 3.14 || Math.abs(wrapAngle(datan2(dz, dx) - s.heading)) <= w.arc;
  }

  // The guns of one battery fire in turn. A turret on one flank leaves targets beyond the other
  // flank to its fellows, and a fixed gun among turrets only shoots ahead.
  function nextMuzzle(s,gun,target){
    const list=gun.muzzles, c=dcos(s.heading), sn=dsin(s.heading), turrets=list.some(m=>m.reach);
    let j=gun.next;
    for(let n=0;n<list.length;n++){
      const i=(gun.next+n)%list.length, m=list[i];
      const dx=target.x-mountX(s,m.p), dz=target.z-mountZ(s,m.p), ahead=dx*c+dz*sn, out=dz*c-dx*sn, d=dlen(dx,dz)||1;
      if(!gun.w.stagger && Math.abs(m.p[2])>s.def.radius*.12 && out*Math.sign(m.p[2])<-.35*d)continue;
      if(!m.reach && turrets && ahead<.9*d)continue;
      j=i;
      break;
    }
    gun.next=(j+1)%list.length;
    const m=list[j], hot=gun.hot[j];
    hot.time=sim.time;
    gun.caliber=m.reach?m.reach/7.8:gun.w.caliber||0;
    if(!m.reach)return m.p;
    const angle=datan2(target.z-mountZ(s,m.p),target.x-mountX(s,m.p))-s.heading;
    gun.aim=hot.aim=angle;
    hot.barrel=(hot.barrel+1)%m.sides.length;
    const ca=dcos(angle), sa=dsin(angle), side=m.sides[hot.barrel];
    return [m.p[0]+m.reach*ca-side*sa,m.p[1],m.p[2]+m.reach*sa+side*ca];
  }
  // A turret's relaxed muzzle lies along +X. Keep the rest socket immutable.
  function aimMuzzle(s,gun,target){
    if(gun.muzzles)return nextMuzzle(s,gun,target);
    if(!gun.reach)return gun.at;
    const pivot=[gun.at[0]-gun.reach,gun.at[1],gun.at[2]];
    const angle=datan2(target.z-mountZ(s,pivot),target.x-mountX(s,pivot))-s.heading;
    gun.aim=angle;
    pivot[0]+=gun.reach*dcos(angle);
    pivot[2]+=gun.reach*dsin(angle);
    return pivot;
  }
  function fireShot(s, gun, target) {
    const w = gun.w;
    const at=aimMuzzle(s,gun,target);
    const x = mountX(s, at), z = mountZ(s, at), y = s.y + at[1];
    gun.lastShot=sim.time;
    if (w.recoil) {
      s.x -= dcos(s.heading)*w.recoil;
      s.z -= dsin(s.heading)*w.recoil;
    }
    const dist = dlen(target.x - x, target.z - z);
    const homing = w.type === 'missile';
    const lead = homing ? 0 : dist / w.speed;
    const tx = target.x + dcos(target.heading) * target.speed * lead;
    const tz = target.z + dsin(target.heading) * target.speed * lead;
    const angle = datan2(tz - z, tx - x) + (rnd() - 0.5) * 2 * w.spread;
    const flat = dlen(tx - x, tz - z) || 1;
    const vy = homing ? (rnd() * 0.4 + 0.2) * w.speed * 0.4 : ((target.y - y) / flat) * w.speed;
    s.fired = sim.time;
    sim.shots.push({
      k: strength(s), cloud: s.def.cloud ? s.def : null, w, p: s.p, side: s.side, x, y, z, px: x, py: y, pz: z,
      vx: dcos(angle) * w.speed, vy, vz: dsin(angle) * w.speed,
      // bombs fall where they were aimed
      life: w.type === 'bomb' ? (flat + 2) / w.speed : (w.range / w.speed) * (homing ? 2.2 : 1.25),
      target: target.id, age: 0, dead: false, passed: null, homing, bore: gun.muzzles ? s.def.radius : 0,
    });
    if (fxLeft > 0) { fxLeft--; sim.events.push({ t: 'fire', x, y, z, angle, weapon: w, caliber: gun.caliber, ship: s.id }); }
  }

  const missiles = [];
  // point defence: swat the nearest incoming missile
  function intercept(s, gun) {
    let best = null, bestD = gun.w.range;
    for (const m of missiles) {
      if (m.dead || m.side === s.side) continue;
      const d = Math.abs(m.x - s.x) + Math.abs(m.z - s.z);
      if (d < bestD) { best = m; bestD = d; }
    }
    if (!best) return false;
    best.dead = true;
    const at=aimMuzzle(s,gun,best);
    sim.events.push({ t: 'intercept', x: mountX(s, at), y: s.y + at[1], z: mountZ(s, at), tx: best.x, ty: best.y, tz: best.z, weapon: gun.w });
    gun.cd = 0.5;
    return true;
  }

  // how hard this ship hits right now
  const strength = (s) => (s.def.faction==='human' && !s.def.structure && s.hull<s.def.hull*.65 ? 1.2 : 1) * (s.group ? 1.1 : 1) * (s.weak > 0 ? 0.5 : 1);

  function fireBeam(s, gun, t) {
    s.fired = sim.time;
    sim.beams.push({ k: strength(s), w: gun.w, ship: s.id, p: s.p, side: s.side, target: t.id, at: aimMuzzle(s,gun,t), time: 0, tick: 0 });
  }

  function weapons(s) {
    const order = s.order, pl = P[s.p];
    // towers are limited by Power and helped by an overcharged reactor
    const rate = (s.def.structure ? Math.max(0.25, pl.power) * (pl.boost > 0 ? 1.5 : 1) : 1) * (s.frenzy > 0 ? 1.6 : 1);
    let main = undefined;
    for (let i = 0; i < s.guns.length; i++) {
      const gun = s.guns[i], w = gun.w;
      gun.cd -= DT * rate;
      if (gun.burst > 0) {
        gun.gap -= DT;
        if (gun.gap <= 0) {
          const t = get(gun.target);
          if (t) fireShot(s, gun, t);
          gun.burst--; gun.gap = w.burstGap || 0.1;
        }
        continue;
      }
      if (gun.cd > 0) continue;
      if (i === 0 && s.def.flags.intercept && missiles.length && intercept(s, gun)) continue;
      // main target first, otherwise anything this turret can reach
      if (main === undefined) main = get(s.target) || (order.kind === 'attack' ? get(order.target) : null);
      let t = main;
      if (t && hidden(s, t)) t = null;
      if (!t || !inSights(s, w, t)) t = w.arc > 1 ? findTarget(s, w.range, w) : null;
      if (!t || !inSights(s, w, t)) { gun.cd = w.arc > 1 ? 0.3 : 0.1; continue; }
      gun.cd = w.cooldown * (0.9 + rnd() * 0.2);
      if (w.type === 'beam') {
        fireBeam(s, gun, t);
        if (s.def.flags.split && i === 0) {
          const second = findTarget(s, w.range, w, t.id);
          if (second) fireBeam(s, gun, second);
        }
        sim.events.push({ t: 'beam', x: mountX(s, gun.at), y: s.y + gun.at[1], z: mountZ(s, gun.at), weapon: w });
      } else {
        gun.target = t.id;
        gun.burst = w.burst || 1; gun.gap = 0;
      }
    }
  }

  // does the path of a shot cross a pylon barrier of the other side?
  function hitsWall(q) {
    for (const wall of sim.walls) {
      if (wall.side === q.side) continue;
      const { ax, az, bx, bz } = wall;
      const sideOf = (x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
      const seg = (x, z) => (q.x - q.px) * (z - q.pz) - (q.z - q.pz) * (x - q.px);
      if (sideOf(q.px, q.pz) * sideOf(q.x, q.z) < 0 && seg(ax, az) * seg(bx, bz) < 0) return true;
    }
    return false;
  }

  function updateShots() {
    missiles.length = 0;
    const shots = sim.shots;
    for (let n = 0; n < shots.length; n++) {
      const q = shots[n];
      if (q.dead) continue;
      const w = q.w;
      q.px = q.x; q.py = q.y; q.pz = q.z;
      q.age += DT; q.life -= DT;
      if (q.homing) {
        missiles.push(q);
        let t = get(q.target);
        if (!t || (q.passed && q.passed.includes(t.id))) {
          let best = Infinity;
          t = null;
          near(q.x, q.z, 45, (o) => {
            const d = Math.abs(o.x - q.x) + Math.abs(o.z - q.z);
            if (o.alive && o.side !== q.side && !(q.passed && q.passed.includes(o.id)) && d < best) { best = d; t = o; q.target = o.id; }
          }, 1 << q.side);
        }
        if (t && q.age > 0.35) {
          const dx = t.x - q.x, dy = t.y - q.y, dz = t.z - q.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          const speed = w.speed * Math.min(1.6, 0.6 + q.age * 0.45);
          const k = Math.min(1, w.tracking * DT * (1 + q.age));
          q.vx += ((dx / d) * speed - q.vx) * k;
          q.vy += ((dy / d) * speed - q.vy) * k;
          q.vz += ((dz / d) * speed - q.vz) * k;
        }
      }
      q.x += q.vx * DT; q.y += q.vy * DT; q.z += q.vz * DT;

      if ((sim.walls.length && hitsWall(q)) || (sim.fields.length && domeBlocks(sim, q.side, q.px, q.pz, q.x, q.z))) {
        q.dead = true;
        sim.events.push({ t: 'wall', x: q.x, y: q.y, z: q.z, weapon: w });
        continue;
      }
      // swept hit test against enemies near the path
      const ex = q.x - q.px, ez = q.z - q.pz, len2 = ex * ex + ez * ez || 1e-6;
      let hit = null, hitU = 2;
      const mx = (q.x + q.px) / 2, mz = (q.z + q.pz) / 2, keep = 1 << q.side;
      const halfX = Math.abs(ex) / 2 + 0.01, halfZ = Math.abs(ez) / 2 + 0.01;
      const x0 = cellAt(mx - 22), x1 = cellAt(mx + 22), z0 = cellAt(mz - 22), z1 = cellAt(mz + 22);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          const k = cz * GW + cx;
          if (!(masks[k] & ~keep)) continue;
          const list = cells[k];
          for (let i = 0; i < list.length; i++) {
            const o = list[i];
            if (o.side === q.side || !o.alive) continue;
            const r = o.def.radius * (o.def.fighter ? 0.95 : 0.75);
            // most ships nearby are nowhere near the path itself
            if (Math.abs(o.x - mx) > halfX + r || Math.abs(o.z - mz) > halfZ + r) continue;
            const u = clamp(((o.x - q.px) * ex + (o.z - q.pz) * ez) / len2, 0, 1);
            const ox = o.x - q.px - ex * u, oz = o.z - q.pz - ez * u;
            if (ox * ox + oz * oz < r * r && Math.abs(o.y - q.y) < o.def.radius + 3.5 && u < hitU && !(q.passed && q.passed.includes(o.id))) { hit = o; hitU = u; }
          }
        }
      }
      if (hit && q.homing && hit.def.flags.evade && rnd() < 0.5) {
        (q.passed ||= []).push(hit.id);
        sim.events.push({ t: 'dodge', ship: hit.id });
        hit = null;
      }
      if (hit) {
        if (w.through) (q.passed ||= []).push(hit.id); else q.dead = true;
        const hx = q.px + ex * hitU, hz = q.pz + ez * hitU;
        if (w.splash) {
          if (fxLeft > 0) { fxLeft--; sim.events.push({ t: 'splash', x: hx, y: q.y, z: hz, weapon: w }); }
          blast(q.p, q.side, hx, hz, w.splash, w.damage * q.k * 0.5, w, hit);
        }
        if (q.cloud) addCloud(q, hx, hz);
        let bonus = 0;
        if (w.shards) {
          hit.shards = hit.shardUntil > sim.time ? hit.shards+1 : 1;
          hit.shardUntil = sim.time+2;
          if (hit.shards >= 6) {
            hit.shards = 0;
            bonus = 16;
            sim.events.push({t:'burst',x:hx,y:q.y,z:hz,radius:5,p:q.p});
          }
        }
        damage(hit, w.damage * q.k + bonus, w, q.px, q.pz, hx, q.y, hz, q.p, false);
      } else if (q.life <= 0) {
        q.dead = true;
        if (w.splash) {
          if (fxLeft > 0) { fxLeft--; sim.events.push({ t: 'splash', x: q.x, y: q.y, z: q.z, weapon: w }); }
          if (w.type === 'bomb') blast(q.p, q.side, q.x, q.z, w.splash, w.damage * q.k * 0.6, w, null);
          if (q.cloud) addCloud(q, q.x, q.z);
        }
      }
    }
    let n = 0;
    for (const q of shots) if (!q.dead) shots[n++] = q;
    shots.length = n;
  }

  function updateBeams() {
    let n = 0;
    for (const b of sim.beams) {
      const s = get(b.ship), t = get(b.target);
      b.time += DT;
      if (!s || !t || b.time > b.w.duration || dlen(t.x - s.x, t.z - s.z) > b.w.range * 1.2) continue;
      sim.beams[n++] = b;
      b.tick++;
      // damage is applied every step; a visible hit event only a few times a second
      if (sim.fields.length && domeBlocks(sim, b.side, s.x, s.z, t.x, t.z)) continue;
      damage(t, (b.w.damage * b.k / b.w.duration) * DT, b.w, s.x, s.z, t.x, t.y, t.z, b.p, b.tick % 5 !== 1);
      if (s.def.flags.trail && b.tick % 12 === 1) addZone(s, t.x, t.z, b.w.damageType);
    }
    sim.beams.length = n;
  }
  function addCloud(q, x, z) {
    if (sim.zones.length < 60) sim.zones.push({ p: q.p, side: q.side, x, z, radius: q.w.splash, dps: q.w.damage * 0.3, time: 3, damageType: 'plasma' });
  }
  // a beam held on one spot keeps its fire burning; it does not stack a new one on top several times a second
  function addZone(s, x, z, damageType) {
    const old = sim.zones.find((q) => q.from === s.id && dlen(q.x - x, q.z - z) < 6);
    if (old) { old.time = 4; return; }
    if (sim.zones.length < 60) sim.zones.push({ from: s.id, p: s.p, side: s.side, x, z, radius: 9, dps: 13, time: 4, damageType });
  }

  // lingering fields, barriers, auras, carriers and orbital strikes
  // Boarding retains the target's identity, but detaches it from its old squad.
  function board(s) {
    let target;
    near(s.x,s.z,65,o=>{
      if (o.alive && o.side!==s.side && !hidden(s,o) && !o.temporary && o.type!=='nexus' && o.progress>=1 &&
          (!o.def.structure || s.type==='drop_carrier') && !o.shield && o.hull<=o.def.hull*.35 &&
          dlen(o.x-s.x,o.z-s.z)<42+o.def.radius && (!target || o.id<target.id) &&
          (o.def.structure || P[s.p].units+P[s.p].queued<cap)) target=o;
    });
    if (!target) return;
    const o=target, prev=P[o.p];
    if (!o.def.structure) { prev.units--; P[s.p].units++; }
    if (o.queue) {
      for (const q of o.queue) prev.queued-=q.n;
      o.queue=[]; o.work=o.work2=0; o.rallyX=null;
    }
    const old=sim.squads.get(o.squad);
    old.members=old.members.filter(id=>id!==o.id);
    if (!old.members.length) sim.squads.delete(old.id);
    o.squad=nextSquad++;
    sim.squads.set(o.squad,{id:o.squad,p:s.p,type:o.type,members:[o.id]});
    if (s.type==='hookbill') {
      o.x=o.px=clamp(s.x+dcos(s.heading)*(s.def.radius+o.def.radius+1),-sim.size,sim.size);
      o.z=o.pz=clamp(s.z+dsin(s.heading)*(s.def.radius+o.def.radius+1),-sim.size,sim.size);
      o.jumpTick=sim.tick;
    }
    o.p=s.p; o.side=s.side; o.target=o.offX=o.offZ=0;
    o.order={kind:'idle',x:o.x,z:o.z,target:0};
    o.def=defOf(s.p,o.type);
    o.hull=o.def.hull*.45; o.armor=o.shield=o.burnTime=0;
    o.guns=o.def.guns.map(g=>mountGun(g,2));
    s.boardAt=sim.time+45;
    sim.events.push({t:'captured',x:o.x,y:o.y,z:o.z,p:s.p});
  }

  const auras = [];
  function fields() {
    for (const zone of sim.zones) {
      zone.time -= DT;
      if ((sim.tick & 3) === 0) blast(zone.p, zone.side, zone.x, zone.z, zone.radius, zone.dps * DT * 4, zone, null);
    }
    if (sim.zones.length) sim.zones = sim.zones.filter((z) => z.time > 0);

    for (const k of sim.strikes) {
      k.time -= DT;
      if (k.time > 0) continue;
      blast(k.p, k.side, k.x, k.z, STRIKE.radius, STRIKE.damage, STRIKE, null);
      sim.events.push({ t: 'strike', x: k.x, z: k.z, p: k.p });
    }
    if (sim.strikes.length) sim.strikes = sim.strikes.filter((k) => k.time > 0);

    for (const w of sim.warps) {
      w.time -= DT;
      if (w.time <= 0) arrive(w);
    }
    if (sim.warps.length) sim.warps = sim.warps.filter((w) => w.time > 0);

    for (const f of sim.fields) {
      f.time -= DT;
      if (f.kind==='mine' && !(sim.tick & 3)) {
        near(f.x,f.z,40,o=>{
          if (o.alive && o.side!==f.side && dlen(o.x-f.x,o.z-f.z)<f.radius+o.def.radius) f.time=0;
        });
        if (f.time<=0) {
          blast(f.p,f.side,f.x,f.z,22,180,{damageType:'explosive'},null);
          sim.events.push({t:'burst',x:f.x,y:0,z:f.z,radius:22,p:f.p});
        }
      }
      if (f.kind === 'repair' && !(sim.tick & 3)) near(f.x,f.z,f.radius,(o)=>{
        if (o.side===f.side && o.progress>=1 && dlen(o.x-f.x,o.z-f.z)<=f.radius)
          o.hull=Math.min(o.def.hull,o.hull+24*DT*4);
      });
      if (f.kind !== 'mark' || (sim.tick & 3)) continue;
      near(f.x, f.z, f.radius + maxRadius, (o) => {
        if (o.side === f.side || dlen(o.x - f.x, o.z - f.z) > f.radius + o.def.radius) return;
        o.marked = 0.3; o.cloak = false; o.spotted = sim.time;
      }, 1 << f.side);
    }
    if (sim.fields.length) sim.fields = sim.fields.filter((f) => f.time > 0);

    const walls = [], pylons = [];
    auras.length = 0;
    captors.length = 0;
    for (const s of sim.ships) {
      if (!s.alive || s.progress < 1) continue;
      if (s.def.boarding && !s.stun && !s.temporary && !(sim.tick%15) && (s.boardAt||0)<=sim.time) board(s);
      if (s.type==='minelayer' && !s.stun && !s.temporary && (s.mineAt||0)<=sim.time && sim.fields.length<60) {
        sim.fields.push({kind:'mine',p:s.p,side:s.side,x:s.x,z:s.z,radius:14,time:45});
        s.mineAt=sim.time+12;
      }
      if (s.def.aura) auras.push(s);
      if (s.def.capture) captors.push(s);
      if (s.def.flags.wall) pylons.push(s);
      if (s.def.flags.carrier) {
        s.pulse += DT;
        const pl = P[s.p];
        // each carrier keeps a wing of its own and replaces what it loses, no more
        const wing = s.def.wing || (s.def.squad > 1 ? 2 : 8);
        if (s.pulse > 16 && pl.units + pl.queued < cap && !s.temporary && (s.wing = (s.wing || []).filter((id) => sim.byId.has(id))).length < wing) {
          s.pulse = 0;
          const fighter = content.factions[pl.faction].units[0];
          const squad = addSquad(s.p, fighter, s.x, s.z, s.heading, Math.min(4, wing - s.wing.length, cap - pl.units - pl.queued));
          s.wing.push(...squad.members);
          command({ kind: 'attackMove', p: s.p, ids: squad.members, x: s.x + dcos(s.heading) * 40, z: s.z + dsin(s.heading) * 40 });
        }
      }
    }
    for (let i = 0; i < pylons.length; i++) {
      for (let j = i + 1; j < pylons.length; j++) {
        const a = pylons[i], b = pylons[j];
        if (a.p === b.p && dlen(a.x - b.x, a.z - b.z) < 120) walls.push({ p: a.p, side: a.side, ax: a.x, az: a.z, bx: b.x, bz: b.z });
      }
    }
    sim.walls = walls;

    for (let n = 0; n < auras.length; n++) {
      const s = auras[n];
      // auras don't need to act every step
      if ((s.id + sim.tick) % 3) continue;
      const aura = s.def.aura, step = DT * 3;
      const strength = s.def.structure ? Math.max(0.25, P[s.p].power) : 1;
      let pulse = false;
      if (s.def.flags.emp) {
        s.pulse += step;
        if (s.pulse > 11) { s.pulse = 0; pulse = true; }
      }
      let any = false;
      near(s.x, s.z, aura.radius + maxRadius, (o) => {
        if (!o.alive || dlen(o.x - s.x, o.z - s.z) > aura.radius + o.def.radius) return;
        if (o.side === s.side) {
          if (aura.recharge && o.progress >= 1) o.shield = Math.min(o.def.shield, o.shield + aura.recharge * strength * step);
          if (aura.repair && o.progress >= 1 && o !== s) {
            const mend = aura.repair * strength * step;
            if (o.hull < o.def.hull) o.hull = Math.min(o.def.hull, o.hull + mend);
            else if (o.armor < o.def.armor) o.armor = Math.min(o.def.armor, o.armor + mend);
          }
        } else if (aura.slow) {
          any = true;
          o.slow = Math.min(0.7, aura.slow * strength); o.slowTime = 0.25;
          if (s.def.flags.drain) o.shield = Math.max(0, o.shield - 8 * strength * step);
          if (pulse) o.stun = 2.2;
        }
      });
      if (pulse && any) sim.events.push({ t: 'emp', x: s.x, z: s.z, radius: aura.radius });
    }
  }

  // ---------------------------------------------------------------- stealth and close combat
  const hidden = (s, o) => o.cloak && dlen(o.x - s.x, o.z - s.z) > DETECT + o.def.radius;

  // cloaked while quiet: stealth ships always, lurkers only when waiting, anyone under Vanish
  function shroud(s) {
    const calm = sim.time - s.fired > (s.def.flags.quickCloak ? 1.2 : 3.5);
    if (s.cloakTime > 0) { s.cloakTime -= DT; s.cloak = sim.time - s.fired > 1.2; }
    else s.cloak = calm && sim.time - s.lastHit > 3 && (!!s.def.stealth || (!!s.def.flags.lurk && s.order.kind === 'idle' && s.speed < 2));
    if (s.marked > 0) s.cloak = false;
  }

  // are there enough friends close by to sing together?
  function packed(s) {
    const list = cells[cellAt(s.z) * GW + cellAt(s.x)];
    let n = 0;
    for (let i = 0; i < list.length && n < 6; i++) if (list[i].p === s.p && !list[i].def.structure) n++;
    return n >= 6;
  }

  function ram(s) {
    s.ramCd -= DT;
    if (s.ramCd > 0 || !s.target) return;
    const t = get(s.target);
    if (!t || dlen(t.x - s.x, t.z - s.z) > s.def.radius + t.def.radius + 4) return;
    s.ramCd = 2.5; s.fired = sim.time;
    sim.events.push({ t: 'ram', x: t.x, y: t.y, z: t.z, p: s.p });
    damage(t, s.def.ram * strength(s), RAM, s.x, s.z, t.x, t.y, t.z, s.p, true);
  }

  // Gravity lifts and salvage crews recover nearby wrecks.
  function salvage() {
    for (const w of sim.wrecks) {
      if (w.alloy <= 0) continue;
      let taker = -1, lift;
      near(w.x, w.z, 54, (o) => {
        if (taker>=0 || !o.alive || o.def.structure || o.stun>0) return;
        const tractor=o.type==='spire_anchor' || o.type==='gravity_snare';
        if ((tractor || P[o.p].sub==='barons') && dlen(o.x-w.x,o.z-w.z)<(tractor?54:30)) {
          taker=o.p;
          if (tractor) lift=o;
        }
      });
      if (taker < 0) continue;
      const take = Math.min(w.alloy, lift ? 3 : content.factions.corsairs.subs.barons.salvage ?? 0.9);
      if (lift) sim.events.push({t:'lift',x:w.x,z:w.z,tx:lift.x,ty:lift.y,tz:lift.z});
      w.alloy -= take;
      P[taker].alloy += take;
    }
  }

  const kit = { near, addSquad };
  const scavengers = P.some((q) => q.sub === 'barons' || q.faction==='alien');

  // ---------------------------------------------------------------- opponents
  let fleetTimer = 3;
  // fleet battles: send idle ships towards the nearest enemy group
  function fleetAi() {
    fleetTimer -= DT;
    if (fleetTimer > 0) return;
    fleetTimer = 3;
    const sum = P.map(() => ({ x: 0, z: 0, n: 0 }));
    for (const s of sim.ships) { const c = sum[s.p]; c.x += s.x; c.z += s.z; c.n++; }
    P.forEach((pl, p) => {
      if (pl.control !== 'ai' || !sum[p].n) return;
      const me = { x: sum[p].x / sum[p].n, z: sum[p].z / sum[p].n };
      let goal = null, bestD = Infinity;
      sum.forEach((c, q) => {
        if (!c.n || P[q].side === pl.side) return;
        const d = dlen(c.x / c.n - me.x, c.z / c.n - me.z);
        if (d < bestD) { bestD = d; goal = { x: c.x / c.n, z: c.z / c.n }; }
      });
      if (pl.invader) {
        // A fleet centroid can be empty space between two defended bases.
        bestD = Infinity;
        for (const s of sim.ships) {
          if (s.side === pl.side || !s.def.structure || s.def.kind === 'defence') continue;
          const distance = dlen(s.x-me.x,s.z-me.z);
          if (distance < bestD) { bestD = distance; goal = s; }
        }
      }
      if (!goal) return;
      const ids = [];
      for (const s of sim.ships) if (s.p === p && s.order.kind === 'idle' && !s.target) ids.push(s.id);
      if (ids.length) command({ kind: 'attackMove', p, ids, x: goal.x, z: goal.z });
    });
  }
  function queueWave(pl,type,budget) {
    if (!pl.roster.includes(type)) return false;
    const def = defOf(pl.id,type), cost = squadPoints(BASE[type],pl.sub);
    const n = Math.min(def.squad,cap-pl.units-pl.queued);
    if (n <= 0 || pl.spent+cost > budget || (limitOf(def)<Infinity && owned(pl.id,type)+n>limitOf(def))) return false;
    pl.batch.push({type,n});
    pl.queued += n;
    pl.spent += cost;
    return true;
  }
  function dropWave() {
    const wave = sim.wave;
    const reinforcing = defense && wave.done;
    const obstacles = war ? sim.ships.filter(s => s.def.structure && s.alive) : [];
    if (!reinforcing) wave.index++;
    wave.done = waves.variant !== 'production' && wave.index >= waves.count;
    for (const pl of P) {
      if (!pl.alive || (reinforcing && pl.invader)) continue;
      const p = pl.id;
      if ((assembly && !pl.batch.length) || pl.invader) {
        const difficulty = pl.level === 'easy' ? 0.7 : pl.level === 'hard' ? 1.4 : 1;
        const budget = assembly ? pl.points : Math.round((200 + wave.index * 300) * difficulty);
        const mix = pointsFleet(pl.roster,BASE,budget,cap,pl.sub);
        for (const [type,count] of Object.entries(mix)) {
          for (let i=0;i<count;i++) if (!queueWave(pl,type,budget)) break;
        }
        if (!pl.batch.length) queueWave(pl,pl.roster[0],budget);
      }
      const home = map.starts[p], edge = map.size - 30;
      const heading = facing(p);
      let i = 0, area = 0;
      for (const item of pl.batch) {
        // Golden-angle spiral. Test each squad centre against structures built since selection.
        const a = i * 2.39996 + heading, r = item.target ? 0 : Math.sqrt(area);
        const radius = defOf(p,item.type).radius;
        area += Math.max(14, radius * 1.65) ** 2;
        const center = item.target || pl.drop;
        const spot = sim.warpSpot(p, clamp(center.x + dcos(a)*r,-edge,edge), clamp(center.z + dsin(a)*r,-edge,edge), obstacles);
        let at = spot;
        if (!at.ok) {
          at = sim.warpSpot(p,home.x+dcos(a)*r,home.z+dsin(a)*r,obstacles);
          if (!at.ok) at = home;
        }
        arrive({...item,p,x:at.x,z:at.z});
        i++;
      }
      pl.batch.length = 0;
      pl.spent = 0;
    }
  }
  const commanders = !war || defense ? [] : P.map((pl, p) => (pl.control === 'ai' ? createCommander(sim, p, pl.level) : null)).filter(Boolean);

  // ---------------------------------------------------------------- step
  sim.step = (commands) => {
    sim.events.length = 0;
    fxLeft = FX_BUDGET;
    for (const c of commands) command(c);
    sim.time += DT; sim.tick++;
    rebuildGrid();
    if (war) {
      if (sim.tick % 6 === 1) survey();
      if (scavengers && sim.tick % 15 === 7) salvage();
      for (const c of commanders) c.think(DT);
      if (defense) fleetAi();
    } else if (setup.mode !== 'range') fleetAi();
    for (const t of P) if (t.boost > 0) t.boost -= DT;
    for (const s of sim.ships) { s.px = s.x; s.pz = s.z; s.ph = s.heading; s.pbank = s.bank; }
    const count = sim.ships.length;
    for (let n = 0; n < count; n++) {
      const s = sim.ships[n];
      if (!s.alive) continue;
      s.scan -= DT;
      if (s.def.stealth || s.def.flags.lurk || s.cloakTime > 0 || s.cloak) shroud(s);
      if (s.order.kind === 'attack') {
        const prey = get(s.order.target);
        if (prey && hidden(s, prey)) { s.order = { kind: 'idle', x: s.x, z: s.z, target: 0 }; s.target = 0; }
      }
      const order = s.order;
      if (order.kind === 'attack') s.target = order.target;
      else if (s.scan <= 0 && s.guns.length) {
        s.scan = 0.45;
        if (P[s.p].sub === 'choir') s.group = !s.def.structure && packed(s);
        const current = s.target ? get(s.target) : null;
        if (!current || hidden(s, current) || Math.abs(current.x - s.x) + Math.abs(current.z - s.z) > s.def.sight * 1.6) {
          const t = findTarget(s, s.def.sight, s.guns[0].w);
          s.target = t ? t.id : 0;
        }
      }
      move(s);
      if (s.speed) {
        s.x += dcos(s.heading) * s.speed * DT;
        s.z += dsin(s.heading) * s.speed * DT;
      }
      if (!s.def.structure && ((s.id + sim.tick) & 1)) separate(s);
      if (s.stun > 0) s.stun -= DT;
      else if (s.progress >= 1) {
        if (s.guns.length) weapons(s);
        if (s.def.ram) ram(s);
      }
      if (s.frenzy > 0) s.frenzy -= DT;
      if (s.weak > 0) s.weak -= DT;
      if (s.marked > 0) s.marked -= DT;
      if (s.def.flags.mend && s.hull < s.def.hull) s.hull = Math.min(s.def.hull, s.hull + s.def.hull * 0.003 * DT);
      if (s.life > 0 && (s.life -= DT) <= 0) kill(s, -1);

      if (s.shieldFlash > 0) s.shieldFlash = Math.max(0, s.shieldFlash - DT * 3);
      if (s.shield < s.def.shield && s.progress >= 1 && sim.time - s.lastHit > 3) s.shield = Math.min(s.def.shield, s.shield + s.def.shieldRegen * DT);
      if (s.def.flags.repair && sim.time - s.lastHit > 5 && s.hull < s.def.hull) s.hull = Math.min(s.def.hull, s.hull + s.def.hull * 0.012 * DT);
      if (s.repairing) {
        const def = s.def;
        if (s.hull >= def.hull && s.armor >= def.armor) s.repairing = false;
        else if (s.progress >= 1 && sim.time - s.lastHit > REPAIR.quiet) {
          const most = def.hull + def.armor;
          const want = Math.min(most * REPAIR.rate * DT, def.armor - s.armor + (def.hull - s.hull));
          const cost = want * repairPrice(def), pl = P[s.p];
          // armour comes back first, then the hull; it waits whenever the alloy is short
          if (pl.alloy >= cost) {
            pl.alloy -= cost;
            const plate = Math.min(want, def.armor - s.armor);
            s.armor += plate;
            s.hull = Math.min(def.hull, s.hull + (want - plate));
          }
        }
      }
      if (s.slowTime > 0) s.slowTime -= DT;
      if (s.burnTime > 0) {
        s.burnTime -= DT;
        s.hull -= s.burn * DT;
        if (s.hull <= 0) kill(s, s.burnBy);
      }
    }
    updateShots();
    updateBeams();
    if (useFields) fields();
    if (war) economy();
    if (war && sim.tick % 3 === 0) rings();
    if (waves && (!sim.wave.done || defense) && sim.tick % sim.wave.period === 0) dropWave();

    let dead = 0;
    for (const s of sim.ships) if (!s.alive) dead++;
    if (dead) {
      let n = 0;
      for (const s of sim.ships) {
        if (s.alive) { sim.ships[n++] = s; continue; }
        sim.byId.delete(s.id);
        const sq = sim.squads.get(s.squad);
        sq.members.splice(sq.members.indexOf(s.id), 1);
        if (!sq.members.length) sim.squads.delete(s.squad);
      }
      sim.ships.length = n;
    }
    if (sim.winner === -1 && sim.tick % 10 === 0) {
      const sides = new Set();
      if (defense) {
        if (P.some(pl => !pl.invader && pl.alive)) sides.add(0);
        if (!sim.wave.done || sim.ships.some(s => P[s.p].invader)) sides.add(1);
      } else if (war || (assembly && !sim.wave.done)) P.forEach((pl) => pl.alive && sides.add(pl.side));
      else for (const s of sim.ships) sides.add(s.side);
      if (sides.size <= 1) sim.winner = sides.size ? [...sides][0] : -2;
    }
  };

  // short fingerprint of the whole state, for spotting online desyncs
  sim.hash = () => {
    let h = 2166136261;
    const mix = (v) => (h = Math.imul(h ^ Math.round(v * 100), 16777619));
    for (const s of sim.ships) { mix(s.id); mix(s.x); mix(s.z); mix(s.hull + s.shield + s.armor); }
    for (const t of P) { mix(t.alloy); mix(t.flux); mix(t.data); mix(t.units); }
    if (waves) {
      mix(sim.wave.index);
      for (const pl of P) {
        mix(pl.drop.x); mix(pl.drop.z); mix(pl.queued); mix(pl.spent);
        for (const item of pl.batch) { mix(pl.roster.indexOf(item.type)); mix(item.n); if (item.target) { mix(item.target.x); mix(item.target.z); } }
      }
    }
    return h >>> 0;
  };
  if (war) survey();
  rebuildGrid();
  return sim;
}
