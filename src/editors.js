// ============================================================================
// In-game editors: weapons, ships, maps and the galaxy (with conquest mode).
// Everything is saved in this browser and can be exported as text.
// ============================================================================
const num = (v, lo, hi, fallback) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : fallback);
const word = (v, fallback) => cleanText(v).slice(0, 24) || fallback;
const oneOf = (v, list) => (list.includes(v) ? v : list[0]);
const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${((Math.random() * 1296) | 0).toString(36)}`;
const safeId = (id, prefix) => new RegExp(`^${prefix}_[a-z0-9]{3,24}$`).test(id);
const rgb = (c, fallback) => (Array.isArray(c) && c.length === 3 ? c.map((v) => num(v, 0, 1, 1)) : fallback);
const hex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// ---------------------------------------------------------------- weapons
const WEAPON_TYPES = ['pulse', 'plasma', 'bullet', 'beam', 'missile', 'bomb'];
const DAMAGE_TYPES = ['thermal', 'plasma', 'kinetic', 'explosive', 'ion'];
// [label, min, max, step, which types use it]
const WEAPON_FIELDS = {
  damage: ['Damage per hit', 1, 400, 1], cooldown: ['Seconds between attacks', 0.2, 10, 0.1], range: ['Range', 30, 170, 1],
  burst: ['Shots per burst', 1, 8, 1, ['pulse', 'plasma', 'bullet', 'missile', 'bomb']],
  speed: ['Projectile speed', 30, 380, 5, ['pulse', 'plasma', 'bullet', 'missile', 'bomb']],
  spread: ['Spread', 0, 0.6, 0.01, ['pulse', 'plasma', 'bullet', 'missile', 'bomb']],
  splash: ['Blast radius', 0, 18, 0.5, ['plasma', 'bullet', 'missile', 'bomb']],
  tracking: ['Homing strength', 0.2, 4, 0.1, ['missile']],
  duration: ['Beam duration', 0.3, 3, 0.1, ['beam']],
  arc: ['Firing arc', 0.2, 3.2, 0.1],
  burstGap: ['Seconds between shots in a burst', 0.03, 0.5, 0.01, ['pulse', 'plasma', 'bullet', 'missile', 'bomb']],
};
const EFFECT_FIELDS = { burn: ['Burn (damage over time)', 6], slow: ['Slows the target', 0.45], armorShred: ['Strips armour', 0.3], pierce: ['Pierces armour', true], jam: ['Jams enemy guns briefly', 0.8], drain: ['Drains shields', 1.35] };
// what a weapon is best against: multipliers for small, medium, large ships and structures
const FOCUS = { balanced: ['All-round', [1, 1, 1, 1]], hunter: ['Fighter hunter', [1.45, 1.05, 0.7, 0.6]], breaker: ['Capital breaker', [0.55, 0.9, 1.4, 1]], siege: ['Siege', [0.45, 0.7, 1, 1.8]] };
const focusOf = (vs) => Object.keys(FOCUS).find((k) => FOCUS[k][1].every((v, i) => v === vs?.[i])) || 'balanced';
const LOOK_FIELDS = { glow: ['Glow', 1, 6, 0.1], width: ['Thickness', 0.1, 3.5, 0.05], length: ['Length', 0.5, 20, 0.5], impact: ['Impact size', 0.5, 12, 0.5] };

function cleanWeapon(w) {
  const type = oneOf(w?.type, WEAPON_TYPES), v = w?.visual || {};
  const out = {
    name: word(w?.name, 'New weapon'), type, damageType: oneOf(w?.damageType, DAMAGE_TYPES), vs: [...FOCUS[focusOf(w?.vs)][1]], effects: {},
    visual: { color: rgb(v.color, [0.3, 0.8, 1]), light: 14 },
  };
  for (const [key, [, lo, hi]] of Object.entries(WEAPON_FIELDS)) out[key] = num(w?.[key], lo, hi, key === 'arc' ? 3.2 : key === 'burstGap' ? 0.1 : lo);
  if (w?.through && type !== 'beam') out.through = true;
  for (const [key, [, lo, hi]] of Object.entries(LOOK_FIELDS)) out.visual[key] = num(v[key], lo, hi, lo);
  out.burst = Math.round(out.burst);
  if (type === 'beam') out.speed = 0;
  if (type === 'missile') out.visual.trail = rgb(v.trail, out.visual.color);
  else delete out.tracking;
  for (const [key, [, value]] of Object.entries(EFFECT_FIELDS)) if (w?.effects?.[key]) out.effects[key] = value;
  return out;
}

// a single number for how strong a weapon is: this sets the price of ships that carry it
function weaponPoints(w) {
  const shots = w.type === 'beam' ? 1 : w.burst || 1;
  let p = (w.damage * shots) / w.cooldown;
  p *= (w.range / 70) ** 0.7;
  if (w.splash && w.type !== 'beam') p *= 1 + w.splash / 9;
  if (w.type === 'missile') p *= 1.15 + Math.min(1, w.tracking || 0) * 0.15;
  if (w.type === 'beam') p *= 1.15;
  if (w.type === 'bullet' || w.type === 'pulse' || w.type === 'plasma') p *= 1 - Math.min(0.3, (w.spread || 0) * 0.8);
  const e = w.effects || {};
  p *= 1 + (e.burn ? 0.2 : 0) + (e.slow ? 0.2 : 0) + (e.armorShred ? 0.15 : 0) + (e.pierce ? 0.2 : 0) + (e.jam ? 0.3 : 0) + (e.drain ? 0.15 : 0) + (w.through ? 0.25 : 0);
  // a gun that can only fire ahead is worth less
  p *= 0.8 + (0.2 * Math.min(3.2, w.arc ?? 3.2)) / 3.2;
  return p;
}

const PRESETS = {
  'Laser bolt': () => DATA.weapons.c_laser, 'Plasma orb': () => DATA.weapons.d_caster, Autocannon: () => DATA.weapons.r_gun,
  Beam: () => DATA.weapons.c_lance, Missiles: () => DATA.weapons.r_rocket, Bomb: () => DATA.weapons.r_bomb,
};

// ---------------------------------------------------------------- ships
const HULLS = ['needle', 'blade', 'slab', 'hexframe', 'saucer', 'dagger', 'hammerhead', 'manta', 'catamaran', 'reaper', 'spindle', 'wedge', 'orb', 'twinboom', 'barge', 'reactor', 'carrier', 'fork'];
const WINGS = ['swept', 'forward', 'delta', 'ring', 'spikes', 'sails', 'talons', 'scythe', 'bat', 'none', 'stub', 'xwing', 'canard', 'fans', 'booms', 'halo', 'feather', 'outrigger'];
const WINGS2 = ['none', ...WINGS.filter((w) => w !== 'none')];
const TOWERS = ['none', 'bridge', 'spire', 'dome', 'array', 'beacon', 'observatory'];
const LAYOUTS = ['row', 'stack', 'ring', 'banks', 'arc', 'chevron'];
// every size and position setting: [key, label, least, most, standard, group]
const SHAPE = [
  ['size', 'Overall size', 0.6, 1.6, 1, 'Dimensions'], ['length', 'Length', 0.5, 2.2, 1, 'Dimensions'], ['width', 'Width', 0.4, 2.2, 1, 'Dimensions'], ['height', 'Height', 0.4, 2.2, 1, 'Dimensions'],
  ['nose', 'Nose thickness', 0.3, 2.2, 1, 'Dimensions'], ['tail', 'Tail thickness', 0.3, 2.2, 1, 'Dimensions'],
  ['wingSpan', 'Wing span', 0.4, 2, 1, 'Wings'], ['wingChord', 'Wing length', 0.4, 2, 1, 'Wings'], ['wingPos', 'Wings forward', -1.5, 1.5, 0, 'Wings'], ['wingLift', 'Wings up', -0.8, 0.8, 0, 'Wings'],
  ['sweep', 'Sweep back', -0.8, 1.2, 0, 'Wings'], ['dihedral', 'Tip angle', -0.6, 0.8, 0, 'Wings'],
  ['wing2Size', 'Second wing size', 0.3, 1.4, 0.6, 'Second wings'], ['wing2Pos', 'Second wings forward', -1.8, 2, 1.2, 'Second wings'], ['wing2Lift', 'Second wings up', -1, 1, 0, 'Second wings'],
  ['prowSize', 'Prow size', 0.5, 1.8, 1, 'Fittings'], ['finSize', 'Fin size', 0.4, 2, 1, 'Fittings'], ['towerSize', 'Superstructure size', 0.5, 1.8, 1, 'Fittings'], ['towerPos', 'Superstructure forward', -1.2, 1.8, 0, 'Fittings'],
  ['podSize', 'Pod size', 0.5, 1.8, 1, 'Side pods'], ['podSpread', 'Pod distance', 0.7, 1.6, 1, 'Side pods'],
  ['engineSize', 'Engine size', 0.5, 1.8, 1, 'Engines'], ['engineSpread', 'Engine spacing', 0.4, 1.8, 1, 'Engines'],
];
// the choices and counts that belong in each group, shown above its sliders
const PICKS = { Wings: [['wings', 'Wings', WINGS]], 'Second wings': [['wings2', 'Second wings', WINGS2]], Fittings: [['prow', 'Prow', null], ['fins', 'Fins', null], ['tower', 'Superstructure', TOWERS]], Engines: [['engineLayout', 'Engine layout', LAYOUTS]] };
const COUNTS = { 'Side pods': [['pods', 'Pod pairs', 0, 2]], Engines: [['engines', 'Engines', 1, 8]] };
const GROUPS = ['Dimensions', 'Wings', 'Second wings', 'Fittings', 'Side pods', 'Engines'];
const PROWS = ['none', 'ram', 'mandibles', 'lance', 'trident', 'cannons', 'shield', 'harpoon'];
const FINS = ['none', 'dorsal', 'twin', 'crown', 'keel', 'forked', 'sail'];
// special equipment: [label, how much dearer it makes the ship]
const SYSTEMS = { evade: ['Evasive thrusters (dodges missiles)', 0.2], mend: ['Self-repair', 0.15], lurk: ['Cloaks while holding still', 0.15], lastStand: ['Survives one killing blow', 0.25], intercept: ['First gun shoots down missiles', 0.2], explode: ['Explodes when destroyed', 0.1] };
const MAX_SYSTEMS = 2;
const cleanSystems = (list) => Object.keys(SYSTEMS).filter((k) => Array.isArray(list) && list.includes(k)).slice(0, MAX_SYSTEMS);
const ROLE_NAMES = { interceptor: 'Fighter', bomber: 'Bomber', gunship: 'Corvette', frigate: 'Frigate', capital: 'Capital ship' };

function cleanDesign(d) {
  const blueprint=typeof d?.blueprint==='string' && Object.hasOwn(CONCEPTS,d.blueprint)?d.blueprint:null;
  return {
    ...(blueprint?{version:2,blueprint,drive:DRIVES.includes(d.drive)?d.drive:'stock',
      finish:oneOf(d.finish,['auto',...(blueprint[0]==='H'?['line','militia','engineers','ops']:['vassal','artisans','zealot','silent'])]),
      mirror:!!d.mirror,spacing:num(d.spacing,.7,1.3,1),engineScale:num(d.engineScale,.75,1.25,1),vector:num(d.vector,-20,20,0),
      parts:Array.isArray(d.parts)?d.parts.slice(0,8).map(k=>typeof k==='string'?k:'empty'):[]}:{}),
    hull: oneOf(d?.hull, HULLS), wings: oneOf(d?.wings, WINGS), prow: oneOf(d?.prow, PROWS), fins: oneOf(d?.fins, FINS), paint: oneOf(d?.paint, Object.keys(PAINTS)),
    wings2: oneOf(d?.wings2, WINGS2), tower: oneOf(d?.tower, TOWERS), engineLayout: oneOf(d?.engineLayout, LAYOUTS),
    engines: Math.round(num(d?.engines, 1, 8, 2)), pods: Math.round(num(d?.pods, 0, 2, 0)),
    ...Object.fromEntries(SHAPE.map(([k, , lo, hi, def]) => [k, num(d?.[k], lo, hi, def)])),
    turrets: Math.round(num(d?.turrets, 0, 3, 0)), detail: Math.round(num(d?.detail, 0, 3, 1)),
    spikes: Math.round(num(d?.spikes, 0, 3, 0)), plates: Math.round(num(d?.plates, 0, 3, 0)), trim: Math.round(num(d?.trim, 0, 1, 1)),
  };
}

// where the engines sit: [across, up] in hull units
function engineSpots(layout, n) {
  const row = [[0], [0.42, -0.42], [0, 0.65, -0.65], [0.35, -0.35, 1, -1], [0, 0.45, -0.45, 1, -1], [0.28, -0.28, 0.74, -0.74, 1.2, -1.2],
    [0, 0.42, -0.42, 0.84, -0.84, 1.26, -1.26], [0.2, -0.2, 0.6, -0.6, 1.0, -1.0, 1.4, -1.4]][n - 1];
  if (layout === 'arc' && n > 1) return row.map((_,i) => {
    const a = Math.PI * (i / (n - 1) - 0.5);
    return [Math.sin(a) * 1.1, Math.cos(a) * 0.75 - 0.22];
  });
  if (layout === 'chevron') return row.map(v => [v, Math.abs(v) * 0.75 - 0.32]);
  if (layout === 'stack') return row.map((v) => [0, v * 0.8]);
  if (layout === 'ring' && n > 1) return row.map((_, i) => { const a = (i / n) * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * 0.62, Math.sin(a) * 0.62]; });
  if (layout === 'banks' && n > 1) {
    const top = Math.ceil(n / 2);
    return row.map((_, i) => { const up = i < top, k = up ? i : i - top, count = up ? top : n - top; return [(k - (count - 1) / 2) * 0.6, up ? 0.3 : -0.3]; });
  }
  return row.map((v) => [v, 0]);
}

// geometry is drawn about 2 units in radius and scaled to the ship class
function customModel(design, radius = 2) {
  const d = cleanDesign(design);
  if(d.blueprint)return yardModel(d,radius);
  return (m) => {
    const L = d.length, W = d.width, H = d.height;
    // the whole ship: a thicker or thinner nose and tail, then stretched to its dimensions
    const whole = ([x, y, z]) => {
      const t = Math.max(-1, Math.min(1, x / 3)), k = t > 0 ? 1 + (d.nose - 1) * t : 1 - (d.tail - 1) * t;
      return [x * L, y * k * H, z * k * W];
    };
    // one part: sized about its own anchor point, then moved
    const part = (name, size = [1, 1, 1], anchor = [0, 0, 0], move = [0, 0, 0], bend = null) => {
      if (!PARTS[name]) return;
      m.shaped((p) => {
        const q = [0, 1, 2].map((i) => (p[i] - anchor[i]) * size[i] + anchor[i] + move[i]);
        if (bend) bend(q);
        return whole(q);
      }, Math.min(size[1] * H, size[2] * W), () => PARTS[name](m));
    };
    // wings sweep and tilt further the further out they reach
    const bend = (q) => {
      const out = Math.max(0, Math.abs(q[2]) - 0.4);
      q[0] -= d.sweep * out;
      q[1] += d.dihedral * out;
    };
    part(`hull_${d.hull}`);
    part('cockpit');
    part(`wings_${d.wings}`, [d.wingChord, 1, d.wingSpan], [-0.6, 0, 0], [d.wingPos, d.wingLift, 0], bend);
    part(`wings_${d.wings2}`, [d.wing2Size, d.wing2Size, d.wing2Size], [-0.6, 0, 0], [d.wing2Pos, d.wing2Lift, 0], bend);
    part(`prow_${d.prow}`, [d.prowSize, d.prowSize, d.prowSize], [1.6, 0, 0]);
    part(`fins_${d.fins}`, [d.finSize, d.finSize, d.finSize], [-1.5, 0.3, 0]);
    part(`tower_${d.tower}`, [d.towerSize, d.towerSize, d.towerSize], [-0.6, 0.35, 0], [d.towerPos, 0, 0]);
    if (d.spikes) part(`spikes${d.spikes}`);
    if (d.plates) part(`plates${d.plates}`);
    if (d.trim) part('trim');
    // small copies of the hull carried out to the sides
    for (let i = 0; i < d.pods; i++) {
      const k = 0.36 * d.podSize, x = -0.4 - 0.5 * i, at = (1.7 + 1.2 * i) * d.podSpread;
      for (const side of [1, -1]) {
        part(`hull_${d.hull}`, [k * 1.25, k, k], [0, 0, 0], [x, 0, at * side]);
        m.shaped(whole, 1, () => m.box(x, 0, (at * side) / 2, 0.3, 0.12, at, 3));
        const p = whole([x - 2.2 * k * 1.25, 0, at * side]);
        m.nozzle(p[0], p[1], p[2], 0.24 * d.podSize, 0.45);
      }
    }
    const n = d.engines, size = [0.42, 0.3, 0.27, 0.23, 0.2, 0.18, 0.17, 0.16][n - 1] * d.engineSize;
    for (const [z, y] of engineSpots(d.engineLayout, n)) {
      const p = whole([-2.15, y * d.engineSpread, z * d.engineSpread]);
      m.nozzle(p[0], p[1], p[2], size, 0.7);
    }
    for (let i = 0; i < d.turrets; i++) m.turret(0.9 - i * 0.9, 0.55 * H, (i % 2 ? -0.35 : 0.35) * (i > 0), 0.55, 1);
    for (let i = 0; i < d.detail; i++) m.greeble(300 + i, -1.5 * L, 0.6 * L, -0.5 * W, 0.5 * W, 0.36 * H + i * 0.03, 10, 0.2);
    if (d.detail > 1) m.antenna(-1.2, 0.45 * H, -0.25, 0.9);
    // scale to the ship's size
    const k = radius / 2.4;
    for (let i = 0; i < m.out.length; i += 7) { m.out[i] *= k; m.out[i + 1] *= k; m.out[i + 2] *= k; }
    for (const e of m.engines) for (let i = 0; i < 4; i++) e[i] *= k;
  };
}

// how long, wide and tall a design comes out
function dimensions(design, radius) {
  const { data } = buildModel(customModel(design, radius), true, radius);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += 7) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], data[i + k]); hi[k] = Math.max(hi[k], data[i + k]); }
  return { length: hi[0] - lo[0], width: hi[2] - lo[2], height: hi[1] - lo[1] };
}

// turn a design into the stats the simulation uses; better stats and guns cost more
function makeShip(spec, weapons) {
  const design=cleanDesign(spec.design), yard=design.blueprint && yardBase(design.blueprint);
  const faction = yard?.faction || (Object.hasOwn(DATA.factions, spec.faction) ? spec.faction : 'human');
  const role = yard?.role || oneOf(spec.role, Object.keys(ROLE_NAMES));
  const roleIndex = Object.keys(ROLE_NAMES).indexOf(role);
  const base = yard || DATA.ships[DATA.factions[faction].units[roleIndex]];
  const tune = Object.fromEntries(['armor', 'shield', 'speed', 'agility', 'sensors'].map((k) => [k, num(spec.tune?.[k], 0.7, 1.4, 1)]));
  const systems = cleanSystems(spec.systems);
  const hardpoints = Math.round(num(spec.hardpoints, 0, 2, 0));
  const known = { ...DATA.weapons, ...weapons };
  // extra hardpoints sit out on the wings
  const mounts = [...base.weapons];
  for (let i = 0; i < hardpoints; i++) mounts.push({ weapon: base.weapons[0].weapon, at: [0.25 * base.radius, 0.1, (i ? -0.5 : 0.5) * base.radius] });
  const size = design.size;
  const rounded = (v) => Math.round(v * 1000) / 1000;
  const tough = rounded(size ** 1.2), quick = rounded(size ** -0.25), dear = rounded(size ** 1.1);
  if(yard)design.parts=mounts.map((m,i)=>{
    const id=spec.guns?.[i]??design.parts[i];
    return partConflict(base,i,id)?(base.weapons[i]?.weapon||'empty'):id;
  });
  const guns = yard ? design.parts.map((weapon,i)=>mountData(design,i,weapon,Math.round(base.radius*size*100)/100)).filter(g=>g.weapon!=='empty') : mounts.map((m, i) => ({ weapon: Object.hasOwn(known, spec.guns?.[i]) ? spec.guns[i] : m.weapon, at: m.at.map((v) => v * size) }));
  // faction guns are stored without their faction suffix
  const points = guns.reduce((a, g) => a + weaponPoints(known[g.weapon] || DATA.weapons[`${g.weapon}_${faction}`]), 0);
  const standard = base.weapons.reduce((a, g) => a + weaponPoints(DATA.weapons[g.weapon] || DATA.weapons[`${g.weapon}_${faction}`]), 0);
  const equipment = systems.reduce((a, s) => a + SYSTEMS[s][1], 0);
  const power = (0.4 + 0.6 * (points / standard)) * tune.armor ** 0.55 * tune.shield ** 0.45 * tune.speed ** 0.35 * tune.agility ** 0.15 * tune.sensors ** 0.1 * (1 + equipment);
  const k = Math.max(0.5, power * dear);
  const cost = { alloy: Math.round((base.cost.alloy * k * 1.05) / 10) * 10, flux: Math.round((base.cost.flux * k) / 10) * 10 };
  return {
    ...base, name: word(spec.name, 'New ship'), faction, role, custom: true,
    radius: Math.round(base.radius * size * 100) / 100,
    hull: Math.round(base.hull * tune.armor * tough), armor: Math.round(base.armor * tune.armor), shield: Math.round(base.shield * tune.shield * tough),
    speed: Math.round(base.speed * tune.speed * quick * 10) / 10, turn: base.turn * tune.speed * tune.agility * quick, accel: base.accel * tune.speed * tune.agility * quick,
    sight: Math.round(base.sight * tune.sensors), systems, hardpoints,
    cost, buildTime: Math.round(base.buildTime * k), weapons: guns, design, tune, power: k,
  };
}

// content that came from a file, another player or an old version is rebuilt field by field
function cleanCustom(custom) {
  const out = { weapons: {}, ships: {} };
  for (const [id, w] of Object.entries(custom?.weapons || {}).slice(0, 40)) if (safeId(id, 'w')) out.weapons[id] = cleanWeapon(w);
  for (const [id, s] of Object.entries(custom?.ships || {}).slice(0, 24)) {
    if (!safeId(id, 's')) continue;
    const ship = makeShip({ ...s, guns: s.design?.blueprint?s.design.parts:s.weapons?.map((g) => g.weapon) }, out.weapons);
    out.ships[id] = { ...ship, model: id };
  }
  return out;
}

// ---------------------------------------------------------------- maps
const ENV_NAMES = { azure: 'Azure (living world)', city: 'Inhabited world', siege: 'Under siege', ringed: 'Ringed giant', ember: 'Ember (lava world)', void: 'Void (ice world)' };
function cleanMap(m) {
  const size = num(m?.size, 250, 850, 420);
  const point = (p) => ({ x: Math.round(num(p?.x, -size, size, 0)), z: Math.round(num(p?.z, -size, size, 0)) });
  const starts = (Array.isArray(m?.starts) ? m.starts : []).slice(0, 8).map(point);
  while (starts.length < 2) starts.push(point({ x: starts.length ? size * 0.7 : -size * 0.7, z: 0 }));
  return {
    id: word(m?.id, 'map'), name: word(m?.name, 'Custom map'), size, env: oneOf(m?.env, Object.keys(ENV_NAMES)), seed: num(m?.seed, 0, 1e9, 1) | 0, starts,
    nodes: (Array.isArray(m?.nodes) ? m.nodes : []).slice(0, 90).map((n) => ({ ...point(n), kind: oneOf(n?.kind, ['alloy', 'flux']), amount: num(n?.amount, 500, 30000, 6000) })),
  };
}

// ---------------------------------------------------------------- shared pieces
function slider(key, label, value, lo, hi, step) {
  return `<label class="slider"><span>${label}</span><input type="range" data-key="${key}" min="${lo}" max="${hi}" step="${step}" value="${value}"><output>${value}</output></label>`;
}
const pick = (key, label, value, choices) => `<label class="slider"><span>${label}</span><select data-key="${key}">${choices.map(([v, l]) => option(v, l, value)).join('')}</select></label>`;
const text = (key, label, value) => `<label class="slider"><span>${label}</span><input type="text" maxlength="24" data-key="${key}" value="${esc(value)}"></label>`;

// saved items of one kind, with load and delete buttons
function library(entries, current, kind) {
  if (!entries.length) return '<p class="dim">Nothing saved yet.</p>';
  return `${entries.length > 1 ? sortSelect(kind) : ''}<div class="library">${sortEntries(kind, entries).map(([id, item]) => `<span class="${id === current ? 'active' : ''}"><button data-load="${id}">${esc(item.name)}</button><button data-remove="${id}" title="Delete">×</button></span>`).join('')}</div>`;
}
const shareBox = '<details><summary>Export / import as text</summary><textarea id="shareText" placeholder="Paste here to import"></textarea><div class="row"><button id="exportBtn">Export</button><button id="importBtn">Import</button></div></details>';
function wireShare(root, exportValue, importValue) {
  const box = root.querySelector('#shareText');
  root.querySelector('#exportBtn').onclick = () => { box.value = JSON.stringify(exportValue()); box.select(); };
  root.querySelector('#importBtn').onclick = () => {
    try {
      if (box.value.length > 200000) throw new Error('too large');
      importValue(JSON.parse(box.value));
    } catch { box.value = 'That text could not be read.'; }
  };
}
// sliders, selects and text boxes write straight into the item being edited
function wireFields(root, apply) {
  const panel = root.querySelector('.box');
  panel.addEventListener('input', (e) => {
    const key = e.target.dataset.key;
    if (!key) return;
    if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value;
    apply(key, e.target.type === 'checkbox' ? e.target.checked : e.target.value, e.type);
  });
}

// ---------------------------------------------------------------- live previews
async function openPreview(custom, env = 'void', faction = 'human') {
  const map = { ...DATA.maps.duel, env, nodes: [], starts: [{ x: 0, z: 0 }, { x: 60, z: 0 }] };
  const players = [0, 1].map((i) => ({ faction: 'human', team: i, color: i, control: 'none', name: '' }));
  players[0].faction = faction;
  players[0].color = DATA.factions[faction].color;
  G.preview = true;
  G.me = 0;
  await prepare({ mode: 'range', map, seed: 7, cap: 500, custom, players });
}
// the camera is placed when an editor is first opened; after that it stays where you put it
let framed = null;

// looking around the preview with the mouse: right-drag turns and tilts, middle-drag moves,
// the wheel zooms, WASD moves and Q/E turn (input.js). The ship turns by itself until you take the camera.
const editorCam = { spin: true, drag: null };
addEventListener('pointerdown', (e) => {
  if (!G.preview || (e.button !== 1 && e.button !== 2) || e.target.closest?.('#menu .box')) return;
  e.preventDefault();
  editorCam.drag = { button: e.button, x: e.clientX, y: e.clientY };
  editorCam.spin = false;
});
addEventListener('pointermove', (e) => {
  const d = editorCam.drag;
  if (!d) return;
  if (d.button === 2) {
    cam.yaw += (e.clientX - d.x) * 0.005;
    cam.pitch = clamp(cam.pitch + (e.clientY - d.y) * 0.004, 0.3, 1.45);
  } else {
    // the ground stays under the pointer
    const from = groundAt(d.x, d.y), to = groundAt(e.clientX, e.clientY);
    if (from && to) cam.x += clamp(from.x - to.x, -80, 80), cam.z += clamp(from.z - to.z, -80, 80);
  }
  d.x = e.clientX; d.y = e.clientY;
});
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { editorCam.drag = null; });
function frameCamera(editor, size, place) {
  if (framed?.editor !== editor) { Object.assign(cam, place); editorCam.spin = true; }
  // a much bigger or smaller class of ship: same angle, pulled back or moved in to match
  else if (editor === 'ships' && framed.size !== size) cam.dist = cam.wantDist = cam.wantDist * (size / framed.size);
  framed = { editor, size, home: place.wantDist, fire: editor === 'ships' && fireTest };
}
function closePreview() {
  if (!G.preview) return;
  G.preview = false;
  framed = null;
  editorCam.drag = null;
  view.shift = 0;
  menuBattle();
}

// ---------------------------------------------------------------- weapon creator
let weaponDraft = null, weaponId = null, rangeInfo = null;

const targetDummy = (name, size, radius, cls) => ({ ...DATA.ships.longbow, name, size, fighter: false, squad: 1, radius, weapons: [], speed: 0, turn: 0, accel: 0, hull: 1e6, armor: 0, shield: 0, shieldRegen: 0, sight: 0, model: cls, custom: false });
function firingRange() {
  const w = { ...weaponDraft };
  const custom = {
    weapons: { w_test: w },
    ships: {
      s_gun: { ...DATA.ships.sawback, squad: 1, speed: 0, turn: 3, sight: 250, radius: 4.4, weapons: [{ weapon: 'w_test', at: [2.5, 0.8, 0] }], model: 'sawback' },
      s_big: targetDummy('Target hulk', 'large', 10, 'hammerhead'), s_mid: targetDummy('Target barge', 'medium', 4.4, 'talon'),
    },
  };
  openPreview(custom).then(() => {
    const sim = G.sim;
    const reach = w.range * 0.7;
    sim.spawn(0, 's_gun', -reach / 2, 0, 0);
    sim.spawn(1, 's_big', reach / 2, 0, Math.PI);
    sim.spawn(1, 's_mid', reach / 2 - 6, 16, Math.PI);
    sim.spawn(1, 's_mid', reach / 2 - 6, -16, Math.PI);
    rangeInfo = { start: 0, last: 3e6, total: 0, time: 0 };
    view.shift = -0.42;
    frameCamera('weapons', 0, { x: 0, z: 0, yaw: -Math.PI / 2, pitch: 0.7, dist: reach * 1.6 + 40, wantDist: reach * 1.6 + 40 });
  });
}
// damage per second actually landing on the targets
function updateRange(dt) {
  if (!rangeInfo || !G.sim || G.sim.mode !== 'range') return;
  const targets = G.sim.ships.filter((s) => s.p === 1);
  const hp = targets.reduce((a, s) => a + s.hull, 0);
  const out = $('dps');
  if (!out || !targets.length) return;
  if (hp < rangeInfo.last) rangeInfo.total += rangeInfo.last - hp;
  rangeInfo.last = hp;
  rangeInfo.time += dt;
  if (rangeInfo.time > 1) out.textContent = `${Math.round(rangeInfo.total / rangeInfo.time)} damage per second on the targets`;
}

screens.weapons = {
  side: true,
  html() {
    weaponDraft ||= cleanWeapon({ ...DATA.weapons.c_laser, name: 'New weapon' });
    const w = weaponDraft, lib = customContent();
    const uses = (types) => !types || types.includes(w.type);
    return `<h2>Weapon creator</h2>
      <p class="dim">Click a number to type it, double-click a slider to reset it. Camera: WASD, Q and E or right-drag, scroll.</p>
      <div class="row">${Object.keys(PRESETS).map((n) => `<button data-preset="${n}">${n}</button>`).join('')}</div>
      ${text('name', 'Name', w.name)}
      ${pick('type', 'Weapon type', w.type, WEAPON_TYPES.map((t) => [t, t]))}
      ${pick('damageType', 'Damage type', w.damageType, DAMAGE_TYPES.map((t) => [t, t]))}
      <p class="dim">Against shields / armour / hull: ${DAMAGE_TABLE[w.damageType].map((v) => `${Math.round(v * 100)}%`).join(' / ')}</p>
      ${Object.entries(WEAPON_FIELDS).filter(([, f]) => uses(f[4])).map(([k, [label, lo, hi, step]]) => slider(k, label, w[k] ?? lo, lo, hi, step)).join('')}
      ${pick('focus', 'Best against', focusOf(w.vs), Object.entries(FOCUS).map(([k, [label]]) => [k, label]))}
      <h3>Effects</h3>
      <div class="checks">${Object.entries(EFFECT_FIELDS).map(([k, [label]]) => `<label><input type="checkbox" data-key="fx.${k}" ${w.effects[k] ? 'checked' : ''}> ${label}</label>`).join('')}${w.type === 'beam' ? '' : `<label><input type="checkbox" data-key="through" ${w.through ? 'checked' : ''}> Shots pass through targets</label>`}</div>
      <h3>Appearance</h3>
      <label class="slider"><span>Colour</span><input type="color" data-key="color" value="${hex(w.visual.color)}"></label>
      ${w.type === 'missile' ? `<label class="slider"><span>Trail colour</span><input type="color" data-key="trail" value="${hex(w.visual.trail || w.visual.color)}"></label>` : ''}
      ${Object.entries(LOOK_FIELDS).map(([k, [label, lo, hi, step]]) => slider(`v.${k}`, label, w.visual[k], lo, hi, step)).join('')}
      <h3>Your weapons</h3>${library(Object.entries(lib.weapons), weaponId, 'weapons')}${shareBox}
      ${editBar('weapons', `<p><b id="points">Power ${Math.round(weaponPoints(w))}</b> <span class="dim">A standard fighter gun is about 13. More power makes ships dearer.</span></p><p id="dps" class="dim">Measuring…</p>`)}`;
  },
  wire(root) {
    const redraw = () => { showScreen('weapons'); };
    if (!G.preview) firingRange();
    let pending = 0;
    const refire = () => { clearTimeout(pending); pending = setTimeout(firingRange, 250); };
    wireFields(root, (key, value) => {
      const w = weaponDraft;
      if (key === 'color' || key === 'trail') w.visual[key] = unhex(value);
      else if (key.startsWith('fx.')) w.effects[key.slice(3)] = value ? EFFECT_FIELDS[key.slice(3)][1] : 0;
      else if (key.startsWith('v.')) w.visual[key.slice(2)] = +value;
      else if (key === 'focus') w.vs = [...FOCUS[value][1]];
      else if (key === 'through') w.through = !!value;
      else w[key] = key === 'name' || key === 'type' || key === 'damageType' ? value : +value;
      if (key === 'name') return;
      weaponDraft = cleanWeapon(w);
      root.querySelector('#points').textContent = `Power ${Math.round(weaponPoints(weaponDraft))}`;
      refire();
      if (key === 'type' || key === 'damageType') redraw();
    });
    root.querySelectorAll('[data-preset]').forEach((b) => (b.onclick = () => { weaponDraft = cleanWeapon({ ...PRESETS[b.dataset.preset](), name: weaponDraft.name }); weaponId = null; redraw(); refire(); }));
    root.querySelector('#save').onclick = () => {
      const lib = customContent();
      weaponId ||= newId('w');
      lib.weapons[weaponId] = cleanWeapon(weaponDraft);
      store.set('custom', lib);
      redraw();
    };
    root.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => { weaponId = b.dataset.load; weaponDraft = cleanWeapon(customContent().weapons[weaponId]); redraw(); refire(); }));
    root.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => {
      const lib = customContent();
      delete lib.weapons[b.dataset.remove];
      store.set('custom', cleanCustom(lib));
      if (weaponId === b.dataset.remove) weaponId = null;
      redraw();
    }));
    wireShare(root, () => ({ weapon: weaponDraft }), (data) => { weaponDraft = cleanWeapon(data.weapon); weaponId = null; redraw(); refire(); });
    wireEditor(root, 'weapons');
  },
};

// ---------------------------------------------------------------- ship builder
let shipSpec = null, shipId = null;
// designs before each Random press (so one can be taken back), when the shape on screen last changed, and whether it is locked
let designHistory = [], designSince = Date.now(), designSig = '', designLocked = false;
// Locks belong to the current draft, separate from the ship's stats and undo history.
const shipSliderLocks = new Set();
function wireShipLocks(root) {
  for (const input of root.querySelectorAll('.slider input[type=range]')) {
    const key = input.dataset.key;
    const row = input.closest('.slider');
    const wrapper = document.createElement('div');
    wrapper.className = 'shipSlider';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.lockSlider = key;
    button.setAttribute('aria-label', 'Lock ' + row.querySelector('span').textContent + ' during Random shape');
    button.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="9" width="12" height="9" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3"/><path d="M10 13v1.5"/></svg>';
    const update = () => {
      const locked = shipSliderLocks.has(key);
      button.setAttribute('aria-pressed', String(locked));
      button.classList.toggle('active', locked);
      button.title = locked ? 'Unlock for Random shape' : 'Keep this value during Random shape';
    };
    button.onclick = () => {
      if (shipSliderLocks.has(key)) shipSliderLocks.delete(key);
      else shipSliderLocks.add(key);
      update();
    };
    update();
    row.replaceWith(wrapper);
    wrapper.append(row, button);
  }
}
const LOCK_AFTER = 10000;
const freshShip = () => ({ name: 'New ship', faction: 'human', role: 'interceptor', design: cleanDesign({ detail: 1 }), tune: { armor: 1, shield: 1, speed: 1, agility: 1, sensors: 1 }, guns: [], systems: [], hardpoints: 0 });
// a random shape, for inspiration
function randomDesign(random = Math.random, originalCatalog = false) {
  // Previously saved lobby seeds select by index. Keep their original pool sizes.
  const any = (list, originalCount) => list[(random() * (originalCatalog ? originalCount : list.length)) | 0];
  const between = (lo, hi) => Math.round((lo + random() * (hi - lo)) * 20) / 20;
  const chance = (p) => random() < p;
  const some = (keys) => Object.fromEntries(SHAPE.filter(([k]) => keys.includes(k)).map(([k, , lo, hi, def]) => [k, between(def + (lo - def) * 0.5, def + (hi - def) * 0.5)]));
  return cleanDesign({ hull: any(HULLS,15), wings: any(WINGS,15), prow: any(PROWS,6), fins: any(FINS,5), paint: any(Object.keys(PAINTS),7), engines: 1 + ((random() * 4) | 0),
    wings2: chance(0.3) ? any(WINGS2,15) : 'none', tower: chance(0.5) ? any(TOWERS,5) : 'none', engineLayout: any(LAYOUTS,4), pods: chance(0.25) ? 1 : 0,
    ...some(['length', 'width', 'height', 'nose', 'tail', 'wingSpan', 'wingChord', 'wingPos', 'sweep', 'dihedral', 'wing2Size', 'wing2Pos', 'prowSize', 'finSize', 'engineSize']),
    turrets: (random() * 3) | 0, detail: 1 + ((random() * 2) | 0), spikes: (random() * 4) | 0, plates: (random() * 4) | 0, trim: 1 });
}

function showShip() {
  const lib = customContent();
  const ship = makeShip(shipSpec, lib.weapons);
  const custom = { weapons: lib.weapons, ships: { s_view: { ...ship, squad: 1, speed: 0, turn: 0, weapons: fireTest ? ship.weapons : [], model: 's_view', ...(fireTest && { sight: 260 }) } } };
  if (fireTest) custom.ships.s_big = targetDummy('Target hulk', 'large', 10, 'hammerhead');
  const known = { ...DATA.weapons, ...lib.weapons };
  fireGap = Math.max(ship.radius * 2 + 24, Math.min(110, ...ship.weapons.map((g) => (known[g.weapon] || DATA.weapons[`${g.weapon}_${ship.faction}`]).range * 0.75)));
  openPreview(custom, 'azure', ship.faction).then(() => {
    if (currentScreen !== 'ships' || G.setup.custom !== custom) return;
    addShipMesh('s_view', customModel(ship.design, ship.radius), ship.radius);
    G.sim.spawn(0, 's_view', 0, 0, 0);
    rangeInfo = null;
    if (fireTest) {
      G.sim.spawn(1, 's_big', fireGap, 0, Math.PI);
      rangeInfo = { start: 0, last: 1e6, total: 0, time: 0 };
    }
    view.shift = -0.42;
    let reach = ship.radius * 6 * Math.max(1, ship.design.length * 0.8, ship.design.width * 0.8) + 4;
    if (fireTest) reach = Math.max(reach, fireGap * 1.7);
    if (framed?.fire !== fireTest) cam.x = fireOffset(), cam.z = 0;
    frameCamera('ships', reach, { x: fireOffset(), z: 0, yaw: -2.3, pitch: 0.55, dist: reach, wantDist: reach });
  });
}

screens.ships = {
  side: true,
  html() {
    shipSpec ||= freshShip();
    const s = shipSpec, lib = customContent(), ship = makeShip(s, lib.weapons);
    // the clock for the lock starts again whenever the shape changes
    const sig = JSON.stringify(s.design);
    if (sig !== designSig) { designSig = sig; designSince = Date.now(); }
    const lockReady = Date.now() - designSince >= LOCK_AFTER;
    const d = ship.design;
    const known = { ...DATA.weapons, ...lib.weapons };
    const guns = sortEntries('mounts', Object.entries(known).filter(([id, w]) => !/^(pd|heavy|battery)_/.test(id) && w)).map(([id, w]) => [id, `${w.name}${id.startsWith('w_') ? ' (yours)' : ''} · ${Math.round(weaponPoints(w))}`]);
    return `<h2>Ship builder</h2>
      <p class="dim">Hover over an option to preview it. Click a number to type it, double-click a slider to reset it. Camera: WASD, Q and E or right-drag, scroll.</p>
      ${text('name', 'Name', s.name)}
      <button data-go="conceptHangar">Concept hangar</button>
      ${d.blueprint?yardControls(ship):`      ${pick('faction', 'Faction', s.faction, Object.entries(DATA.factions).map(([id, f]) => [id, f.name]))}
      ${pick('role', 'Class', s.role, Object.entries(ROLE_NAMES))}
`}
      <h3>Shape</h3>
      <div class="row"><button id="random" ${designLocked ? 'disabled title="Unlock the shape first"' : 'title="A random design; Undo takes it back"'}>Random shape</button>
        <button id="undoRandom" ${designHistory.length ? '' : 'disabled'}>Undo random (${designHistory.length})</button>
        <button id="lock" class="${designLocked ? 'active' : ''}" ${designLocked || lockReady ? '' : 'disabled'} title="Stops Random replacing a shape you like">${designLocked ? 'Locked: unlock' : 'Lock this shape'}</button></div>
      <p class="dim" id="lockHint">${designLocked ? 'Locked: Random cannot replace this shape. You can still adjust it.' : lockReady ? '' : 'You can lock a shape once you have looked at it for 10 seconds.'}</p>
      <p class="dim">Use a padlock to keep a slider’s value during Random shape. You can still adjust it by hand.</p>
      ${d.blueprint?'':`      ${pick('d.hull', 'Hull', d.hull, HULLS.map((h) => [h, h]))}
      ${pick('d.paint', 'Hull paint', d.paint, Object.entries(PAINTS).map(([k, [label]]) => [k, label]))}
      ${GROUPS.map((group) => `<h3>${group}</h3>`
        + (PICKS[group] || []).map(([k, label, list]) => pick(`d.${k}`, label, d[k], (list || (k === 'prow' ? PROWS : FINS)).map((h) => [h, h]))).join('')
        + (COUNTS[group] || []).map(([k, label, lo, hi]) => slider(`d.${k}`, label, d[k], lo, hi, 1)).join('')
        + SHAPE.filter((r) => r[5] === group).map(([k, label, lo, hi]) => slider(`d.${k}`, label, d[k], lo, hi, 0.05)).join('')
        + (group === 'Dimensions' ? (({ length, width, height }) => `<p class="dim">Measures ${length.toFixed(1)} long, ${width.toFixed(1)} wide, ${height.toFixed(1)} tall. Overall size also changes toughness, speed and price; the rest is looks only.</p>`)(dimensions(d, ship.radius)) : '')).join('')}
      <h3>Details</h3>
      ${slider('d.spikes', 'Spines', d.spikes, 0, 3, 1)}${slider('d.plates', 'Armour plating', d.plates, 0, 3, 1)}${slider('d.trim', 'Running lights', d.trim, 0, 1, 1)}
      ${slider('d.turrets', 'Turret fittings', d.turrets, 0, 3, 1)}${slider('d.detail', 'Surface detail', d.detail, 0, 3, 1)}
`}
      <h3>Performance</h3>
      ${slider('t.armor', 'Armour', s.tune.armor, 0.7, 1.4, 0.05)}${slider('t.shield', 'Shields', s.tune.shield, 0.7, 1.4, 0.05)}${slider('t.speed', 'Speed', s.tune.speed, 0.7, 1.4, 0.05)}
      ${slider('t.agility', 'Agility', s.tune.agility ?? 1, 0.7, 1.4, 0.05)}${slider('t.sensors', 'Sensor range', s.tune.sensors ?? 1, 0.7, 1.4, 0.05)}
      <h3>Systems (up to ${MAX_SYSTEMS})</h3>
      <div class="checks">${Object.entries(SYSTEMS).map(([k, [label]]) => `<label><input type="checkbox" data-key="s.${k}" ${s.systems?.includes(k) ? 'checked' : ''} ${!s.systems?.includes(k) && s.systems?.length >= MAX_SYSTEMS ? 'disabled' : ''}> ${label}</label>`).join('')}</div>
      <h3>Weapons</h3>
      ${sortSelect('mounts', 'Order weapons by')}
      ${slider('hardpoints', 'Extra gun mounts', s.hardpoints || 0, 0, 2, 1)}
      ${d.blueprint?yardWeapons(ship):ship.weapons.map((g, i) => pick(`g.${i}`, `Mount ${i + 1}`, g.weapon, guns)).join('')}
      <h3>Your ships</h3>${library(Object.entries(lib.ships), shipId, 'ships')}${shareBox}
      <p class="dim">Saved ships appear in the build panel for that faction.</p>
      ${editBar('ships', `<div id="shipBar">${shipBar(ship)}</div>`)}`;
  },
  wire(root) {
    const redraw = () => showScreen('ships');
    wireShipLocks(root);
    wireShipPickers(root);
    if(shipSpec.design.blueprint)wireYard(root,redraw);
    if (!G.preview) showShip();
    let pending = 0;
    const reshow = () => { clearTimeout(pending); pending = setTimeout(showShip, 200); };
    wireFields(root, (key, value, type) => {
      const s = shipSpec;
      const [group, field] = key.includes('.') ? key.split('.') : ['', key];
      if (key==='d.mirror')s.design.mirror=!!value;
      else if (group === 'd') s.design[field] = ['hull', 'wings', 'wings2', 'prow', 'fins', 'paint', 'tower', 'engineLayout','drive','finish'].includes(field) ? value : +value;
      else if (group === 's') s.systems = cleanSystems(value ? [...(s.systems || []), field] : (s.systems || []).filter((k) => k !== field));
      else if (field === 'hardpoints') s.hardpoints = +value;
      else if (group === 't') s.tune[field] = +value;
      else if (group === 'g' && s.design.blueprint)changePart(s,+field,value);
      else if (group === 'g') s.guns[+field] = value;
      else s[field] = value;
      if (field === 'name') return;
      if (field === 'faction' || field === 'role') s.guns = [];
      root.querySelector('#shipBar').innerHTML = shipBar(makeShip(s, customContent().weapons));
      reshow();
      // sliders redraw the numbers once released
      clearTimeout(screens.ships.later);
      screens.ships.later = setTimeout(() => { if (currentScreen === 'ships' && !activeShipPicker) redraw(); }, 350);
    });
    root.querySelector('#save').onclick = () => {
      const lib = customContent();
      shipId ||= newId('s');
      lib.ships[shipId] = { ...makeShip(shipSpec, lib.weapons), model: shipId };
      store.set('custom', lib);
      redraw();
    };
    const load = (ship) => {
      yardUndo=[];
      shipSliderLocks.clear();
      shipSpec = { name: ship.name, faction: ship.faction, role: ship.role, design: cleanDesign(ship.design), tune: { ...ship.tune }, guns: ship.design?.parts || ship.weapons.map((g) => g.weapon), systems: cleanSystems(ship.systems), hardpoints: ship.hardpoints || 0 };
    };
    root.querySelector('#random').onclick = () => {
      if (designLocked) return;
      designHistory.push(structuredClone(shipSpec.design));
      if (designHistory.length > 30) designHistory.shift();
      const next = shipSpec.design.blueprint?rollBlueprint(shipSpec.design):randomDesign();
      // Random shape only replaces design fields. Tuning and mounts stay intact.
      for (const key of shipSliderLocks) {
        if (key.startsWith('d.')) next[key.slice(2)] = shipSpec.design[key.slice(2)];
      }
      shipSpec.design = next;
      redraw(); reshow();
    };
    root.querySelector('#undoRandom').onclick = () => { if (designHistory.length) { shipSpec.design = designHistory.pop(); redraw(); reshow(); } };
    root.querySelector('#lock').onclick = () => { designLocked = !designLocked; redraw(); };
    // the lock button wakes up on its own once the shape has been on screen long enough
    clearTimeout(screens.ships.lockTimer);
    const wait = designSince + LOCK_AFTER - Date.now();
    if (!designLocked && wait > 0) screens.ships.lockTimer = setTimeout(() => { if (currentScreen === 'ships') {
      const lock = $('lock');
      lock.disabled = false;
      $('lockHint').textContent = '';
    } }, wait + 60);
    root.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => { shipId = b.dataset.load; load(customContent().ships[shipId]); designHistory = []; designLocked = false; redraw(); reshow(); }));
    root.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => {
      const lib = customContent();
      delete lib.ships[b.dataset.remove];
      store.set('custom', lib);
      if (shipId === b.dataset.remove) shipId = null;
      redraw();
    }));
    wireShare(root, () => ({ ship: makeShip(shipSpec, customContent().weapons), weapons: customContent().weapons }), (data) => {
      const lib = customContent();
      Object.assign(lib.weapons, cleanCustom({ weapons: data.weapons }).weapons);
      store.set('custom', lib);
      if(data.blueprint) return openBlueprint(data.blueprint);
      load(makeShip({ ...data.ship, guns: data.ship.design?.parts || data.ship.weapons?.map((g) => g.weapon) }, lib.weapons));
      shipId = null;
      designHistory = []; designLocked = false;
      redraw(); reshow();
    });
    wireEditor(root, 'ships');
  },
};

// ---------------------------------------------------------------- map editor
let mapDraft = null, mapTool = 'alloy', mapSymmetry = 2, mapRich = 1;
const freshMap = () => cleanMap({ id: newId('map'), name: 'My map', size: 420, env: 'azure', starts: [{ x: -300, z: 0 }, { x: 300, z: 0 }], nodes: [] });

const turned = (x, z, i) => {
  const a = (i / mapSymmetry) * TAU;
  return { x: Math.round(x * Math.cos(a) - z * Math.sin(a)), z: Math.round(x * Math.sin(a) + z * Math.cos(a)) };
};
// the start or field under the pointer, with the mirrored ones that should move with it
function mapGrab(x, z) {
  const m = mapDraft, near = (list, p, d) => list.reduce((a, q) => { const far = Math.hypot(q.x - p.x, q.z - p.z); return far < d && (!a || far < a.far) ? { q, far } : a; }, null)?.q;
  const start = near(m.starts, { x, z }, m.size * 0.05), one = start || near(m.nodes, { x, z }, m.size * 0.035);
  if (!one) return null;
  const list = start ? m.starts : m.nodes.filter((n) => n.kind === one.kind), moving = new Map([[one, 0]]);
  for (let i = 1; i < mapSymmetry; i++) {
    const q = near(list, turned(one.x, one.z, i), m.size * 0.03);
    if (q && !moving.has(q)) moving.set(q, i);
  }
  return { moving, dx: one.x - x, dz: one.z - z };
}
// the point and its rotated copies
function mirrored(x, z) {
  const out = [];
  for (let i = 0; i < mapSymmetry; i++) {
    const p = turned(x, z, i);
    if (!out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30)) out.push(p);
  }
  return out;
}
function drawMapCanvas(canvas, ghost) {
  const c = canvas.getContext('2d'), m = mapDraft, w = canvas.width, to = (v) => ((v + m.size) / (2 * m.size)) * w;
  c.fillStyle = '#060c18'; c.fillRect(0, 0, w, w);
  c.strokeStyle = '#14243f'; c.lineWidth = 1;
  for (let v = -m.size; v <= m.size; v += 100) { c.beginPath(); c.moveTo(to(v), 0); c.lineTo(to(v), w); c.moveTo(0, to(v)); c.lineTo(w, to(v)); c.stroke(); }
  for (const n of m.nodes) {
    c.fillStyle = n.kind === 'alloy' ? '#ffaa46' : '#b46eff';
    c.beginPath(); c.arc(to(n.x), to(n.z), 9 * Math.sqrt(clamp(n.amount / (n.kind === 'alloy' ? 7000 : 3500), 0.4, 2.5)), 0, TAU); c.fill();
  }
  c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  m.starts.forEach((s, i) => {
    c.fillStyle = PLAYER_COLORS[i].css;
    c.beginPath(); c.arc(to(s.x), to(s.z), 15, 0, TAU); c.fill();
    c.fillStyle = '#000'; c.fillText(i + 1, to(s.x), to(s.z));
    // what an extractor can be built on in the opening minutes
    c.strokeStyle = PLAYER_COLORS[i].css; c.globalAlpha = 0.25; c.lineWidth = 1.5;
    c.beginPath(); c.arc(to(s.x), to(s.z), (150 / (2 * m.size)) * w, 0, TAU); c.stroke();
    c.globalAlpha = 1;
  });
  if (!ghost) return;
  // where a click would put things
  c.globalAlpha = 0.45;
  c.fillStyle = { alloy: '#ffaa46', flux: '#b46eff', start: '#fff', erase: '#ff5a4a' }[mapTool];
  for (const p of mirrored(ghost.x, ghost.z)) { c.beginPath(); c.arc(to(p.x), to(p.z), mapTool === 'start' ? 15 : mapTool === 'erase' ? w * 0.03 : 9 * Math.sqrt(mapRich), 0, TAU); c.fill(); }
  c.globalAlpha = 1;
}
function editMap(x, z) {
  const m = mapDraft;
  if (mapTool === 'start') {
    const spots = mirrored(x, z);
    if (spots.length > 1) m.starts = spots.slice(0, 8);
    else {
      let best = 0;
      m.starts.forEach((s, i) => { if (Math.hypot(s.x - x, s.z - z) < Math.hypot(m.starts[best].x - x, m.starts[best].z - z)) best = i; });
      m.starts[best] = spots[0];
    }
  } else if (mapTool === 'erase') {
    for (const p of mirrored(x, z)) {
      const near = (q) => Math.hypot(q.x - p.x, q.z - p.z) < m.size * 0.06;
      m.nodes = m.nodes.filter((n) => !near(n));
    }
  } else {
    for (const p of mirrored(x, z)) {
      if (mapTool === 'alloy' || mapTool === 'flux') m.nodes.push({ kind: mapTool, amount: (mapTool === 'alloy' ? 7000 : 3500) * mapRich, ...p });
    }
  }
  mapDraft = cleanMap(m);
}
function mapWarnings(m) {
  const list = [];
  m.starts.forEach((s, i) => {
    if (!m.nodes.some((n) => n.kind === 'alloy' && Math.hypot(n.x - s.x, n.z - s.z) < 150)) list.push(`Start ${i + 1} has no Alloy within reach`);
    if (m.starts.some((t, j) => j > i && Math.hypot(t.x - s.x, t.z - s.z) < 200)) list.push(`Start ${i + 1} is very close to another start`);
  });
  return list.slice(0, 4);
}
function saveMap() {
  const maps = store.get('maps', {});
  maps[mapDraft.id] = cleanMap({ ...mapDraft, seed: mapDraft.seed || ((Math.random() * 1e6) | 0) });
  store.set('maps', maps);
}

screens.maps = {
  wide: true,
  html() {
    mapDraft ||= freshMap();
    const m = mapDraft, warnings = mapWarnings(m);
    return `<h2>Map editor</h2>
      <div class="editor"><div><canvas id="mapCanvas" width="600" height="600"></canvas></div>
      <div class="tools">
        ${text('name', 'Name', m.name)}
        ${pick('env', 'Environment', m.env, Object.entries(ENV_NAMES))}
        ${slider('size', 'Map size', m.size, 250, 850, 10)}
        ${pick('symmetry', 'Mirror placement', mapSymmetry, [[1, 'Off'], [2, '2-way'], [3, '3-way'], [4, '4-way'], [6, '6-way'], [8, '8-way']])}
        ${pick('rich', 'New fields', mapRich, [[0.5, 'Poor (half)'], [1, 'Normal'], [2, 'Rich (double)']])}
        <p class="dim">Choose a tool, then tap the map. Drag anything to move it and its mirrored copies; right-click erases. Rings show what each start can reach.</p>
        <div class="row">${[['alloy', 'Asteroids'], ['flux', 'Nebula'], ['start', 'Start'], ['erase', 'Erase']].map(([v, l]) => `<button data-tool="${v}" class="${mapTool === v ? 'active' : ''}">${l}</button>`).join('')}</div>
        <p class="error">${warnings.map(esc).join('<br>')}</p>
        <h3>Your maps</h3>${library(Object.entries(store.get('maps', {})), m.id, 'maps')}
        <div class="row">${Object.entries(DATA.maps).map(([id, v]) => `<button data-copy-map="${id}">Copy ${esc(v.name)}</button>`).join('')}</div>${shareBox}
      </div></div>${editBar('maps', '', '<button id="play">Save and play</button><button id="new">New</button>')}`;
  },
  wire(root) {
    const redraw = () => showScreen('maps');
    const canvas = root.querySelector('#mapCanvas');
    drawMapCanvas(canvas);
    const at = (e) => {
      const b = canvas.getBoundingClientRect(), size = mapDraft.size;
      return { x: ((e.clientX - b.left) / b.width) * 2 * size - size, z: ((e.clientY - b.top) / b.height) * 2 * size - size };
    };
    let held = null;
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.onpointerdown = (e) => {
      const p = at(e), tool = mapTool;
      if (e.button === 2) mapTool = 'erase';
      held = mapTool === 'erase' ? null : mapGrab(p.x, p.z);
      if (held) { try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ } return; }
      editMap(p.x, p.z);
      mapTool = tool;
      redraw();
    };
    canvas.onpointermove = (e) => {
      const p = at(e);
      if (!held) { canvas.style.cursor = mapTool !== 'erase' && mapGrab(p.x, p.z) ? 'grab' : 'crosshair'; return drawMapCanvas(canvas, p); }
      const lim = mapDraft.size;
      for (const [item, i] of held.moving) {
        const q = turned(p.x + held.dx, p.z + held.dz, i);
        item.x = clamp(q.x, -lim, lim);
        item.z = clamp(q.z, -lim, lim);
      }
      drawMapCanvas(canvas);
    };
    canvas.onpointerup = canvas.onpointercancel = () => { if (held) { held = null; mapDraft = cleanMap(mapDraft); redraw(); } };
    canvas.onpointerleave = () => { if (!held) drawMapCanvas(canvas); };
    wireFields(root, (key, value) => {
      if (key === 'symmetry') { mapSymmetry = +value; return; }
      if (key === 'rich') { mapRich = +value; return; }
      mapDraft[key] = key === 'size' ? +value : value;
      if (key === 'name') return;
      mapDraft = cleanMap(mapDraft);
      drawMapCanvas(canvas);
    });
    root.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => { mapTool = b.dataset.tool; redraw(); }));
    root.querySelector('#save').onclick = () => { saveMap(); redraw(); };
    root.querySelector('#new').onclick = () => { mapDraft = freshMap(); redraw(); };
    root.querySelector('#play').onclick = () => {
      saveMap();
      const d = draft('skirmish');
      d.map = mapDraft.id;
      d.slots = defaultSlots(mapDraft, d.slots);
      store.set('setup.skirmish', { ...matchOptions(d), map: d.map, cap: d.cap, slots: d.slots });
      startMatch(makeSetup(d), 'maps');
    };
    root.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => { mapDraft = cleanMap(store.get('maps', {})[b.dataset.load]); redraw(); }));
    root.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => {
      const maps = store.get('maps', {});
      delete maps[b.dataset.remove];
      store.set('maps', maps);
      redraw();
    }));
    root.querySelectorAll('[data-copy-map]').forEach((b) => (b.onclick = () => {
      const source = DATA.maps[b.dataset.copyMap];
      mapDraft = cleanMap({ ...structuredClone(source), id: newId('map'), name: `${source.name} copy` });
      redraw();
    }));
    wireShare(root, () => ({ map: mapDraft }), (data) => { mapDraft = cleanMap({ ...data.map, id: newId('map') }); redraw(); });
    wireEditor(root, 'maps');
  },
};

// ---------------------------------------------------------------- galaxy editor and conquest
function cleanGalaxy(g) {
  const systems = (Array.isArray(g?.systems) ? g.systems : []).slice(0, 40).map((s, i) => ({
    name: word(s?.name, `System ${i + 1}`), x: num(s?.x, 0, 1, 0.5), y: num(s?.y, 0, 1, 0.5),
    owner: oneOf(s?.owner, ['neutral', 'player', ...Object.keys(DATA.factions)]), level: oneOf(s?.level, ['easy', 'normal', 'hard']),
    map: word(s?.map, 'duel'), env: oneOf(s?.env, Object.keys(ENV_NAMES)),
  }));
  const lanes = (Array.isArray(g?.lanes) ? g.lanes : []).filter((l) => Array.isArray(l) && Number.isInteger(l[0]) && Number.isInteger(l[1]) && l[0] !== l[1] && systems[l[0]] && systems[l[1]]).slice(0, 100);
  return { id: word(g?.id, 'galaxy'), name: word(g?.name, 'Galaxy'), faction: oneOf(g?.faction, Object.keys(DATA.factions)), sub: String(g?.sub || ''), systems, lanes };
}
function defaultGalaxy() {
  const at = (name, x, y, owner, level, map, env) => ({ name, x, y, owner, level, map, env });
  return cleanGalaxy({
    id: 'default', name: 'The Shattered Reach', faction: 'human',
    systems: [
      at('Haven', 0.1, 0.55, 'player', 'easy', 'duel', 'azure'), at('Cinder Gate', 0.3, 0.3, 'alien', 'easy', 'duel', 'ember'),
      at('Mirrorfall', 0.3, 0.78, 'alien', 'easy', 'rings', 'ringed'), at('Anvil', 0.52, 0.52, 'alien', 'normal', 'duel', 'void'),
      at('Pale Hive', 0.72, 0.28, 'alien', 'normal', 'rings', 'void'), at('Scour', 0.72, 0.76, 'alien', 'normal', 'duel', 'ember'),
      at('Conclave Heart', 0.9, 0.5, 'alien', 'hard', 'rings', 'ringed'),
    ],
    lanes: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6], [1, 4], [2, 5]],
  });
}
const galaxies = () => ({ default: defaultGalaxy(), ...store.get('galaxies', {}) });
let galaxyDraft = null, galaxyPick = 0, galaxyMode = 'move';

function drawGalaxy(canvas, g, chosen, reachable) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  c.fillStyle = '#050a16'; c.fillRect(0, 0, w, h);
  const r = makeRng(9);
  for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(200,215,255,${0.1 + r() * 0.5})`; c.fillRect(r() * w, r() * h, 1.5, 1.5); }
  const at = (s) => [s.x * (w - 80) + 40, s.y * (h - 80) + 40];
  c.strokeStyle = '#2b4470'; c.lineWidth = 3;
  for (const [a, b] of g.lanes) { c.beginPath(); c.moveTo(...at(g.systems[a])); c.lineTo(...at(g.systems[b])); c.stroke(); }
  c.textAlign = 'center'; c.font = '13px sans-serif';
  g.systems.forEach((s, i) => {
    const [x, y] = at(s);
    const color = s.owner === 'neutral' ? '#8a96ad' : PLAYER_COLORS[s.owner === 'player' ? DATA.factions[g.faction].color : (DATA.factions[s.owner].color === DATA.factions[g.faction].color ? 4 : DATA.factions[s.owner].color)].css;
    c.fillStyle = color;
    c.beginPath(); c.arc(x, y, s.owner === 'player' ? 14 : 11, 0, TAU); c.fill();
    if (i === chosen || reachable?.has(i)) { c.strokeStyle = i === chosen ? '#fff' : '#ffd27a'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 20, 0, TAU); c.stroke(); }
    c.fillStyle = '#cfe0ff'; c.fillText(s.name, x, y + 33);
  });
}
function galaxyHit(e, canvas, g) {
  const b = canvas.getBoundingClientRect();
  const px = ((e.clientX - b.left) / b.width) * canvas.width, py = ((e.clientY - b.top) / b.height) * canvas.height;
  const index = g.systems.findIndex((s) => Math.hypot(s.x * (canvas.width - 80) + 40 - px, s.y * (canvas.height - 80) + 40 - py) < 24);
  return { index, x: clamp((px - 40) / (canvas.width - 80), 0, 1), y: clamp((py - 40) / (canvas.height - 80), 0, 1) };
}

