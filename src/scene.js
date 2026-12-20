// ============================================================================
// Turns the simulation into instances and sprites. Camera lives here too.
// ============================================================================
const cam = { x: 0, z: 0, dist: 210, wantDist: 210, yaw: -Math.PI / 2, pitch: 0.92, fov: 0.75 };
const view = { eye: [0, 0, 0], f: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], w: 1, h: 1, th: 1, aspect: 1, screenH: innerHeight };

function updateCamera(dt, time) {
  cam.dist += (cam.wantDist - cam.dist) * Math.min(1, dt * 10);
  const lim = G.sim ? G.sim.size : 420;
  cam.x = clamp(cam.x, -lim, lim);
  cam.z = clamp(cam.z, -lim, lim);
  const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const shake = G.fx.shake * G.fx.shake * 1.2;
  const e = view.eye;
  e[0] = cam.x - c * cp * cam.dist + Math.sin(time * 71) * shake;
  e[1] = sp * cam.dist + Math.sin(time * 89) * shake;
  e[2] = cam.z - s * cp * cam.dist + Math.cos(time * 63) * shake;
  view.f = [c * cp, -sp, s * cp];
  view.r = [-s, 0, c];
  view.u = [c * sp, cp, s * sp];
  view.th = Math.tan(cam.fov / 2);
  view.aspect = view.w / view.h;

  // editors slide the subject out from under their side panel
  const slide = (view.shift || 0) * cam.dist * view.th * view.aspect * (innerWidth > 700 ? 1 : 0);
  e[0] += view.r[0] * slide; e[2] += view.r[2] * slide;

  const d = G.renderer.frameData, { f, r, u } = view;
  const near = 2, far = 6000, sx = 1 / (view.th * view.aspect), sy = 1 / view.th, k = far / (far - near);
  const dot = (v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2];
  const er = dot(r), eu = dot(u), ef = dot(f);
  // column-major projection * view
  d.set([
    r[0] * sx, u[0] * sy, f[0] * k, f[0],
    r[1] * sx, u[1] * sy, f[1] * k, f[1],
    r[2] * sx, u[2] * sy, f[2] * k, f[2],
    -er * sx, -eu * sy, -ef * k - near * k, -ef,
  ], 0);
  d.set([e[0], e[1], e[2], time, r[0], r[1], r[2], view.th * view.aspect, u[0], u[1], u[2], view.th, f[0], f[1], f[2], lim], 16);
  G.fx.focus.x = cam.x; G.fx.focus.z = cam.z; G.fx.focus.r = cam.dist * 1.9 + 120;
}

function project(x, y, z) {
  const dx = x - view.eye[0], dy = y - view.eye[1], dz = z - view.eye[2];
  const depth = dx * view.f[0] + dy * view.f[1] + dz * view.f[2];
  if (depth < 1) return null;
  const px = (dx * view.r[0] + dy * view.r[1] + dz * view.r[2]) / (depth * view.th * view.aspect);
  const py = (dx * view.u[0] + dy * view.u[1] + dz * view.u[2]) / (depth * view.th);
  return { x: (px * 0.5 + 0.5) * innerWidth, y: (0.5 - py * 0.5) * view.screenH, scale: view.screenH / (2 * depth * view.th) };
}

function groundAt(sx, sy) {
  const nx = (sx / innerWidth) * 2 - 1, ny = 1 - (sy / view.screenH) * 2;
  const d = [0, 1, 2].map((i) => view.f[i] + view.r[i] * nx * view.th * view.aspect + view.u[i] * ny * view.th);
  if (d[1] > -0.02) return null;
  const t = -view.eye[1] / d[1];
  return { x: view.eye[0] + d[0] * t, z: view.eye[2] + d[2] * t };
}

// ---------------------------------------------------------------- meshes
const meshNames = new Set();
function loadMeshes() {
  const r = G.renderer;
  for (const name of Object.keys(MODELS)) addShipMesh(name, MODELS[name], DATA.ships[name]?.radius || 4);
  for (const name of Object.keys(KITS)) {
    const near = buildModel(KITS[name], true), far = buildModel(KITS[name], false);
    r.addMesh(name, near.data); r.addMesh(`${name}:far`, far.data);
  }
  for (const faction of Object.keys(DATA.factions)) {
    for (const name of Object.keys(STRUCTURES)) {
      const near = buildStructure(name, faction, true), far = buildStructure(name, faction, false);
      r.addMesh(`${name}_${faction}`, near.data); r.addMesh(`${name}_${faction}:far`, far.data);
    }
  }
  r.addMesh('debris', rockMesh(3, 1));
  for (const [name, seed] of [['rockA', 11], ['rockB', 29], ['rockC', 47]]) {
    r.addMesh(name, rockMesh(seed, r.quality.level ? 3 : 2)); r.addMesh(`${name}:far`, rockMesh(seed, 1));
  }
}
function addShipMesh(name, fn, radius) {
  const near = buildModel(fn, true, radius), far = buildModel(fn, false, radius);
  G.renderer.addMesh(name, near.data, { engines: near.engines });
  G.renderer.addMesh(`${name}:far`, far.data, { engines: far.engines });
  meshNames.add(name);
}

