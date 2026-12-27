// ============================================================================
// The fleet hulls in use: built once each in the background, shared by every ship that wears them.
// ============================================================================
const FLEET_HULLS = fleetHulls();
const HULL_HALF = 52;   // half length of an authored hull, which spans one ship radius

// what the older builder draws, in terms of the fleet's materials: human, then alien
const OLD_PAINT = [[0, 6, 5, 3, 4, 2, 2, 7, 1, 5, 6], [11, 12, 10, 21, 10, 2, 2, 12, 21, 10, 14]];

// A hull for the ship builder, the tests and the size checks, which all read plain triangles.
const plainHulls = new Map();
function hullModel(d, radius) {
  const unit = CONCEPTS[d.blueprint].ship, scale = yardScale(d, radius), drive = d.drive && d.drive !== 'stock' ? d.drive : null;
  const old = [0, 1, 3, 7, 4, 2, 1, 7, 10, 3, 2, 0, 1, 4, 3, 1, 2, 2, 2, 10, 4, 3, 3, 2, 0, 2];
  const plain = (lod) => {
    const key = `${unit}/${lod}`;
    let p = plainHulls.get(key);
    if (!p) {
      const s = FLEET_HULLS.shape(unit, lod, false), n = s.data.length / FLEET_HULLS.STEP, data = new Float32Array(n * 7);
      for (let i = 0; i < n; i++) { for (let k = 0; k < 6; k++) data[i * 7 + k] = s.data[i * FLEET_HULLS.STEP + k]; data[i * 7 + 6] = old[s.data[i * FLEET_HULLS.STEP + 6]] ?? 0; }
      plainHulls.set(key, (p = { data, engines: s.plumes.map(({ p: o, d: v, r }) => { const l = Math.hypot(v[0], v[2]) || 1; return [...o, r, v[0] / l, v[2] / l]; }).sort((a, b) => b[3] - a[3]) }));
    }
    return p;
  };
  const make = (lod) => (m) => {
    const p = plain(m.detail ? lod : 2), [sx, sy, sz] = scale, k = Math.min(sy, sz);
    for (let i = 0; i < p.data.length; i += 7) {
      const nx = p.data[i + 3] / sx, ny = p.data[i + 4] / sy, nz = p.data[i + 5] / sz, l = Math.hypot(nx, ny, nz) || 1;
      m.out.push(p.data[i] * sx, p.data[i + 1] * sy, p.data[i + 2] * sz, nx / l, ny / l, nz / l, p.data[i + 6]);
    }
    if (drive) yardModel({ ...d, bare: true }, radius)(m);
    else for (const [x, y, z, r, u, v] of p.engines) { const l = Math.hypot(u * sx, v * sz) || 1; m.engines.push([x * sx, y * sy, z * sz, r * k, u * sx / l, v * sz / l]); }
  };
  const fn = make(1);
  fn.medium = make(1);
  fn.hull = { unit, d, scale, drive, radius };
  return fn;
}