// conquest: the saved campaign is a galaxy whose owners change as you win
const campaign = () => cleanGalaxy(store.get('campaign', defaultGalaxy()));
function reachableSystems(g) {
  const out = new Set();
  for (const [a, b] of g.lanes) {
    if (g.systems[a].owner === 'player' && g.systems[b].owner !== 'player') out.add(b);
    if (g.systems[b].owner === 'player' && g.systems[a].owner !== 'player') out.add(a);
  }
  return out;
}
function invade(g, index) {
  const s = g.systems[index];
  const maps = allMaps(), map = { ...(maps[s.map] || maps.duel), env: s.env };
  const mine = DATA.factions[g.faction];
  const enemy = s.owner === 'neutral' ? 'alien' : s.owner;
  // ground you already hold next door gives a head start
  const support = g.lanes.filter(([a, b]) => (a === index && g.systems[b].owner === 'player') || (b === index && g.systems[a].owner === 'player')).length;
  const players = map.starts.map((_, i) => (i === 0
    ? { faction: g.faction, sub: g.sub, team: 0, color: mine.color, level: 'normal', control: 'human', name: 'You' }
    : i === 1 ? { faction: enemy, sub: Object.keys(DATA.factions[enemy].subs)[index % 4], team: 1, color: DATA.factions[enemy].color === mine.color ? 4 : DATA.factions[enemy].color, level: s.level, control: 'ai', name: s.name }
      : { faction: enemy, team: i, color: i, level: 'normal', control: 'closed', name: '' }));
  const setup = { mode: 'war', map, cap: 100, seed: (Math.random() * 1e9) | 0, custom: customContent(), balance: matchBalance(), players, support };
  G.onResult = (won) => {
    if (!won) return;
    g.systems[index].owner = 'player';
    store.set('campaign', g);
    G.onResult = null;
  };
  startMatch(setup, 'conquest').then(() => {
    if (support > 1) { G.sim.players[0].alloy += 250 * (support - 1); toast(`Supply lines: +${250 * (support - 1)} Alloy`); }
  });
}