// ---------------------------------------------------------------- scenery
let rocks = [], fieldRocks = [];
function makeScenery() {
  const sim = G.sim, density = G.renderer.quality.rocks, r = makeRng(77);
  rocks = [];
  const reach = sim.size * 0.8;
  const clusters = Array.from({ length: 7 }, () => [(r() - 0.5) * 2 * reach, (r() - 0.5) * 2 * reach]);
  for (let i = 0; i < 420 * density; i++) {
    const [cx, cz] = clusters[i % clusters.length];
    const big = r() < 0.05;
    rocks.push({
      mesh: ['rockA', 'rockB', 'rockC'][i % 3],
      x: cx + (r() - 0.5) * 180, y: -115 - r() * 175, z: cz + (r() - 0.5) * 180,
      size: big ? 5 + r() * 5 : 0.6 + r() * r() * 3.6, a: r() * 6, b: r() * 6, spin: (r() - 0.5) * 0.1,
      tone: [0.032 + r() * 0.018, 0.03 + r() * 0.012, 0.029 + r() * 0.012], glow: r() < 0.1 ? 1.5 : 0,
    });
  }
  fieldRocks = [];
  const f = makeRng(505);
  for (const n of sim.nodes) {
    if (n.kind !== 'alloy') continue;
    for (let i = 0; i < 40 * density + 8; i++) {
      const a = f() * Math.PI * 2, d = 8 + f() * 19;
      fieldRocks.push({
        node: n, mesh: ['rockA', 'rockB', 'rockC'][i % 3], x: n.x + Math.cos(a) * d, z: n.z + Math.sin(a) * d, y: -8 - f() * 10,
        size: 0.8 + f() * f() * 4.2, a: f() * 6, b: f() * 6, spin: (f() - 0.5) * 0.3,
        tone: [0.12 + f() * 0.06, 0.082 + f() * 0.025, 0.055 + f() * 0.02],
      });
    }
  }
}

const ORE = [1.0, 0.62, 0.2], GAS = [0.55, 0.25, 1.0], GAS2 = [0.1, 0.75, 0.8], NEUTRAL = [0.75, 0.8, 0.9];
const onScreen = (p, margin) => p && p.x > -margin && p.x < innerWidth + margin && p.y > -margin && p.y < view.screenH + margin;

function drawScenery(time) {
  const meshes = G.renderer.meshes, fx = G.fx;
  const { eye, f, r, u } = view, halfW = view.th * view.aspect, halfH = view.th, pxPerUnit = view.screenH / (2 * view.th);
  const put = (o, size) => {
    const dx = o.x - eye[0], dy = o.y - eye[1], dz = o.z - eye[2];
    const depth = dx * f[0] + dy * f[1] + dz * f[2];
    if (depth < 1) return;
    const px = (size * pxPerUnit) / depth, reach = size + ((px + 40) * depth) / pxPerUnit;
    if (Math.abs(dx * r[0] + dz * r[2]) > depth * halfW + reach || Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) > depth * halfH + reach) return;
    writeInstance(meshes.get(px > 30 ? o.mesh : farName(o.mesh)), o.x, o.y, o.z, o.a + time * o.spin, 0, o.b + time * o.spin * 0.6, size, o.tone, 0.3, ORE, o.glow ?? 2);
  };
  for (const r of rocks) put(r, r.size);
  for (const r of fieldRocks) put(r, r.size * (0.3 + 0.7 * (r.node.amount / r.node.max)));
  for (const n of G.sim.nodes) {
    if (!onScreen(project(n.x, -8, n.z), 200)) continue;
    const left = n.amount / n.max;
    if (n.kind === 'flux') {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + time * (0.05 + (i % 3) * 0.02), d = 4 + (i * 2.3) % 14;
        fx.glow(n.x + Math.cos(a) * d, -8 + (i % 4), n.z + Math.sin(a) * d, 11 + (i % 3) * 4, i % 2 ? GAS : GAS2, 0.55, 0.25 + left * 0.35);
      }
      for (let i = 0; i < 22 * left; i++) {
        const a = i * 1.7 + time * (0.4 + (i % 5) * 0.08), d = 5 + (i * 3.1) % 16;
        fx.glow(n.x + Math.cos(a) * d, -5 + Math.sin(time + i) * 3, n.z + Math.sin(a) * d, 0.7, i % 2 ? GAS : GAS2, 3);
      }
    }
    if (!n.owner && n.amount > 0) fx.ring(n.x, -3, n.z, 9, n.kind === 'alloy' ? ORE : GAS, 0.6, 0.55);
  }
  drawObjectives(time);
}

function drawObjectives(time) {
  const fx = G.fx;
  for (const o of G.sim.objectives) {
    if (!onScreen(project(o.x, 0, o.z), 260)) continue;
    const color = o.owner >= 0 ? lookOf(o.owner).mark : NEUTRAL;
    fx.ring(o.x, -4, o.z, 34, color, 0.9, 0.45 * hudLayout.lineBrightness);
    if (o.claim >= 0 && o.progress > 0) fx.ring(o.x, -4, o.z, 34 * o.progress + 2, lookOf(o.claim).mark, 2, 0.9 * hudLayout.lineBrightness);
    const mesh = G.renderer.meshes.get(o.kind === 'relay' ? 'pylon_concord' : 'salvage_corsairs');
    writeInstance(mesh, o.x, -13, o.z, time * 0.15, 0, o.kind === 'relay' ? 0 : 0.35, o.kind === 'relay' ? 1.5 : 1.7, [0.2, 0.2, 0.23], o.kind === 'relay' ? 0 : 0.6, color, 0.6);
    if (o.kind === 'relay') {
      // a beacon that pulses with its owner's colour
      fx.line(o.x, 6, o.z, o.x, 70, o.z, 1.2, color, 1.1, (0.35 + 0.2 * Math.sin(time * 2 + o.id)) * hudLayout.lineBrightness);
      fx.glow(o.x, 9, o.z, 7 + Math.sin(time * 3 + o.id), color, 2);
    } else {
      // a gutted hulk with drifting lights
      writeInstance(G.renderer.meshes.get('marauder'), o.x + 9, -12, o.z - 6, o.id * 1.7, 0.3, 0.9 + time * 0.02, 1.1, [0.14, 0.11, 0.09], 0.75, color, 0.1);
      for (let i = 0; i < 6; i++) {
        const a = time * 0.3 + i * 1.05, d = 12 + (i % 3) * 5;
        fx.glow(o.x + Math.cos(a) * d, -6 + Math.sin(time * 2 + i) * 2, o.z + Math.sin(a) * d, 0.9, color, 3);
      }
    }
  }
}

