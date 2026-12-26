// ============================================================================
// Guns that move: turrets follow their targets, barrels kick and glow, big weapons draw charge.
// Cosmetic only. It reads the simulation and never writes to anything the simulation reads.
// ============================================================================
const gunStates = new WeakMap();
// pieces of a hull that move by themselves
const MOVING = { siege_barge: ['house', 'barrel'], longbow: ['barrel'], gravedigger: ['barrel'], vengeance: ['gun0', 'gun1', 'gun2', 'gun3'] };

function gunState(s, mesh) {
  let g = gunStates.get(s);
  if (g && g.count === mesh.mounts.length) return g;
  const n = mesh.mounts.length;
  g = { count: n, yaw: Float32Array.from(mesh.mounts, (m) => m.yaw), fired: new Float64Array(n * 3).fill(-99), heat: new Float32Array(n * 3), seen: new Float64Array(n).fill(-99), owner: new Array(n).fill(null), main: { yaw: 0, fired: -99, seen: -99, heat: 0, gun: null, hot: null } };
  for (const gun of s.guns) (gun.muzzles || []).forEach((m, j) => {
    if (m.reach && m.turret >= 0) g.owner[m.turret] = { gun, hot: gun.hot[j] };
    else if (m.turret === -1 || (!g.main.gun && gun === s.guns[0])) Object.assign(g.main, { gun, hot: gun.hot[j] });
  });
  gunStates.set(s, g);
  return g;
}

// straight back in an instant, then a slower run out
const kick = (t, hold) => (t < 0 ? 0 : t < 0.035 ? t / 0.035 : Math.exp(-(t - 0.035) / hold));
const turnTo = (from, to, most) => from + clamp(wrapAngle(to - from), -most, most);