screens.conquest = {
  wide: true,
  html() {
    const g = campaign();
    const left = g.systems.filter((s) => s.owner !== 'player').length;
    const s = g.systems[galaxyPick];
    const can = reachableSystems(g).has(galaxyPick);
    return `<h2>Galaxy conquest</h2><p>${left ? `${esc(g.name)}: take a system next to one you hold. ${left} to go.` : 'The galaxy is yours.'}</p>
      <canvas id="galaxyCanvas" width="800" height="420"></canvas>
      ${s ? `<p><b>${esc(s.name)}</b>: ${s.owner === 'player' ? 'yours' : s.owner === 'neutral' ? 'unclaimed' : DATA.factions[s.owner].name}${s.owner === 'player' ? '' : ` · ${s.level}`}</p>` : ''}
      <div class="row"><button id="attack" ${can ? '' : 'disabled'} class="${can ? '' : 'poor'}">Attack</button>
      <label>Your faction <select id="myFaction">${FACTION_IDS().map((f) => option(f, DATA.factions[f].name, g.faction)).join('')}</select></label>
      <label>Sub-faction <select id="mySub">${subOptions(g.faction, g.sub)}</select></label>
      <label>Galaxy <select id="which">${sortEntries('galaxies', Object.entries(galaxies())).map(([id, v]) => option(id, esc(v.name), g.id)).join('')}</select></label>
      ${sortSelect('galaxies', 'Order galaxies by')}
      <button id="reset">Start over</button><button data-go="main">Back</button></div>
      <p class="dim">Campaign save. Import replaces your current campaign.</p>${shareBox}`;
  },
  wire(root) {
    const g = campaign(), canvas = root.querySelector('#galaxyCanvas');
    const redraw = () => showScreen('conquest');
    wireShare(root, campaign, (raw) => {
      const save = cleanGalaxy(raw);
      if (!save.systems.length || !save.systems.some(s => s.owner === 'player')) throw Error('Invalid campaign');
      if (!confirm('Replace the current campaign with this save?')) return;
      if (!store.set('campaign', save)) throw Error('Unable to save');
      galaxyPick = 0;
      redraw();
    });
    drawGalaxy(canvas, g, galaxyPick, reachableSystems(g));
    canvas.onpointerdown = (e) => { const hit = galaxyHit(e, canvas, g); if (hit.index >= 0) { galaxyPick = hit.index; redraw(); } };
    root.querySelector('#attack').onclick = () => { if (reachableSystems(g).has(galaxyPick)) invade(g, galaxyPick); };
    root.querySelector("#myFaction").onchange = (e) => { g.faction = e.target.value; store.set('campaign', g); redraw(); };
    root.querySelector('#mySub').onchange = (e) => { g.sub = e.target.value; store.set('campaign', g); };
    const restart = (id) => { store.set('campaign', { ...galaxies()[id], faction: g.faction, sub: g.sub }); galaxyPick = 0; redraw(); };
    root.querySelector('#which').onchange = (e) => restart(e.target.value);
    root.querySelector('#reset').onclick = () => restart(Object.hasOwn(galaxies(), g.id) ? g.id : 'default');
  },
};