// ---------------------------------------------------------------- units
const dodges = new Map();
function dodgeRoll(id, time) {
  const from = dodges.get(id);
  if (from === undefined) return 0;
  const t = (time - from) / 0.6;
  if (t >= 1) { dodges.delete(id); return 0; }
  return t * Math.PI * 2;
}

const HIDDEN = 1e9;
// a cloaked enemy that nothing of ours has spotted
const unseen = (s) => s.cloak && G.started && s.side !== G.sim.players[G.me].side && G.sim.time - s.spotted > 1;
const GHOST = [0.03, 0.09, 0.14];
const farNames = new Map();
const farName = (name) => farNames.get(name) || farNames.set(name, `${name}:far`).get(name);
const KIT_NEAR = ['', 'kit1', 'kit2', 'kit3'], KIT_FAR = KIT_NEAR.map((k) => `${k}:far`);
// rings round units and buildings help find things while the view is moving; once it holds still they fade away
const ringState = { x: 0, z: 0, dist: 0, yaw: 0, pitch: 0, at: 0 };
let ringK = 1, ringSel = 0.45;
// how the rings round things behave: 'auto' fades them when the view holds still, 'always' keeps them, 'selected' only shows them on what is selected, 'off' hides them all
const ringMode = () => store.get('rings', 'auto');
function updateRingFade(time) {
  const s = ringState;
  const moved = Math.abs(cam.x - s.x) + Math.abs(cam.z - s.z) + Math.abs(cam.dist - s.dist) * 0.3 + (Math.abs(cam.yaw - s.yaw) + Math.abs(cam.pitch - s.pitch)) * 40 > 0.12;
  if (moved) { s.x = cam.x; s.z = cam.z; s.dist = cam.dist; s.yaw = cam.yaw; s.pitch = cam.pitch; s.at = time; }
  ringK = clamp(1 - (time - s.at - 2.0) / 1.0, 0, 1);
  const mode = ringMode();
  if (mode === 'always') ringK = 1;
  else if (mode === 'selected' || mode === 'off') ringK = 0;
  ringSel = mode === 'off' ? 0 : Math.max(ringK, 0.45);
  ringK *= hudLayout.lineBrightness;
  ringSel *= hudLayout.lineBrightness;
}
function buildScene(alpha, dt, time) {
  updateRingFade(time);
  const renderer = G.renderer, fx = G.fx, sim = G.sim, Q = renderer.quality;
  const meshes = renderer.meshes;
  for (const m of meshes.values()) m.count = 0;
  fx.begin();
  drawScenery(time);

  let nShields = 0;
  const sd = renderer.shieldData;
  const margin = 80, busy = sim.ships.length > 700;
  const vx = view.eye[0], vy = view.eye[1], vz = view.eye[2], f = view.f, r = view.r, u = view.u;
  const halfW = view.th * view.aspect, halfH = view.th, pxPerUnit = view.screenH / (2 * view.th);

  for (let n = 0; n < sim.ships.length; n++) {
    const s = sim.ships[n], def = s.def;
    const x = s.px + (s.x - s.px) * alpha, z = s.pz + (s.z - s.pz) * alpha;
    s.rx = x; s.rz = z; s.ry = s.y;
    // cull and measure without allocating
    const dx = x - vx, dy = s.y - vy, dz = z - vz;
    const depth = dx * f[0] + dy * f[1] + dz * f[2];
    const reach = def.radius * 2 + margin * (depth / pxPerUnit);
    if (depth < 1 || Math.abs(dx * r[0] + dz * r[2]) > depth * halfW + reach || Math.abs(dx * u[0] + dy * u[1] + dz * u[2]) > depth * halfH + reach) {
      s.px_ = HIDDEN;
      continue;
    }
    if (unseen(s)) { s.px_ = HIDDEN; continue; }
    const px = (def.radius * pxPerUnit) / depth;   // radius on screen
    s.px_ = px;
    const preview = s.type === 's_view' && G.shipHover;
    const look = preview || lookOf(s.p);
    const isSel = G.selected.has(s.id);
    if (G.inspect === s.id) fx.ring(x, s.ry, z, def.radius * (1.35 + 0.08 * Math.sin(time * 5)), [1.0, 0.35, 0.3], 1.5, 0.9 * hudLayout.lineBrightness);
    if (def.structure) {
      drawStructure(s, time, dt, look, px);
    } else {
      const heading = s.ph + wrapAngle(s.heading - s.ph) * alpha;
      const bank = s.pbank + (s.bank - s.pbank) * alpha;
      const y = s.y + Math.sin(time * 0.9 + s.id * 1.7) * (def.fighter ? 0.35 : 0.2);
      s.ry = y;
      const total = def.hull + def.armor;
      const health = (s.hull + s.armor) / total;
      const thrust = def.speed && !s.cloak ? clamp(s.speed / def.speed, 0.12, 1) : 0.12;
      const style = preview || G.shipStyles?.[s.p]?.[s.type];
      const hull = s.cloak ? GHOST : style?.hull || (s.def.design && PAINTS[s.def.design.paint]?.[1]) || look.hull, accent = s.cloak ? GHOST : look.accent;
      const roll = bank + dodgeRoll(s.id, time);
      const detailed = px > Q.lodPx;
      const name = style?.mesh || def.model;
      const mesh = meshes.get(detailed ? name : farName(name));
      const damage = health < 1 ? clamp(1 - health, 0, 1) : 0;
      const jump = s.jumpTick === undefined ? 0 : Math.max(0,1-(sim.tick-s.jumpTick+alpha)/14);
      writeInstance(mesh, x, y, z, heading, 0, roll, def.scale || 1, hull, damage, accent, thrust, jump);
      if (jump > 0.35) continue;
      if (s.cloak && px > 3) fx.ring(x, y, z, def.radius * (1.1 + 0.15 * Math.sin(time * 4 + s.id)), [0.3, 0.8, 1.0], 0.5, 0.3);
      // a green pulse while a repair is under way
      if (s.repairing && px > 3 && sim.time - s.lastHit > REPAIR.quiet) {
        const r = def.radius, g = [0.35, 1.0, 0.6];
        fx.ring(x, y, z, r * (0.9 + 0.25 * ((time * 1.5 + s.id * 0.37) % 1)), g, 0.7, 0.5);
        // green motes rise off the hull and a plus sign floats above it
        for (let i = 0; i < 4; i++) {
          const k = (time * 0.7 + i / 4 + s.id * 0.13) % 1, a = i * 1.57 + s.id;
          fx.glow(x + Math.cos(a) * r * 0.6, y + k * r * 1.1, z + Math.sin(a) * r * 0.6, Math.max(1.2, r * 0.16), g, 2.4, 1 - k);
        }
        const top = y + r * 1.25 + Math.sin(time * 3 + s.id) * r * 0.08, arm = Math.max(2, r * 0.3), pulse = 0.65 + 0.35 * Math.sin(time * 5 + s.id);
        fx.line(x - arm, top, z, x + arm, top, z, Math.max(0.8, r * 0.09), g, 2.2, pulse);
        fx.line(x, top - arm, z, x, top + arm, z, Math.max(0.8, r * 0.09), g, 2.2, pulse);
      }
      // upgrade tiers bolt parts onto the hull
      if (def.level && px > 8) {
        for (let k = 1; k <= def.level; k++) {
          writeInstance(meshes.get(detailed ? KIT_NEAR[k] : KIT_FAR[k]), x, y, z, heading, 0, roll, def.radius / (def.fighter ? 2 : 2.6), hull, damage, accent, thrust);
        }
      }
      const c = Math.cos(heading), sn = Math.sin(heading);
      if (s.cloak) {
        // no engine trails to give it away
      } else if (px > (busy ? 6 : 3.5)) {
        const cb = Math.cos(roll), sb = Math.sin(roll);
        const engines = mesh?.engines || [];
        const count = detailed ? engines.length : Math.min(2, engines.length);
        const k = def.scale || 1;
        for (let i = 0; i < count; i++) {
          const [ex, ey, ez, size] = engines[i];
          const side = (ez * cb - ey * sb) * k, up = (ey * cb + ez * sb) * k;
          const ax = x + c * ex * k - sn * side, ay = y + up, az = z + sn * ex * k + c * side;
          const len = size * (def.fighter ? 19 : 10) * thrust * (0.92 + 0.08 * Math.sin(time * 53 + s.id)) * k;
          if (detailed) fx.glow(ax, ay, az, size * 2.6 * k, look.engine, 0.6 + thrust * 0.8);
          fx.line(ax, ay, az, ax - c * len, ay, az - sn * len, size * k, look.engine, 1.6, 0.3 + 0.6 * thrust);
          // a white-hot core down the middle of the plume
          if (detailed && !busy && thrust > 0.2) fx.line(ax, ay, az, ax - c * len * 0.36, ay, az - sn * len * 0.36, size * k * 0.45, [0.85, 0.92, 1.0], 2.2, 0.75 * thrust);
        }
      } else {
        // too small to read: a single light in the player's colour
        fx.glow(x - c * def.radius, y, z - sn * def.radius, Math.max(def.radius * 0.9, depth * 0.0028), look.engine, 1.3);
      }
      // warning strobes at the wingtips and masthead of the larger ships
      if (detailed && !def.fighter && !s.cloak && px > 16 && mesh?.tips) {
        const beat = (time * 0.62 + s.id * 0.37) % 1;
        if (beat < 0.05 || (beat > 0.11 && beat < 0.16)) {
          const cr = Math.cos(roll), sr = Math.sin(roll), size = def.radius * 0.06 + 0.35;
          for (const [tx, ty, tz] of mesh.tips) {
            const side = tz * cr - ty * sr, up = ty * cr + tz * sr;
            fx.glow(x + c * tx - sn * side, y + up, z + sn * tx + c * side, size, [1.0, 0.93, 0.85], 2.6);
          }
        }
      }
      // burning hulls vent fire
      if (health < 0.45 && px > 8 && Math.random() < dt * (def.fighter ? 5 : 14) * Q.particles) {
        const off = rand(-0.6, 0.6) * def.radius;
        fx.particle({ x: x + c * off, y: y + 0.6, z: z + sn * off, vx: rand(-2, 2), vy: rand(1, 4), vz: rand(-2, 2), size: def.radius * 0.2, grow: def.radius * 0.26, life: rand(0.3, 0.8), color: [1.0, 0.3, 0.05], k: 1.6, kind: 4 });
      }
      // team markers: always for the selection, otherwise only where they help
      if (isSel) fx.ring(x, y - 1.2, z, def.radius * 1.55, [0.4, 1.0, 0.6], 0.9, 0.6 * ringSel);
      else if (ringK > 0.02 && !busy && px > 5 && (!def.fighter || Q.level === 2)) fx.ring(x, y - 1.2, z, def.radius * 1.2, look.mark, 0.4, clamp((cam.dist - 60) / 300, 0.08, 0.5) * 0.55 * ringK);
      if (cam.dist > 250 && px > 3.5) fx.glow(x, y + 0.5, z, depth * (def.fighter ? 0.0032 : 0.005), look.mark, 0.8);
      if (def.aura && px > 10) fx.ring(x, -3, z, def.aura.radius, def.aura.slow ? GAS : look.mark, 0.6, (isSel ? 0.3 : 0.1) * (isSel ? ringSel : ringK));
      if (def.capture && isSel) fx.ring(x, -3, z, def.capture, look.mark, 0.6, 0.25 * ringSel);
    }
    if (s.shieldFlash > 0 && px > 4 && nShields < Q.shields) {
      const col = look.engine;
      sd.set([x, s.ry + (def.structure ? 2 : 0), z, def.radius * 1.35, s.shieldDX, 0, s.shieldDZ, s.shieldFlash, col[0], col[1], col[2], 1], nShields++ * SHIELD_FLOATS);
    }
  }

  drawShots(alpha, dt, time);
  drawBeams(dt, time);
  drawMarkers(dt);
  drawHazards(time);
  drawBuildAids(time);
  if (tutorial.mark && G.started) {
    const m = tutorial.mark, r = 16 + 4 * Math.sin(time * 4);
    fx.ring(m.x, 0, m.z, r, [1.0, 0.85, 0.3], 2.6, 0.95);
    fx.line(m.x, 14, m.z, m.x, 46, m.z, 1.1, [1.0, 0.85, 0.3], 2, 0.8);
  }
  fx.update(G.paused ? 0 : dt * G.speed, renderer.frameData);
  return { sprites: fx.count(), shields: nShields };
}