let gunsDrawn = 0;
function drawGuns(s, mesh, x, y, z, heading, roll, px, hull, damage, accent, finish, jump, now, dt) {
  const meshes = G.renderer.meshes, sim = G.sim, g = gunState(s, mesh), S = s.def.scale || 1, unitPx = px / s.def.radius * S;
  const c = Math.cos(heading), sn = Math.sin(heading), cb = Math.cos(roll), sb = -Math.sin(roll);
  const enemy = sim.byId.get(s.target) || (s.order.kind === 'attack' ? sim.byId.get(s.order.target) : null);
  const wide = s.def.radius * 0.12, lite = G.renderer.quality.lite;
  const put = (m, lx, ly, lz, yaw, pitch, turn, k, power) => {
    lx *= S; ly *= S; lz *= S; k *= S;
    const side = lz * cb - ly * sb;
    writeInstance(m, x + c * lx - sn * side, y + ly * cb + lz * sb, z + sn * lx + c * side, heading + yaw, pitch - Math.sin(yaw) * roll, turn + Math.cos(yaw) * roll, k, hull, damage, accent, power, jump, finish, s.id);
  };
  // where a gun on this spot wants to point, or null to go back to rest
  const bearing = (own, px0, pz0) => {
    px0 *= S; pz0 *= S;
    let t = enemy;
    if (own && now - own.hot.time < 3) t = sim.byId.get(own.gun.target) || t;
    if (!t || !t.alive) return null;
    const dx = (t.rx ?? t.x) - (x + c * px0 - sn * pz0), dz = (t.rz ?? t.z) - (z + sn * px0 + c * pz0), out = dz * c - dx * sn;
    const far = (own ? own.gun.w.range * 1.35 : 160) + t.def.radius;
    if (dx * dx + dz * dz > far * far || (Math.abs(pz0) > wide && out * Math.sign(pz0) < -0.35 * Math.hypot(dx, dz))) return null;
    return Math.atan2(dz, dx) - heading;
  };

  for (let i = 0; i < mesh.mounts.length; i++) {
    const m = mesh.mounts[i], size = m.k * 2.8 * unitPx, own = g.owner[i];
    if (size < (lite ? 2.5 : 1.3) || gunsDrawn > 7000) continue;
    const want = bearing(own, m.p[0], m.p[2]);
    if (own && own.hot.time !== g.seen[i]) {   // it fired since the last frame
      g.seen[i] = own.hot.time;
      const b = i * 3 + own.hot.barrel;
      g.fired[b] = own.hot.time;
      g.heat[b] = Math.min(1, g.heat[b] + 0.55);
      g.yaw[i] = own.hot.aim;
    }
    const idle = G.preview ? m.yaw + 0.5 * Math.sin(now * 0.5 + i * 1.7) : m.yaw;
    g.yaw[i] = turnTo(g.yaw[i], want ?? idle, dt * (want === null ? 0.7 : 3.2));
    const yaw = g.yaw[i], ca = Math.cos(yaw), sa = Math.sin(yaw), flip = m.down ? Math.PI : 0;
    if (size < (lite ? 12 : 6)) {
      gunsDrawn++;
      put(meshes.get(m.guns > 2 ? 'gun:far3' : 'gun:far2'), m.p[0], m.p[1], m.p[2], yaw, 0, flip, m.k, 0);
      continue;
    }
    gunsDrawn += 1 + m.guns;
    const barrel = meshes.get(`gun:gun${m.len}`), hold = 0.1 + Math.min(0.2, m.k * 0.2);
    let rock = 0;
    for (let b = 0; b < m.guns; b++) {
      const j = i * 3 + b, r = kick(now - g.fired[j], hold);
      g.heat[j] *= Math.exp(-dt * 1.5);
      rock = Math.max(rock, r);
      const q = (b - (m.guns - 1) / 2) * (m.guns > 2 ? 0.95 : 1.25) * m.k * (m.down ? -1 : 1), back = r * 1.7 * m.k;
      put(barrel, m.p[0] - ca * back - sa * q, m.p[1], m.p[2] - sa * back + ca * q, yaw, r * 0.025, flip, m.k, g.heat[j]);
    }
    put(meshes.get(`gun:house${m.guns}`), m.p[0] - ca * rock * 0.16 * m.k, m.p[1], m.p[2] - sa * rock * 0.16 * m.k, yaw, rock * 0.02, flip, m.k, 0);
  }

  // the great guns built into some of the hulls
  const parts = MOVING[mesh.unit];
  if (parts && mesh.lod < 2) {
    const pieces = hullStore.get(mesh.unit, mesh.lod).pieces, a = g.main, own = a.gun ? a : null;
    if (own && a.hot.time !== a.seen) { a.seen = a.fired = a.hot.time; a.heat = 1; if (pieces[parts[0]]?.turns) a.yaw = a.hot.aim; }
    a.heat *= Math.exp(-dt * 0.8);
    for (const name of parts) {
      const p = pieces[name];
      if (!p) continue;
      const [sx, sy, sz] = mesh.scale;
      // one of several: its number is its place in the firing order
      if (/\d$/.test(name)) {
        const n = +name.at(-1), own = s.guns[0], b = ((g.great ||= [])[n] ||= { fired: -99, heat: 0 }), t = own?.muzzles && !own.muzzles[n]?.reach && own.hot[n]?.time || -99;
        if (t !== b.fired) { b.fired = t; b.heat = 1; }
        b.heat *= Math.exp(-dt * 0.7);
        put(meshes.get(`${mesh.pieces || mesh.name}:${name}`), p.pivot[0] * sx - kick(now - t, 0.32) * p.travel * sx, p.pivot[1] * sy, p.pivot[2] * sz, 0, 0, 0, 1, b.heat);
        continue;
      }
      const X = p.pivot[0] * sx, Z = p.pivot[2] * sz;
      if (p.turns && name === parts[0]) a.yaw = turnTo(a.yaw, bearing(own, X, Z) ?? (G.preview ? 0.4 * Math.sin(now * 0.4) : 0), dt * 0.9);
      const yaw = p.turns ? a.yaw : 0, back = kick(now - a.fired, 0.45) * p.travel * sx;
      put(meshes.get(`${mesh.pieces || mesh.name}:${name}`), X - Math.cos(yaw) * back, p.pivot[1] * sy, Z - Math.sin(yaw) * back, yaw, 0, 0, 1, name === 'barrel' ? a.heat : 0);
    }
  }
}