screens.galaxy = {
  wide: true,
  html() {
    galaxyDraft ||= cleanGalaxy({ ...defaultGalaxy(), id: newId('galaxy'), name: 'My galaxy' });
    const g = galaxyDraft, s = g.systems[galaxyPick];
    return `<h2>Galaxy editor</h2>
      <div class="editor"><div><canvas id="galaxyCanvas" width="800" height="520"></canvas></div>
      <div class="tools">
        ${text('name', 'Galaxy name', g.name)}
        <div class="row">${[['move', 'Select / move'], ['add', 'Add system'], ['lane', 'Link'], ['remove', 'Remove']].map(([v, l]) => `<button data-mode-tool="${v}" class="${galaxyMode === v ? 'active' : ''}">${l}</button>`).join('')}</div>
        <p class="dim">“Link” joins the selected system to the next one you tap (again to unlink).</p>
        ${s ? `<h3>Selected system</h3>${text('s.name', 'Name', s.name)}
          ${pick('s.owner', 'Held by', s.owner, [['player', 'You'], ['neutral', 'Nobody'], ...Object.entries(DATA.factions).map(([id, f]) => [id, f.name])])}
          ${pick('s.level', 'Defence', s.level, [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']])}
          ${pick('s.map', 'Battle map', s.map, Object.entries(allMaps()).map(([id, m]) => [id, esc(m.name)]))}
          ${pick('s.env', 'Sky', s.env, Object.entries(ENV_NAMES))}` : ''}
        <h3>Your galaxies</h3>${library(Object.entries(store.get('galaxies', {})), g.id, 'galaxies')}${shareBox}
      </div></div>${editBar('galaxy', '', '<button id="playIt">Save and conquer</button><button id="new">New</button>')}`;
  },
  wire(root) {
    const redraw = () => showScreen('galaxy');
    const canvas = root.querySelector('#galaxyCanvas');
    drawGalaxy(canvas, galaxyDraft, galaxyPick);
    let dragging = -1;
    canvas.onpointerdown = (e) => {
      const g = galaxyDraft, hit = galaxyHit(e, canvas, g);
      if (galaxyMode === 'add' && hit.index < 0) { g.systems.push({ name: `System ${g.systems.length + 1}`, x: hit.x, y: hit.y, owner: 'neutral', level: 'normal', map: 'duel', env: 'azure' }); galaxyPick = g.systems.length - 1; }
      else if (hit.index < 0) return;
      else if (galaxyMode === 'lane') {
        const i = g.lanes.findIndex(([a, b]) => (a === galaxyPick && b === hit.index) || (b === galaxyPick && a === hit.index));
        if (i >= 0) g.lanes.splice(i, 1); else if (hit.index !== galaxyPick) g.lanes.push([galaxyPick, hit.index]);
        galaxyPick = hit.index;
      } else if (galaxyMode === 'remove') {
        g.systems.splice(hit.index, 1);
        g.lanes = g.lanes.filter(([a, b]) => a !== hit.index && b !== hit.index).map((l) => l.map((v) => (v > hit.index ? v - 1 : v)));
        galaxyPick = 0;
      } else { galaxyPick = hit.index; dragging = hit.index; try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ } return; }
      galaxyDraft = cleanGalaxy(g);
      redraw();
    };
    canvas.onpointermove = (e) => {
      if (dragging < 0) return;
      const hit = galaxyHit(e, canvas, galaxyDraft);
      Object.assign(galaxyDraft.systems[dragging], { x: hit.x, y: hit.y });
      drawGalaxy(canvas, galaxyDraft, galaxyPick);
    };
    canvas.onpointerup = () => { if (dragging >= 0) { dragging = -1; redraw(); } };
    wireFields(root, (key, value) => {
      if (key.startsWith('s.')) galaxyDraft.systems[galaxyPick][key.slice(2)] = value;
      else galaxyDraft[key] = value;
      if (!key.endsWith('name')) galaxyDraft = cleanGalaxy(galaxyDraft);
      drawGalaxy(canvas, galaxyDraft, galaxyPick);
    });
    root.querySelectorAll('[data-mode-tool]').forEach((b) => (b.onclick = () => { galaxyMode = b.dataset.modeTool; redraw(); }));
    const save = () => { const all = store.get('galaxies', {}); all[galaxyDraft.id] = cleanGalaxy(galaxyDraft); store.set('galaxies', all); };
    root.querySelector('#save').onclick = () => { save(); redraw(); };
    root.querySelector('#playIt').onclick = () => { save(); store.set('campaign', cleanGalaxy(galaxyDraft)); galaxyPick = 0; showScreen('conquest'); };
    root.querySelector('#new').onclick = () => { galaxyDraft = cleanGalaxy({ id: newId('galaxy'), name: 'New galaxy', systems: [], lanes: [] }); galaxyPick = 0; galaxyMode = 'add'; redraw(); };
    root.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => { galaxyDraft = cleanGalaxy(store.get('galaxies', {})[b.dataset.load]); galaxyPick = 0; redraw(); }));
    root.querySelectorAll('[data-remove]').forEach((b) => (b.onclick = () => {
      const all = store.get('galaxies', {});
      delete all[b.dataset.remove];
      store.set('galaxies', all);
      redraw();
    }));
    wireShare(root, () => ({ galaxy: galaxyDraft }), (data) => { galaxyDraft = cleanGalaxy({ ...data.galaxy, id: newId('galaxy') }); galaxyPick = 0; redraw(); });
    wireEditor(root, 'galaxy');
  },
};

screens.editors = {
  html: () => `
    <h2>Editors</h2>
    <div class="stack">
      <button data-go="weapons">Weapon creator</button>
      <button data-go="conceptHangar">Concept hangar</button><button data-go="ships">Ship builder</button>
      <button data-go="sizes">Ship and building sizes</button>
      <button data-go="maps">Map editor</button>
      <button data-go="galaxy">Galaxy editor</button>
      <button data-go="main">Back</button>
    </div>
    <p class="dim">Your creations are saved in this browser. Export anything you want to keep.</p>`,
};