function drawShots(alpha, dt, time) {
  const fx = G.fx, focus = fx.focus, shots = G.sim.shots;
  const thin = shots.length > 1500;
  for (let i = 0; i < shots.length; i++) {
    const q = shots[i];
    if (Math.abs(q.x - focus.x) > focus.r || Math.abs(q.z - focus.z) > focus.r) continue;
    const v = q.w.visual, kind = q.w.type;
    const x = q.px + (q.x - q.px) * alpha, y = q.py + (q.y - q.py) * alpha, z = q.pz + (q.z - q.pz) * alpha;
    if (kind === 'missile') {
      const k = Math.min(q.age, 0.22);
      fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, v.width, v.trail, 2.2, 0.8);
      fx.glow(x, y, z, v.width * 4.5, v.color, v.glow);
      if (!G.paused && !thin && Math.random() < dt * 30) fx.particle({ x, y, z, size: v.width, grow: v.width * 2, life: 0.55, color: v.trail, k: 0.8 });
    } else if (kind === 'plasma') {
      const k = v.length / (q.w.speed || 1);
      fx.orb(x, y, z, v.width * 2.2, v.color, v.glow * 0.8);
      fx.line(x, y, z, x - q.vx * k * 2.5, y - q.vy * k * 2.5, z - q.vz * k * 2.5, v.width, v.color, 1.2, 0.5);
      if (v.width > 1.5) {
        fx.glow(x, y, z, v.width * 4.5, v.color, 0.7);
        if (!G.paused && Math.random() < dt * 20) fx.particle({ x, y, z, vx: rand(-6, 6), vy: rand(-6, 6), vz: rand(-6, 6), size: 0.5, life: 0.4, color: v.color, k: 2 });
      }
    } else if (kind === 'bomb') {
      if (q.w.damageType === 'plasma') {
        fx.orb(x, y, z, v.width * 2.4, v.color, v.glow);
        fx.glow(x, y, z, v.width * 5, v.color, 0.6);
      } else {
        const k = 0.02;
        fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, v.width * 0.7, [0.35, 0.32, 0.3], 1.3);
        fx.glow(x - q.vx * k, y - q.vy * k, z - q.vz * k, v.width * 2, v.color, 1.8);
      }
    } else {
      // laser bolts are long clean lines; bullets are short hot tracers
      const k = v.length / (q.w.speed || 1);
      fx.line(x, y, z, x - q.vx * k, y - q.vy * k, z - q.vz * k, v.width, v.color, v.glow);
      if (kind === 'pulse' && !thin) fx.glow(x, y, z, v.width * 3, v.color, 0.9);
      if (kind === 'bullet') fx.glow(x, y, z, v.width * 2, [1, 0.9, 0.7], 2);
    }
  }
}