// ---- building
const hullStore = (() => {
  const ready = new Map(), wanted = new Map(), workers = [];
  let next = 0, renderer = null;
  const key = (unit, lod) => `${unit}/${lod}`;
  // Only the corners these triangles use. Tablet graphics chips work through every corner between the first
  // and the last one named, so a plain model that shares the detailed one's list would cost as much.
  function compact(verts, index) {
    const W = HULL_VERTEX / 4, all = new Uint32Array(verts), at = new Int32Array(all.length / W).fill(-1), out = new Uint32Array(index.length);
    let kept = 0;
    for (let i = 0; i < index.length; i++) out[i] = at[index[i]] < 0 ? (at[index[i]] = kept++) : at[index[i]];
    const own = new Uint32Array(kept * W);
    at.forEach((to, from) => { if (to >= 0) own.set(all.subarray(from * W, from * W + W), to * W); });
    return { verts: own.buffer, index: out };
  }
  function accept(unit, lod, h) {
    // a weak device draws every level one step plainer
    const full = renderer.hullPart(h), lite = renderer.quality.lite;
    const level = (index) => renderer.hullPart(lite ? compact(h.verts, index) : { verts: h.verts, index }, lite ? undefined : full);
    const entry = { ...h, ...full, slim: h.slim && level(lite && lod === 1 ? h.lean : h.slim), mid: lite && lod === 1 && level(h.slim), tiny: lite && lod === 2 && level(h.lean), pieces: Object.fromEntries(Object.entries(h.pieces).map(([n, p]) => [n, { ...p, ...renderer.hullPart(p) }])) };
    ready.set(key(unit, lod), entry);
    wanted.get(key(unit, lod))?.done();
    wanted.delete(key(unit, lod));
    return entry;
  }
  function start(r) {
    renderer = r;
    const code = `${[fleetKit, humanFleet, alienFleet, stationFleet, fleetHulls].join('\n')}
      const HULL_VERTEX = ${HULL_VERTEX}, H = fleetHulls();
      onmessage = ({ data: [unit, lod] }) => { const hull = H.hull(unit, lod); postMessage({ unit, lod, hull }, [hull, ...Object.values(hull.pieces)].flatMap((p) => [p.verts, p.index.buffer, ...(p.slim ? [p.slim.buffer] : []), ...(p.lean ? [p.lean.buffer] : [])])); };`;
    try {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      for (let i = 0; i < Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); i++) {
        const w = new Worker(url);
        w.onmessage = ({ data }) => accept(data.unit, data.lod, data.hull);
        // a page that may not start workers builds its hulls between frames instead
        w.onerror = () => { workers.length = 0; for (const k of [...wanted.keys()]) later(k); };
        workers.push(w);
      }
    } catch { workers.length = 0; }
  }
  const later = (k) => setTimeout(() => { if (!ready.has(k) && wanted.has(k)) { const [unit, lod] = k.split('/'); accept(unit, +lod, FLEET_HULLS.hull(unit, +lod)); } }, 0);
  function want(unit, lod) {
    const k = key(unit, lod);
    if (ready.has(k)) return Promise.resolve();
    let w = wanted.get(k);
    if (!w) {
      let done;
      const promise = new Promise((r) => { done = r; });
      wanted.set(k, (w = { promise, done }));
      if (workers.length) workers[next++ % workers.length].postMessage([unit, lod]); else later(k);
    }
    return w.promise;
  }
  // the best there is of a hull at this level or coarser; asks for the level itself if it is missing
  function get(unit, lod) {
    const h = ready.get(key(unit, lod));
    if (h) return h;
    if (lod === 2) return accept(unit, 2, FLEET_HULLS.hull(unit, 2));
    want(unit, lod);
    return (lod < 2 && ready.get(key(unit, lod + 1))) || get(unit, 2);
  }
  return { start, want, get, ready };
})();

// the engines of a refit as hull triangles, near and far
function refitEngines(d) {
  let bare = yardModel({ ...d, bare: true, length: 1, width: 1, height: 1 }, HULL_HALF);
  if (bare.animate) bare = bare.animate();
  const built = [true, false].map((detail) => buildModel(bare, detail, HULL_HALF)), paint = OLD_PAINT[+(d.blueprint[0] === 'A')];
  const parts = built.map(({ data }) => {
    const wide = new Float32Array(data.length / 7 * FLEET_HULLS.STEP);
    for (let i = 0, o = 0; i < data.length; i += 7, o += FLEET_HULLS.STEP) { for (let c = 0; c < 6; c++) wide[o + c] = data[i + c]; wide[o + 6] = paint[data[i + 6]] ?? 0; wide[o + 7] = ((i / 21 | 0) % 97) / 97; }
    return G.renderer.hullPart(FLEET_HULLS.pack(wide));
  });
  return Object.assign(parts, { engines: built[0].engines, motion: bare.motion });
}