// Guns without a turret: coils and crystals brighten before the shot and cool after it.
function drawCharge(s, x, y, z, heading, roll, now, dt) {
  const fx = G.fx, sim = G.sim, c = Math.cos(heading), sn = Math.sin(heading), cb = Math.cos(roll), sb = -Math.sin(roll);
  const human = s.def.faction === 'human', target = sim.byId.get(s.target);
  for (const gun of s.guns) {
    if (!gun.muzzles || gun.w.type === 'missile' && human || gun.w.caliber) continue;
    const w = gun.w, v = w.visual, build = Math.min(human ? 2.4 : 1.1, w.cooldown * 0.5), size = clamp(v.width * 2.2, s.def.radius * 0.03, s.def.radius * 0.07);
    const ready = target?.alive && gun.burst <= 0 && Math.hypot(target.x - s.x, target.z - s.z) < w.range * 1.1 + target.def.radius ? clamp(1 - gun.cd / build, 0, 1) : 0;
    gun.muzzles.forEach((m, j) => {
      if (m.reach) return;
      const [lx, ly, lz] = m.p, side = lz * cb - ly * sb, wx = x + c * lx - sn * side, wy = y + ly * cb + lz * sb, wz = z + sn * lx + c * side;
      const cool = Math.exp(-(now - gun.hot[j].time) * (human ? 2.2 : 3.5)), k = Math.max(j === gun.next ? ready * ready : 0, now - gun.hot[j].time < 2 ? cool : 0);
      if (k < 0.03) return;
      const col = human ? [0.35, 0.75, 1] : v.color;
      fx.glow(wx, wy, wz, size * (1 + 2 * k), col, 0.4 + 2.2 * k, k);
      if (!human) fx.glow(wx, wy, wz, size * 0.8 * k, [1, 1, 1], 2.5, k);
      // light running up the accelerator
      if (human) for (let n = 0; n < 9 * k; n++) { const b = s.def.radius * (0.1 + n * 0.075); fx.glow(wx - c * b, wy + 0.02 * s.def.radius, wz - sn * b, size * 0.9, col, 0.5 + k, 0.8 * k); }
      // motes drawn into the emitter
      else if (j === gun.next && ready > 0.2 && !G.paused && Math.random() < dt * 26) {
        const a = Math.random() * 6.28, r = size * rand(2.5, 4.5), life = 0.28, ox = Math.cos(a) * r, oy = rand(-0.6, 0.6) * r, oz = Math.sin(a) * r;
        fx.particle({ x: wx + ox, y: wy + oy, z: wz + oz, vx: -ox / life, vy: -oy / life, vz: -oz / life, size: size * 0.14, life, color: col, k: 3, kind: 1, drag: 0 });
      }
    });
  }
}

// the guns of a ship that is breaking up, dead in their mounts
function wreckGuns(mesh, h) {
  const meshes = G.renderer.meshes, cy = Math.cos(h.yaw), sy = Math.sin(h.yaw), cp = Math.cos(h.pitch), sp = Math.sin(h.pitch), cr = Math.cos(h.roll), sr = Math.sin(h.roll);
  const put = (m, at, yaw, flip, k) => {
    const [x, y, z] = at.map((v) => v * h.scale);
    k *= h.scale;
    const v = y * cr - z * sr, w = y * sr + z * cr, a = x * cp - v * sp, b = x * sp + v * cp, c = Math.cos(yaw), s = Math.sin(yaw);
    writeInstance(m, h.x + a * cy - w * sy, h.y + b, h.z + a * sy + w * cy, h.yaw + yaw, h.pitch * c - h.roll * s, h.roll * c + h.pitch * s + flip, k, h.hull, 0.58, [1, 0.4, 0.1], 0, 0, h.mark);
  };
  for (const m of mesh.mounts) put(meshes.get(m.guns > 2 ? 'gun:far3' : 'gun:far2'), m.p, m.yaw, m.down ? Math.PI : 0, m.k);
  for (const name of MOVING[mesh.unit] || []) { const p = hullStore.get(mesh.unit, 1).pieces[name]; if (p) put(meshes.get(`${mesh.name}:mid:${name}`), p.pivot.map((v, i) => v * mesh.scale[i]), 0, 0, 1); }
}