function drawBeams(dt, time) {
  const fx = G.fx;
  for (const b of G.sim.beams) {
    const s = G.sim.byId.get(b.ship), t = G.sim.byId.get(b.target);
    if (!s || !t || s.rx === undefined || t.rx === undefined) continue;
    const v = b.w.visual;
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    const ax = s.rx + c * b.at[0] - sn * b.at[2], ay = s.ry + b.at[1], az = s.rz + sn * b.at[0] + c * b.at[2];
    const env = Math.min(1, b.time * 7, (b.w.duration - b.time) * 4);
    const wob = 1 + Math.sin(time * 60) * 0.12;
    const tx = t.rx + Math.sin(time * 9 + b.ship) * t.def.radius * 0.25, tz = t.rz + Math.cos(time * 7) * t.def.radius * 0.25;
    fx.line(ax, ay, az, tx, t.ry, tz, v.width * wob * env, v.color, v.glow);
    fx.line(ax, ay, az, tx, t.ry, tz, v.width * 3 * env, v.color, 0.35);
    fx.glow(ax, ay, az, v.width * 4 * env, v.color, v.glow);
    fx.glow(tx, t.ry, tz, v.impact * 2 * env * wob, v.color, v.glow);
    if (!G.paused && Math.random() < dt * 30) {
      fx.particle({ x: tx, y: t.ry, z: tz, vx: rand(-16, 16), vy: rand(-6, 12), vz: rand(-16, 16), size: 0.14, life: 0.35, color: v.color, k: 4, kind: 1 });
    }
  }
}