// what to draw with one of a ship's three meshes: hull, gun mounts and any swapped engines
function addHullMesh(name, fn) {
  const r = G.renderer, { unit, d, scale, drive } = fn.hull, [sx, sy, sz] = scale, k = Math.min(sy, sz);
  const extra = drive ? refitEngines(d) : [], engines = extra.engines, motion = extra.motion && { ...extra.motion, sx, sy, sz };
  const h = hullStore.get(unit, 2);
  const list = (engines || h.engines).map(([x, y, z, size, u, v]) => { const l = Math.hypot(u * sx, v * sz) || 1; return [x * sx, y * sy, z * sz, size * k, u * sx / l, v * sz / l]; });
  const mounts = mountsOf(unit).map((m, i) => ({ ...m, index: i, p: [m.p[0] * sx, m.p[1] * sy, m.p[2] * sz], k: m.k * sx }));
  const info = { hull: true, unit, scale, tone: hullTone(unit), stripes: h.stripes, glow: h.glow, halos: h.halos.map(([x, y, z, r]) => [x * sx, y * sy, z * sz, r * k]), engines: list, motion, mounts, tips: h.tips.map(([x, y, z]) => [x * sx, y * sy, z * sz]) };
  for (const [suffix, lod, slim] of [['', 0], [':mid', 1], [':low', 1, true], [':far', 2, true]]) r.addHull(name + suffix, { ...info, lod, parts: () => { let g = hullStore.get(unit, lod); g = (slim ? g.slim : lod === 1 && g.mid) || g; return extra.length ? [g, extra[lod === 2 ? 1 : 0]] : [g]; }, extra });
  for (const [suffix, lod] of [['', 0], [':mid', 1]]) for (const piece of MOVING[unit] || []) {
    r.addHull(`${name}${suffix}:${piece}`, { hull: true, unit, scale, tone: 1, stripes: [], lod: 1, extra: [], parts: () => { const p = hullStore.get(unit, lod).pieces[piece]; return p ? [p] : []; } });
  }
  // near, then two steps down; the last differs from the middle one in its triangles only
  const medium = r.meshes.get(name).medium = r.meshes.get(name + ':mid');
  medium.low = r.meshes.get(name + ':low');
  medium.low.pieces = medium.name;
  if (r.quality.lite) {
    r.addHull(name + ':tiny', { ...info, lod: 2, parts: () => { const g = hullStore.get(unit, 2).tiny; return extra.length ? [g, extra[1]] : [g]; } });
    r.meshes.get(name + ':far').tiny = r.meshes.get(name + ':tiny');
  }
  meshNames.add(name);
}
// the stealth ships are painted nearly black
function hullTone(unit) { return ['nightjar', 'vesper', 'umbra'].includes(unit) ? 0.35 : 1; }
// ---- buildings: one shape for every fleet that builds them, registered when a match first needs it
// some branches build their own version of the main buildings
const STATION_LOOK = { line: 'keep', engineers: 'keep', zealot: 'silver', silent: 'silver' };
function stationKey(part, { faction, sub }) {
  const own = `${part}_${STATION_LOOK[subKey(DATA, faction, sub)]}`;
  return FLEET_HULLS.has(own) ? own : `${part}_${faction}`;
}
const stationsOf = (player) => FLEET_HULLS.stations.filter((k) => k.endsWith(`_${player.faction}`) && !k.includes('_still_')).map((k) => stationKey(k.slice(0, k.lastIndexOf('_')), player));
const stationRadius = (key) => DATA.structures[key.slice(0, key.lastIndexOf('_')).replace(/_(head|spin|still)$|ring$/, '')]?.radius || 10;
// the alien ring floats outside the claws, the others' inside the piers
const stationScale = (key) => stationRadius(key) / HULL_HALF * (key === 'nexusring_alien' ? 1.28 : 1);
function stationMesh(key) {
  const r = G.renderer, made = r.meshes.get(key);
  if (made || !FLEET_HULLS.has(key)) return made;
  const h = hullStore.get(key, 2), k = stationScale(key);
  const info = { hull: true, unit: key, scale: [k, k, k], tone: 1, stripes: h.stripes, glow: h.glow, halos: h.halos.map((v) => v.map((n) => n * k)), engines: [], mounts: [], tips: h.tips.map((v) => v.map((n) => n * k)), extra: [] };
  for (const [suffix, lod, slim] of [['', 0], [':mid', 1], [':low', 1, true], [':far', 2, true]]) r.addHull(key + suffix, { ...info, lod, parts: () => { const g = hullStore.get(key, lod); return [(slim ? g.slim : lod === 1 && g.mid) || g]; } });
  const mesh = r.meshes.get(key);
  (mesh.medium = r.meshes.get(key + ':mid')).low = r.meshes.get(key + ':low');
  mesh.far = r.meshes.get(key + ':far');
  if (r.quality.lite) {
    r.addHull(key + ':tiny', { ...info, lod: 2, parts: () => [hullStore.get(key, 2).tiny] });
    mesh.far.tiny = r.meshes.get(key + ':tiny');
  }
  return mesh;
}
// have every player's buildings ready: the plain shapes first, the detailed ones as they come
async function wantStations(players) {
  // headquarters first: they are on the screen when a match opens
  const keys = [...new Set(players.flatMap(stationsOf))].sort((a, b) => b.startsWith('nexus') - a.startsWith('nexus'));
  await Promise.all(keys.map((k) => hullStore.want(k, 2)));
  keys.forEach(stationMesh);
  const near = keys.map((k) => hullStore.want(k, 1));
  await Promise.all(near.filter((_, i) => keys[i].startsWith('nexus')));
  if (!G.renderer.quality.lite) Promise.all(near).then(() => keys.forEach((k) => hullStore.want(k, 0)));
}
// the finish and paint a side's buildings wear
const stationPaint = (player, hull) => FLEET_FINISH[player?.sub] || [0, hull];

// turrets as the hull lists them, the same at every level
const mountLists = new Map();
function mountsOf(unit) {
  if (!mountLists.has(unit)) mountLists.set(unit, FLEET_HULLS.shape(unit, 2).mounts);
  return mountLists.get(unit);
}

// one gunhouse, one barrel of each length, shared by every turret in the game
function loadTurrets() {
  for (const [name, packed] of Object.entries(FLEET_HULLS.turrets())) {
    const part = [G.renderer.hullPart(packed)];
    G.renderer.addHull(`gun:${name}`, { scale: [1, 1, 1], tone: 1, stripes: [], parts: () => part, extra: [] });
  }
}
