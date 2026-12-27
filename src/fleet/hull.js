// Turns the authored hulls into vertex buffers. Runs on the page and in a worker, so it must not
// use anything of the game's.
//
// A packed vertex is 20 bytes: position, normal with occlusion, then material, part seed and wear.
const HULL_VERTEX = 20;
function fleetHulls() {
  const K = fleetKit(), { TOOLS, ...ALIENS } = alienFleet(K), STATIONS = stationFleet(K, TOOLS), SHAPES = { ...humanFleet(K), ...ALIENS, ...STATIONS };
  // an older ship already has the name maw
  SHAPES.alien_maw = SHAPES.maw; delete SHAPES.maw;
  const seedOf = (id) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
  const has = (unit) => Object.hasOwn(SHAPES, unit);
  function shape(unit, lod, rig = true) {
    const k = K.kit(seedOf(unit.replace('alien_', '')), lod, rig);
    SHAPES[unit](k);
    return k.done();
  }

  // How open each vertex is to the sky, read off the hull's own height from above and below.
  // Cheap, and it puts dark into the trenches and under the wings.
  const GX = 144, GZ = 104, CELL = 1.05, STEP = K.STRIDE;
  function occlusion(data, casters = data) {
    const top = new Float32Array(GX * GZ).fill(-1e3), low = new Float32Array(GX * GZ).fill(1e3);
    const cx = (x) => x / CELL + GX / 2, cz = (z) => z / CELL + GZ / 2;
    const put = (i, j, y) => { if (i >= 0 && j >= 0 && i < GX && j < GZ) { const c = j * GX + i; if (y > top[c]) top[c] = y; if (y < low[c]) low[c] = y; } };
    for (let t = 0; t < casters.length; t += STEP * 3) {
      const d = casters, a = t, b = t + STEP, c = b + STEP;
      const ax = cx(d[a]), az = cz(d[a + 2]), bx = cx(d[b]), bz = cz(d[b + 2]), qx = cx(d[c]), qz = cz(d[c + 2]);
      const x0 = Math.floor(Math.min(ax, bx, qx)), x1 = Math.floor(Math.max(ax, bx, qx)), z0 = Math.floor(Math.min(az, bz, qz)), z1 = Math.floor(Math.max(az, bz, qz));
      if (x1 - x0 < 2 && z1 - z0 < 2) { put(Math.floor((ax + bx + qx) / 3), Math.floor((az + bz + qz) / 3), (d[a + 1] + d[b + 1] + d[c + 1]) / 3); continue; }
      const area = (bx - ax) * (qz - az) - (qx - ax) * (bz - az);
      if (Math.abs(area) < 1e-6) continue;
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const u = ((i + 0.5 - ax) * (qz - az) - (qx - ax) * (j + 0.5 - az)) / area, v = ((bx - ax) * (j + 0.5 - az) - (i + 0.5 - ax) * (bz - az)) / area;
        if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) put(i, j, d[a + 1] + (d[b + 1] - d[a + 1]) * u + (d[c + 1] - d[a + 1]) * v);
      }
    }
    const DX = new Float64Array(24), DZ = new Float64Array(24), R2 = [1.6, 3.6, 8].map((r) => r * r), ux = [], uz = [];
    for (let i = 0; i < 8; i++) { ux.push(Math.cos(i * Math.PI / 4 + 0.3)); uz.push(Math.sin(i * Math.PI / 4 + 0.3)); [1.6, 3.6, 8].forEach((r, k) => { DX[i * 3 + k] = ux[i] * r / CELL; DZ[i * 3 + k] = uz[i] * r / CELL; }); }
    const out = new Float32Array(data.length / STEP);
    for (let v = 0, o = 0; v < data.length; v += STEP, o++) {
      const nx = data[v + 3], ny = data[v + 4], nz = data[v + 5], x = data[v] + nx * 0.7, y = data[v + 1] + ny * 0.5, z = data[v + 2] + nz * 0.7;
      const gx = cx(x), gz = cz(z);
      let up = 0, down = 0, total = 0;
      for (let d = 0; d < 8; d++) {
        const w = 0.3 + Math.max(0, ux[d] * nx + uz[d] * nz);
        let a = 0, b = 0;   // squared sines of the highest thing in this direction, above and below
        for (let k = 0; k < 3; k++) {
          const i = (gx + DX[d * 3 + k]) | 0, j = (gz + DZ[d * 3 + k]) | 0;
          if (i < 0 || j < 0 || i >= GX || j >= GZ) continue;
          const c = j * GX + i, h = top[c] - y, l = y - low[c];
          if (h > 0) { const q = h * h / (h * h + R2[k]); if (q > a) a = q; }
          if (l > 0) { const q = l * l / (l * l + R2[k]); if (q > b) b = q; }
        }
        up += Math.sqrt(a) * w; down += Math.sqrt(b) * w; total += w;
      }
      const i = Math.floor(cx(x)), j = Math.floor(cz(z)), c = i < 0 || j < 0 || i >= GX || j >= GZ ? -1 : j * GX + i;
      let A = 1 - up / total, B = 1 - down / total;
      if (c >= 0) { if (top[c] - y > 1.2) A *= 0.6; if (y - low[c] > 1.2) B *= 0.6; }
      const f = 0.5 + 0.5 * ny;
      out[o] = A * f + B * (1 - f);
    }
    return out;
  }

  function pack(data, open, pivot = [0, 0, 0]) {
    const n = data.length / STEP, buffer = new ArrayBuffer(n * HULL_VERTEX), f = new Float32Array(buffer), s = new Int8Array(buffer), u = new Uint8Array(buffer);
    for (let i = 0; i < n; i++) {
      const d = i * STEP, o = i * HULL_VERTEX, wear = data[d + 8];
      for (let k = 0; k < 3; k++) { f[o / 4 + k] = data[d + k] - pivot[k]; s[o + 12 + k] = Math.round(data[d + 3 + k] * 127); }
      s[o + 15] = Math.round((open ? open[i] : 1) * 127);
      u[o + 16] = data[d + 6];
      u[o + 17] = data[d + 7] * 255;
      u[o + 18] = wear > 0 ? Math.max(1, Math.min(255, wear * 255)) : 0;
    }
    return weld(buffer);
  }
  // Triangles share corners: keep each different vertex once and list them by number.
  function weld(buffer) {
    const W = HULL_VERTEX / 4, u = new Uint32Array(buffer), n = u.length / W, index = new Uint32Array(n);
    let size = 1024; while (size < n * 2) size *= 2;
    const slots = new Int32Array(size).fill(-1);
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const o = i * W;
      let h = 0;
      for (let k = 0; k < W; k++) h = Math.imul(h ^ u[o + k], 0x9E3779B1) ^ (h >>> 15);
      h = (h ^ (h >>> 13)) & (size - 1);
      for (;; h = (h + 1) & (size - 1)) {
        const s = slots[h];
        if (s < 0) { slots[h] = kept; u.copyWithin(kept * W, o, o + W); index[i] = kept++; break; }
        const q = s * W;
        if (u[q] === u[o] && u[q + 1] === u[o + 1] && u[q + 2] === u[o + 2] && u[q + 3] === u[o + 3] && u[q + 4] === u[o + 4]) { index[i] = s; break; }
      }
    }
    return { verts: buffer.slice(0, kept * HULL_VERTEX), index };
  }

  // The same corners joined into fewer triangles, for a hull seen from afar: everything within one
  // cell of the given size becomes a point, and what has collapsed or doubled up is left out.
  function thin({ verts, index }, cell) {
    const W = HULL_VERTEX / 4, f = new Float32Array(verts), s = new Int8Array(verts), m = new Uint8Array(verts), n = f.length / W;
    const cells = new Map(), firsts = new Map(), at = new Uint32Array(n), first = new Uint32Array(n), out = [], seen = new Set();
    for (let i = 0; i < n; i++) {
      const key = (Math.round(f[i * W] / cell) + 512) * 1048576 + (Math.round(f[i * W + 1] / cell) + 512) * 1024 + Math.round(f[i * W + 2] / cell) + 512;
      let c = cells.get(key);
      if (c === undefined) cells.set(key, (c = cells.size));
      at[i] = c;
      const o = i * HULL_VERTEX, x = Math.abs(s[o + 12]), y = Math.abs(s[o + 13]), z = Math.abs(s[o + 14]), axis = y >= x && y >= z ? 0 : x >= z ? 1 : 2;
      const face = c * 256 + (axis * 2 + (s[o + 12 + [1, 0, 2][axis]] < 0 ? 1 : 0)) * 32 + m[o + 16];
      let r = firsts.get(face);
      if (r === undefined) firsts.set(face, (r = i));
      first[i] = r;
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = at[index[i]], b = at[index[i + 1]], c = at[index[i + 2]];
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c), key = (lo * 131072 + (a + b + c - lo - hi)) * 131072 + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(first[index[i]], first[index[i + 1]], first[index[i + 2]]);
    }
    return new Uint32Array(out);
  }

  // Everything the game needs to draw one hull, in the 100-unit space it was authored in.
  function hull(unit, lod) {
    // 3 and 4 are whole ships with their guns in place, for pictures
    const s = lod > 2 ? shape(unit, 4 - lod, false) : shape(unit, lod), all = Object.values(s.pieces);
    let casters = s.data;
    if (all.length) { casters = new Float32Array(s.data.length + all.reduce((a, p) => a + p.data.length, 0)); let o = 0; for (const p of [s, ...all]) { casters.set(p.data, o); o += p.data.length; } }
    const pieces = {};
    for (const [name, p] of Object.entries(s.pieces)) pieces[name] = { ...pack(p.data, occlusion(p.data), p.pivot), pivot: p.pivot, turns: p.turns, travel: p.travel };
    let left = 0, right = 0, top = 0;
    for (let i = 0; i < s.data.length; i += STEP) { if (s.data[i + 2] < s.data[left + 2]) left = i; if (s.data[i + 2] > s.data[right + 2]) right = i; if (s.data[i + 1] > s.data[top + 1]) top = i; }
    const packed = pack(s.data, occlusion(s.data, casters));
    if (lod === 1 || lod === 2) packed.slim = thin(packed, lod === 1 ? 1 : 2.1);
    if (lod === 1 || lod === 2) packed.lean = thin(packed, lod === 1 ? 2 : 4.5);   // for weak devices
    return {
      ...packed, pieces, mounts: s.mounts, stripes: s.stripes, halos: s.halos, glow: s.glow,
      engines: s.plumes.sort((a, b) => b.r - a.r).map(({ p, d, r }) => { const l = Math.hypot(d[0], d[2]) || 1; return [...p, r, d[0] / l, d[2] / l]; }),
      tips: [left, right, top].map((i) => [...s.data.subarray(i, i + 3)]),
    };
  }

  // Turrets are shared by every ship: a gunhouse, and one barrel for each length.
  const GUNS = [5.2, 6, 6.4, 6.6];
  function turrets() {
    const make = (lod, fn) => { const k = K.kit(5, lod); fn(k); const { data } = k.done(); return pack(data, occlusion(data)); };
    const out = {};
    for (const n of [2, 3]) out[`house${n}`] = make(0, (k) => k.gunhouse(n, 0));
    for (const l of GUNS) out[`gun${l}`] = make(0, (k) => k.barrel(0, l));
    for (const n of [2, 3]) out[`far${n}`] = make(1, (k) => { k.gunhouse(n, 0); for (let i = 0; i < n; i++) k.barrel((i - (n - 1) / 2) * (n > 2 ? 0.95 : 1.25), 5.2); });
    return out;
  }
  // points that bound a hull, for framing it
  const bounds = new Map();
  const extent = (unit) => { if (!bounds.has(unit)) { const { data } = shape(unit, 2, false), p = []; for (let i = 0; i < data.length; i += STEP) p.push(data[i], data[i + 1], data[i + 2]); bounds.set(unit, p); } return bounds.get(unit); };
  return { has, shape, extent, hull, pack, turrets, units: Object.keys(SHAPES), stations: Object.keys(STATIONS), STEP };
}