function drawMarkers(dt) {
  const markers = G.markers;
  for (let i = markers.length - 1; i >= 0; i--) {
    const m = markers[i];
    m.age += dt;
    if (m.age > 0.8) { markers.splice(i, 1); continue; }
    const t = m.target && G.sim.byId.get(m.target);
    const k = 1 - m.age / 0.8;
    G.fx.ring(t ? t.x : m.x, t ? t.y : 0, t ? t.z : m.z, (t ? t.def.radius * 1.6 : 3) + k * 6, m.color, 2, k);
  }
}

// wrecks, barriers, lingering fields and incoming strikes
function drawHazards(time) {
  const fx = G.fx, sim = G.sim, debris = G.renderer.meshes.get('debris');
  sim.wrecks.forEach((w, i) => {
    if (Math.abs(w.x - fx.focus.x) > fx.focus.r || Math.abs(w.z - fx.focus.z) > fx.focus.r) return;
    for (let k = 0; k < 2; k++) {
      const a = w.x * 3 + w.z + k * 2.4 + i;
      writeInstance(debris, w.x + Math.cos(a) * (1 + k), -5 - k, w.z + Math.sin(a) * (1 + k), a + time * 0.2, 0, a * 2 + time * 0.15, 0.55 + k * 0.3, [0.09, 0.08, 0.08], 0.6, ORE, 0.6);
    }
  });
  for (const w of sim.walls) {
    const color = lookOf(w.p).mark;
    for (const y of [-1, 3, 7]) fx.line(w.ax, y, w.az, w.bx, y, w.bz, 0.3, color, 1.6, 0.45 + 0.2 * Math.sin(time * 5 + y));
  }
  for (const f of sim.fields) {
    const color = lookOf(f.p).mark, fade = Math.min(1, f.time);
    fx.ring(f.x, -2, f.z, f.radius, color, 2.2, 0.85 * fade);
    if (f.kind !== 'dome') { fx.ring(f.x, -2, f.z, f.radius * (0.3 + 0.7 * ((time * 0.8) % 1)), [1.0, 0.45, 0.3], 1.6, 0.4 * fade); continue; }
    for (const k of [0.45, 0.75, 0.93]) fx.ring(f.x, f.radius * k * 0.8, f.z, f.radius * Math.sqrt(1 - k * k), color, 1.4, 0.45 * fade);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + time * 0.3, ca = Math.cos(a) * f.radius, sa = Math.sin(a) * f.radius;
      fx.line(f.x + ca, -2, f.z + sa, f.x + ca * 0.55, f.radius * 0.66, f.z + sa * 0.55, 0.25, color, 1.4, 0.35 * fade);
    }
  }
  for (const zone of sim.zones) fx.glow(zone.x, -1, zone.z, zone.radius * 1.2, zone.damageType === 'ion' ? [0.75, 0.2, 1.0] : [1.0, 0.25, 0.7], 0.9, Math.min(0.5, zone.time * 0.3));
  for (const w of sim.warps) {
    const near = 1 - w.time / WARP.delay, r = sim.def(w.p,w.type).radius;
    fx.ring(w.x,0,w.z,r*(1.65-0.65*near),[0.32,0.18,0.55],2,0.3+near*0.5);
  }
  for (const s of sim.strikes) {
    const near = 1 - s.time / STRIKE.delay;
    fx.ring(s.x, 0, s.z, STRIKE.radius, [1.0, 0.35, 0.2], 2.5, 0.9);
    fx.ring(s.x, 0, s.z, STRIKE.radius * (1 - near) + 2, [1.0, 0.8, 0.4], 2.5, 0.9);
    fx.line(s.x, 500, s.z, s.x, 0, s.z, 0.4 + near * near * 6, [1.0, 0.8, 0.5], 3, 0.3 + near * 0.7);
  }
}

const DIMMED = [0, 0, 0];
function drawStructure(s, time, dt, look, px) {
  const fx = G.fx, meshes = G.renderer.meshes;
  const def = s.def, faction = G.setup.players[s.p].faction;
  const built = s.progress >= 1;
  const health = (s.hull + s.armor) / (def.hull + def.armor);
  const damage = built ? clamp(1 - health, 0, 1) : 0;
  const rise = 0.35 + 0.65 * s.progress;
  const { x, y, z } = s;
  const lean = px > 26 ? '' : ':far';
  const yaw = G.sim.facing(s.p);
  const isSel = G.selected.has(s.id);
  // short of power, whatever draws on it sags and blinks, and everything strains
  const power = G.sim.players[s.p].power;
  const strain = built && power < 1 ? 1 - power : 0, eater = def.power < 0;
  let dark = 1, tint = look.hull;
  if (strain > 0 && eater) {
    const blink = Math.sin(time * 21 + s.id * 3.1) + Math.sin(time * 8.3 + s.id * 1.7) > 1.5 - strain * 2.2;
    dark = blink ? 0.04 : 0.1 + 0.3 * power;
    const k = 0.5 + 0.5 * power;
    tint = DIMMED;
    tint[0] = look.hull[0] * k; tint[1] = look.hull[1] * k; tint[2] = look.hull[2] * k;
  }
  writeInstance(meshes.get(`${def.model}_${faction}${lean}`), x, y, z, yaw, 0, 0, rise, tint, damage, look.accent, dark);
  const head = meshes.get(`${def.model}_head_${faction}${lean}`);
  if (head) writeInstance(head, x, y, z, s.heading, 0, 0, rise, tint, damage, look.accent, dark);
  if (def.kind === 'nexus') writeInstance(meshes.get(`nexusring_${faction}${lean}`), x, y + 14.5, z, time * 0.25, 0, 0, rise, look.hull, damage, look.accent, 1);
  if (isSel) fx.ring(x, y - 1, z, def.radius * 1.3, [0.4, 1.0, 0.6], 0.9, 0.65 * ringSel);
  else if (ringK > 0.02) fx.ring(x, y - 1, z, def.radius * 1.3, look.mark, 0.4, 0.18 * ringK);
  if (!built) {
    // welding sparks and a progress ring
    fx.ring(x, y + s.progress * 10, z, def.radius * 1.1, look.mark, 1.4, 0.8);
    if (!G.paused && px > 6 && Math.random() < dt * 25) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.3, 0.9);
      fx.particle({ x: x + Math.cos(a) * d, y: y + rand(-2, 6), z: z + Math.sin(a) * d, vx: rand(-6, 6), vy: rand(2, 9), vz: rand(-6, 6), size: 0.14, life: 0.5, color: [1.0, 0.75, 0.3], k: 5, kind: 1 });
    }
    return;
  }
  // a badly hurt building burns: flames and sparks, worse the nearer it is to dying
  if (built && health < 0.55 && px > 5) {
    const sev = (0.55 - health) / 0.55;
    for (let i = 0; i < 1 + Math.round(sev * 2); i++) {
      const a = s.id * 2.4 + i * 2.1, r = def.radius * 0.5, flick = 0.7 + 0.3 * Math.sin(time * (9 + i * 3) + s.id);
      fx.glow(x + Math.cos(a) * r, y + def.radius * (0.4 + 0.2 * i), z + Math.sin(a) * r, 2 + sev * 2.5, [1.0, 0.42, 0.1], (1.4 + sev * 2) * flick, 0.8);
    }
    if (!G.paused && Math.random() < dt * (3 + sev * 14)) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.1, 0.7);
      fx.particle({ x: x + Math.cos(a) * d, y: y + rand(0, def.radius * 0.8), z: z + Math.sin(a) * d, vx: rand(-1, 1), vy: rand(4, 9), vz: rand(-1, 1), size: rand(0.8, 1.6) * (1 + sev), grow: 1.2, life: rand(0.6, 1.1), color: Math.random() < 0.5 ? [1.0, 0.42, 0.08] : [1.0, 0.2, 0.04], k: 2, kind: 4 });
    }
    if (sev > 0.4 && !G.paused && Math.random() < dt * sev * 9) {
      fx.particle({ x, y: y + def.radius * 0.6, z, vx: rand(-10, 10), vy: rand(2, 12), vz: rand(-10, 10), size: 0.14, life: 0.5, color: [1.0, 0.7, 0.3], k: 5, kind: 1 });
    }
  }
  if (strain > 0 && px > 5) {
    // a red warning light, and sparks flying from the starved machinery
    const pulse = 0.5 + 0.5 * Math.sin(time * 6 + s.id);
    fx.glow(x, y + def.radius * 1.15, z, 2 + strain * 2, [1.0, 0.25, 0.15], 1.2 + 1.8 * pulse, 0.5 + 0.5 * strain);
    if (!G.paused && Math.random() < dt * strain * (eater ? 7 : 12)) {
      const a = Math.random() * Math.PI * 2, d = def.radius * rand(0.2, 1.0);
      const ax = x + Math.cos(a) * d, ay = y + rand(-1, def.radius * 0.9), az = z + Math.sin(a) * d;
      fx.particle({ x: ax, y: ay, z: az, vx: rand(-9, 9), vy: rand(1, 10), vz: rand(-9, 9), size: 0.16, life: 0.45, color: [0.75, 0.9, 1.0], k: 5, kind: 1 });
      fx.particle({ x: ax, y: ay, z: az, size: 1.6, life: 0.1, color: [0.7, 0.85, 1.0], k: 4 });
    }
  }
  // one orbiting light per upgrade tier, on its own ring
  for (let i = 0; i < def.level; i++) {
    const a = time * (0.7 + i * 0.25) * (i % 2 ? -1 : 1) + i * 2.1;
    const r = def.radius * 1.15, h = y + 4 + i * 2.2;
    fx.glow(x + Math.cos(a) * r, h, z + Math.sin(a) * r, 1.5, look.mark, 3);
    fx.line(x + Math.cos(a) * r, h, z + Math.sin(a) * r, x + Math.cos(a - 0.5) * r, h, z + Math.sin(a - 0.5) * r, 0.3, look.mark, 2, 0.8);
  }
  if (def.aura) {
    // faint until the tower is selected
    const color = def.aura.slow ? GAS : look.mark;
    const show = isSel ? 0.7 * ringSel : 0.25 * ringK;
    fx.ring(x, -3, z, def.aura.radius, color, 0.7, (0.22 + 0.08 * Math.sin(time * 2 + s.id)) * show);
    const t = (time * 0.35 + s.id * 0.37) % 1;
    fx.ring(x, -3, z, def.aura.radius * (def.aura.slow ? 1 - t : t) + 1, color, 0.8, 0.25 * Math.sin(t * Math.PI) * show);
  }
  if (s.node && s.node.amount > 0) {
    if (def.extracts === 'alloy') {
      for (let i = 0; i < (def.flags.drone ? 4 : 3); i++) {
        // mining drones shuttle between the platform and the rocks
        const a = time * 0.5 + i * 2.09 + s.id, swing = 0.5 + 0.5 * Math.sin(time * 0.9 + i * 2);
        const d = 8 + swing * 11, dx = x + Math.cos(a) * d, dz = z + Math.sin(a) * d, dy = y - 1 - swing * 4;
        fx.glow(dx, dy, dz, 1.1, look.engine, 2.2);
        if (swing > 0.6) fx.line(dx, dy, dz, dx + Math.cos(a) * 3, dy - 5, dz + Math.sin(a) * 3, 0.22, ORE, 3, (swing - 0.6) * 2.5);
      }
    } else {
      for (let i = 0; i < 14; i++) {
        const t = (time * 0.35 + i / 14) % 1, a = i * 2.4 + t * 5, d = 17 * (1 - t) + 1;
        fx.glow(x + Math.cos(a) * d, y - 4 + t * 8, z + Math.sin(a) * d, 0.9, i % 2 ? GAS : GAS2, 3, Math.sin(t * Math.PI));
      }
      fx.glow(x, y + 6, z, 4, GAS, 1.6);
    }
  }
  if (s.wreck) {
    fx.line(x, y + 3, z, s.wreck.x, -5, s.wreck.z, 0.35, ORE, 2.5, 0.7 + 0.3 * Math.sin(time * 20));
    fx.glow(s.wreck.x, -5, s.wreck.z, 3, ORE, 1.5);
  }
  if (s.queue && s.queue.length) {
    const sweep = Math.sin(time * 3) * def.radius * 0.6;
    for (const side of [-0.45, 0.45]) fx.line(x + sweep, y + 4, z + side * def.radius, x + sweep * 0.6, y - 1, z, 0.25, look.mark, 3, 0.8);
    fx.glow(x + sweep * 0.6, y - 1, z, 3, look.mark, 2.5);
  }
  if (health < 0.5 && !G.paused && Math.random() < dt * 8) {
    fx.particle({ x: x + rand(-0.6, 0.6) * def.radius, y: y + rand(0, 4), z: z + rand(-0.6, 0.6) * def.radius, vy: rand(2, 6), size: 1.4, grow: 3, life: rand(0.5, 1.1), color: [1.0, 0.3, 0.05], k: 1.6, kind: 4 });
  }
}

// rally point, strike reticle and the ghost of a structure being placed
function drawBuildAids(time) {
  const fx = G.fx, sim = G.sim;
  if (sim.wave && !(sim.wave.done && sim.wave.variant === 'assembly')) {
    const at = sim.players[G.me].drop;
    fx.ring(at.x,0,at.z,32 + 2*Math.sin(time*3),[0.2,1,0.8],1.5,hudLayout.lineBrightness);
  }
  const yard = selectedOwn((s) => s.queue);
  if (yard && yard.rallyX !== null) {
    fx.ring(yard.rallyX, 0, yard.rallyZ, 4 + Math.sin(time * 4), [0.4, 1.0, 0.6], 1.6, hudLayout.lineBrightness);
    fx.line(yard.x, 0, yard.z, yard.rallyX, 0, yard.rallyZ, 0.25, [0.4, 1.0, 0.6], 0.8, 0.5 * hudLayout.lineBrightness);
  }
  if (G.warping) {
    const g = groundAt(mouse.x, mouse.y);
    if (g) {
      const at = sim.warpSpot(G.me, g.x, g.z), r = G.warping === 'wave' ? 32 : sim.def(G.me, G.warping).radius + 4;
      fx.ring(at.x, 0, at.z, r, at.ok ? [0.4, 0.8, 1.0] : [1.0, 0.3, 0.2], 2, 0.9);
      fx.ring(at.x, 0, at.z, r * 0.5, at.ok ? [0.4, 0.8, 1.0] : [1.0, 0.3, 0.2], 1, 0.6);
    }
  }
  if (G.aiming) {
    const g = groundAt(mouse.x, mouse.y);
    if (g) fx.ring(g.x, 0, g.z, STRIKE.radius, [1.0, 0.5, 0.2], 2, 0.9);
  }
  if (!G.placing) return;
  for (const o of sim.objectives) {
    const radius = sim.objectiveSupply(G.me,o);
    if (radius) fx.ring(o.x,-3,o.z,radius,[0.2,0.7,1],0.5,0.5*hudLayout.lineBrightness);
  }
  const def = sim.def(G.me, G.placing), faction = G.setup.players[G.me].faction;
  for (const s of sim.ships) {
    if (s.p === G.me && s.def.structure && s.progress >= 1) fx.ring(s.x, -3, s.z, s.def.buildRange, [0.2, 0.7, 1.0], 0.5, 0.5 * hudLayout.lineBrightness);
  }
  const g = groundAt(mouse.x, mouse.y);
  if (!g) return;
  const at = sim.placement(G.me, G.placing, g.x, g.z);
  const tint = at.ok ? [0.15, 0.9, 0.4] : [1.0, 0.15, 0.1];
  const yaw = sim.facing(G.me);
  writeInstance(G.renderer.meshes.get(`${def.model}_${faction}`), at.x, -5, at.z, yaw, 0, 0, 1, tint, 0, tint, 1);
  const head = G.renderer.meshes.get(`${def.model}_head_${faction}`);
  if (head) writeInstance(head, at.x, -5, at.z, yaw, 0, 0, 1, tint, 0, tint, 1);
  fx.ring(at.x, -2, at.z, def.radius * 1.3, tint, 2, 1);
  const reach = def.guns.length ? def.guns[0].w.range : def.aura ? def.aura.radius : def.reach;
  if (reach) fx.ring(at.x, -2, at.z, reach, tint, 0.8, 0.6 * hudLayout.lineBrightness);
}
