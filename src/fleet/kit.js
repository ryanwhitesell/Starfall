// Modelling kit for the fleet. +x forward, +y up, ships about 100 units long.
// One function, so a worker can be handed its source and the game's own names stay clear.
function fleetKit() {
// Every vertex is position, normal, material, part seed, edge wear.
const MAT = { gun: 0, olive: 1, dark: 2, steel: 3, amber: 4, blue: 5, orange: 6, white: 7, copper: 8, deck: 9, cyan: 10, shell: 11, trim: 12, crystal: 13, silver: 14, bronze: 15, green: 16, fire: 17, purple: 18, hazard: 19, pearl: 20, flesh: 21, chitin: 22, molten: 23, muzzle: 24, membrane: 25, inner: 26 };
const STRIDE = 9;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ---- outlines in the x-z plane
const rect = (x0, x1, z0, z1, c = 0) => c ? [[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]] : [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
// half outline [x, z] from stern to bow, mirrored to a whole one
const whole = (half) => [...half, ...half.filter((p) => p[1] > 0.01).reverse().map(([x, z]) => [x, -z])];
const ccw = (p) => { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return a < 0 ? p.slice().reverse() : p; };
const inset = (poly, d) => {
  const n = poly.length, N = poly.map((a, i) => { const b = poly[(i + 1) % n], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; });
  return poly.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[0] + b[0]) / k * d, p[1] - (a[1] + b[1]) / k * d]; });
};
const inside = (poly, x, z) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
const ears = (poly) => {
  const id = poly.map((_, i) => i), res = [], area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  let guard = 0;
  while (id.length > 3 && guard++ < 500) {
    let cut = false;
    for (let i = 0; i < id.length; i++) {
      const ia = id[(i + id.length - 1) % id.length], ib = id[i], ic = id[(i + 1) % id.length], a = poly[ia], b = poly[ib], c = poly[ic];
      if (area(a, b, c) <= 1e-9) continue;
      if (id.some((k) => k !== ia && k !== ib && k !== ic && area(a, b, poly[k]) > 1e-9 && area(b, c, poly[k]) > 1e-9 && area(c, a, poly[k]) > 1e-9)) continue;
      res.push([ia, ib, ic]); id.splice(i, 1); cut = true; break;
    }
    if (!cut) id.splice(0, 1);
  }
  res.push(id.slice(0, 3));
  return res;
};
// Catmull-Rom through points
const curve = (pts, n = 40) => {
  const g = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  return Array.from({ length: n + 1 }, (_, k) => {
    const u = k / n * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(u)), t = u - i, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    return b.map((v, j) => 0.5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t * t * t));
  });
};

// lod 0 is everything, 1 drops small parts and thins curves, 2 keeps the silhouette.
// rig leaves turrets out of the hull and lists them in mounts, so that they can turn.
function kit(seed = 1, lod = 0, rig = false) {
  const out = [], plumes = [], stripes = [], mounts = [], pieces = {}, halos = [];
  let light = null;
  const CUT = [0, 1.9, 7][lod];
  let mute = 0, sink = out;
  // is a part this long and this wide worth drawing at this level?
  const small = (a, b) => mute > 0 || (CUT > 0 && Math.sqrt(Math.max(a, 0.01) * Math.max(b, 0.01)) * (T ? Math.hypot(T[0][0], T[1][0], T[2][0]) : 1) < CUT);
  const quiet = (fn) => { mute++; fn(); mute--; };
  let T = null, sd = 0.5, st = seed * 7919 + 13;
  const rnd = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ran = (a, b) => a + (b - a) * rnd();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const px = (p) => T ? [0, 1, 2].map((i) => T[i][0] * p[0] + T[i][1] * p[1] + T[i][2] * p[2] + T[i][3]) : p;
  const nx = (n) => T ? unit([0, 1, 2].map((i) => T[i][0] * n[0] + T[i][1] * n[1] + T[i][2] * n[2])) : n;
  // run fn inside a frame: origin plus the directions its x, y and z axes point
  const at = (o, X, Y, Z, fn) => {
    const old = T, A = [0, 1, 2].map((i) => [X[i], Y[i], Z[i], o[i]]);
    T = old ? [0, 1, 2].map((i) => [0, 1, 2, 3].map((j) => old[i][0] * A[0][j] + old[i][1] * A[1][j] + old[i][2] * A[2][j] + (j === 3 ? old[i][3] : 0))) : A;
    fn(); T = old;
  };
  const move = (x, y, z, fn, k = 1) => at([x, y, z], [k, 0, 0], [0, k, 0], [0, 0, k], fn);
  const both = (fn) => { fn(1); at([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1], () => fn(-1)); };
  const under = (fn) => at([0, 0, 0], [1, 0, 0], [0, -1, 0], [0, 0, 1], fn);
  const v = (p, n, mat, wear) => { p = px(p); n = nx(n); sink.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, sd, wear); };
  const tri = (a, b, c, n, mat, wear = 0) => { v(a, n, mat, wear); v(b, n, mat, wear); v(c, n, mat, wear); };
  const quad = (a, b, c, d, n, mat, wear = 0) => { tri(a, b, c, n, mat, wear); tri(a, c, d, n, mat, wear); };
  const quadN = (p, n, mat, wear = 0) => { for (const i of [0, 1, 2, 0, 2, 3]) v(p[i], n[i], mat, wear.length ? wear[i] : wear); };
  const part = () => { sd = rnd(); };

  // extruded outline with bevelled rims; y0 and y1 may be functions of (x, z)
  const plate = (poly, y0, y1, b = 0.25, mat = 0, o = {}) => {
    part();
    if (mute) return;
    if (lod) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const h = Math.abs((typeof y1 === 'function' ? y1(...poly[0]) : y1) - (typeof y0 === 'function' ? y0(...poly[0]) : y0)), s = [x1 - x0, z1 - z0, h].sort((a, c) => c - a);
      if (small(s[0], s[1])) return;
      if (lod > 1 || Math.max(...[b].flat()) < 0.45) b = 0;
    }
    poly = ccw(poly);
    const f0 = typeof y0 === 'function' ? y0 : () => y0, f1 = typeof y1 === 'function' ? y1 : () => y1;
    let [bh, bv] = Array.isArray(b) ? b : [b, b];
    const [c] = poly, th = Math.max(0.02, f1(...c) - f0(...c));
    bv = Math.min(bv, th * 0.48);
    const top = inset(poly, bh), low = inset(poly, o.keel ? o.keel[0] : bh), kv = o.keel ? o.keel[1] : bv, n = poly.length;
    const up = (f, s) => { const e = 0.5, [x, z] = c; return unit([-(f(x + e, z) - f(x - e, z)) * s, s, -(f(x, z + e) - f(x, z - e)) * s]); };
    const nt = up(f1, 1), nb = up(f0, -1);
    for (const [i, j, k] of ears(top)) tri(...[i, j, k].map((q) => [top[q][0], f1(...top[q]), top[q][1]]), nt, o.top ?? mat);
    for (const [i, j, k] of ears(low)) tri(...[i, j, k].map((q) => [low[q][0], f0(...low[q]), low[q][1]]), nb, mat);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = poly[i], d = poly[j], x = d[0] - a[0], z = d[1] - a[1], l = Math.hypot(x, z);
      if (l < 1e-4) continue;
      const N = [z / l, 0, -x / l], A = f1(...a), D = f1(...d), a0 = f0(...a), d0 = f0(...d), P = (q, y) => [q[0], y, q[1]];
      if (bh > 0) quad(P(a, A - bv), P(d, D - bv), P(top[j], f1(...top[j])), P(top[i], f1(...top[i])), unit([N[0] * bv, bh, N[2] * bv]), mat, bh < 0.7 ? 1 : 0.35);
      quad(P(a, a0 + kv), P(d, d0 + kv), P(d, D - bv), P(a, A - bv), N, mat);
      if (bh > 0 || o.keel) quad(P(low[i], f0(...low[i])), P(low[j], f0(...low[j])), P(d, d0 + kv), P(a, a0 + kv), unit([N[0] * kv, -(o.keel ? o.keel[0] : bh), N[2] * kv]), mat, 0.35);
    }
  };
  const box = (x, y, z, l, h, w, mat = 0, b = 0.15) => plate(rect(x - l / 2, x + l / 2, z - w / 2, z + w / 2), y - h / 2, y + h / 2, Math.min(b, l * 0.3, w * 0.3, h * 0.3), mat);
  const frameOf = (d) => { const X = unit(d), a = Math.abs(X[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], Z = unit(cross(X, a)); return [X, unit(cross(Z, X)), Z]; };
  // a box beam between two points
  const beam = (a, b, w = 0.5, h = w, mat = 2) => { const d = sub(b, a), [X, Y, Z] = frameOf(d), l = Math.hypot(...d); at(a, X, Y, Z, () => box(l / 2, 0, 0, l, h, w, mat, 0.1)); };
  // turned shape about an axis: profile [distance, radius, material?, wear?]
  const turn = (o, dir, prof, mat = 2, n = 20) => {
    part();
    if (mute) return;
    if (lod) {
      let r = 0, a = 1e9, b = -1e9;
      for (const [t, q] of prof) { r = Math.max(r, q); a = Math.min(a, t); b = Math.max(b, t); }
      if (small(Math.max(b - a, 2 * r), Math.min(b - a, 2 * r) + r * 0.5)) return;
      n = Math.min(n, lod > 1 ? 6 : r > 5 ? 18 : 10);
      if (lod > 1 && prof.length > 7) prof = prof.filter((p, i) => i === 0 || i === prof.length - 1 || p[1] > r * 0.85 || i % 3 === 0);
    }
    const [X, Y, Z] = frameOf(dir);
    for (let k = 0; k < prof.length - 1; k++) {
      const [t0, r0] = prof[k], [t1, r1, m = mat, w = 0] = prof[k + 1], sl = unit([r0 - r1, t1 - t0, 0]);
      for (let i = 0; i < n; i++) {
        const q = (a, t, r) => add(add(add(o, X, t), Y, Math.cos(a) * r), Z, Math.sin(a) * r), N = (a) => unit(add(add([X[0] * sl[0], X[1] * sl[0], X[2] * sl[0]], Y, Math.cos(a) * sl[1]), Z, Math.sin(a) * sl[1]));
        const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
        quadN([q(a, t0, r0), q(a, t1, r1), q(b, t1, r1), q(b, t0, r0)], [N(a), N(a), N(b), N(b)], m, w);
      }
    }
  };
  const rod = (a, b, r = 0.2, mat = 2, r1 = r, n = 8) => { const d = sub(b, a), l = Math.hypot(...d); turn(a, d, [[0, 0], [0, r], [l, r1], [l, 0]], mat, n); };
  const ball = (x, y, z, r, mat, ky = 1, n = 24) => turn([x, y - r * ky, z], [0, 1, 0], Array.from({ length: [13, 9, 5][lod] }, (_, i, e = [12, 8, 4][lod]) => { const a = i / e * Math.PI; return [r * ky * (1 - Math.cos(a)), r * Math.sin(a)]; }), mat, n);
  const ring = (o, dir, R, r, mat, n = 48, m = 10, from = 0, to = 1) => {
    part();
    if (mute || small(R * (to - from) * 3, r * 2)) return;
    if (lod) { n = Math.max(6, Math.round(n / (lod > 1 ? 4 : 2))); m = lod > 1 ? 3 : 5; }
    const [X, Y, Z] = frameOf(dir), q = (a, b) => { const e = add([0, 0, 0], Y, Math.cos(a)), c = add(e, Z, Math.sin(a)), N = add([X[0] * Math.sin(b), X[1] * Math.sin(b), X[2] * Math.sin(b)], c, Math.cos(b)); return [add(add(o, c, R), N, r), N]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const a = mix(from, to, i / n) * Math.PI * 2, b = mix(from, to, (i + 1) / n) * Math.PI * 2, c = j / m * Math.PI * 2, d = (j + 1) / m * Math.PI * 2, k = [q(a, c), q(b, c), q(b, d), q(a, d)];
      quadN(k.map((e) => e[0]), k.map((e) => e[1]), mat);
    }
  };
  // a grid of points with smooth normals; rows may close round on themselves
  const grid = (P, mat, o = {}) => {
    part();
    if (mute) return;
    if (lod) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const r of P) for (const p of r) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
      const s = [0, 1, 2].map((i) => hi[i] - lo[i]).sort((a, b) => b - a);
      if (small(s[0], s[1])) return;
    }
    const R = P.length, C = P[0].length, N = P.map((row, i) => row.map((p, j) => {
      const u = sub(P[Math.min(R - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
      const w = o.closed ? sub(row[(j + 1) % C], row[(j + C - 1) % C]) : sub(row[Math.min(C - 1, j + 1)], row[Math.max(0, j - 1)]);
      const c = unit(cross(u, w)), f = o.face ? o.face(p, i, j) : [0, 1, 0];
      return !Number.isFinite(c[0]) || Math.hypot(...c) < 0.5 ? unit(f) : dot3(c, f) < 0 ? [-c[0], -c[1], -c[2]] : c;
    }));
    if (lod && !o.thin) {
      // the same surface through fewer points, with the full surface's normals
      const pick2 = (n, most, wrap) => { const m = Math.min(n, most); return Array.from({ length: m }, (_, i) => Math.round(i * (wrap ? n / m : (n - 1) / (m - 1)))); };
      const rows = pick2(R, Math.max(4, Math.ceil(R / (lod > 1 ? 7 : 2.6))), false), cols = pick2(C, Math.max(o.closed ? (lod > 1 ? 5 : 8) : Math.min(C, 4), Math.ceil(C / (lod > 1 ? 6 : 2.6))), o.closed);
      for (let a = 0; a < rows.length - 1; a++) for (let b = 0; b < cols.length - (o.closed ? 0 : 1); b++) {
        const i = rows[a], e = rows[a + 1], j = cols[b], g = cols[(b + 1) % cols.length];
        quadN([P[i][j], P[e][j], P[e][g], P[i][g]], [N[i][j], N[e][j], N[e][g], N[i][g]], mat, o.wear && lod < 2 ? 0.4 : 0);
      }
      return;
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < (o.closed ? C : C - 1); j++) { const k = (j + 1) % C; quadN([P[i][j], P[i + 1][j], P[i + 1][k], P[i][k]], [N[i][j], N[i + 1][j], N[i + 1][k], N[i][k]], mat, o.wear ? (o.wear[i + 1] < o.wear[i] ? 0.001 : [o.wear[i], o.wear[i + 1], o.wear[i + 1], o.wear[i]]) : 0); }
  };
  const tube = (pts, r, mat, n = 24, m = 6) => {
    const R = typeof r === 'function' ? r : () => r;
    if (mute) return part();
    if (lod) {
      let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(...sub(pts[i], pts[i - 1]));
      if (small(l, R(0.3) * 2)) return part();
      n = Math.max(3, Math.round(n / (lod > 1 ? 6 : 2.5))); m = lod > 1 ? 3 : 4;
    }
    const c = curve(pts, n);
    grid(c.map((p, i) => { const [, Y, Z] = frameOf(sub(c[Math.min(n, i + 1)], c[Math.max(0, i - 1)])), q = R(i / n); return Array.from({ length: m }, (_, j) => { const a = j / m * Math.PI * 2; return add(add(p, Y, Math.cos(a) * q), Z, Math.sin(a) * q); }); }), mat, { closed: true, thin: true, face: (p, i) => sub(p, c[i]) });
  };

  // ------------------------------------------------------------ human machinery
  const lamp = (x, y, z, l, h, w, mat = 4) => { part(); box(x, y, z, l, h, w, mat, 0.01); };
  // cover an outline with panels, vents, pipes, hatches and small machines
  const greeb = (poly, y, o = {}) => {
    poly = ccw(poly);
    const f = typeof y === 'function' ? y : () => y, { s = 4.2, h = 0.8, d = 0.86, mats = [0, 0, 0, 1, 2], skip = [] } = o;
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    const cell = (x0, x1, z0, z1, deep) => {
      const l = x1 - x0, w = z1 - z0;
      if ((l > s || w > s * 0.75) && !(deep > 2 && l < s * 1.9 && w < s * 1.5 && rnd() < 0.22)) {
        const t = ran(0.32, 0.68);
        if (l > w * 1.15) { cell(x0, x0 + l * t, z0, z1, deep + 1); cell(x0 + l * t, x1, z0, z1, deep + 1); } else { cell(x0, x1, z0, z0 + w * t, deep + 1); cell(x0, x1, z0 + w * t, z1, deep + 1); }
        return;
      }
      const a = x0 + 0.1, b = x1 - 0.1, c = z0 + 0.1, e = z1 - 0.1, X = (a + b) / 2, Z = (c + e) / 2, L = b - a, W = e - c;
      if (L < 0.45 || W < 0.45 || rnd() > d) return;
      if (![[a, c], [b, c], [a, e], [b, e], [X, c], [X, e], [a, Z], [b, Z]].every((p) => inside(poly, ...p))) return;
      if (skip.some((k) => X > k[0] - L / 2 && X < k[1] + L / 2 && Z > k[2] - W / 2 && Z < k[3] + W / 2)) return;
      const Y = f(X, Z), k = rnd(), H = h * ran(0.3, 1), m = pick(mats);
      const slab = (r, y0, y1, bv, mt) => plate(r, (x, z) => f(x, z) + y0, (x, z) => f(x, z) + y1, bv, mt);
      if (k < 0.5) { slab(rect(a, b, c, e, Math.min(L, W) * pick([0, 0, 0.18])), -0.3, H * 0.7, 0.14, m); if (rnd() < 0.3 && L > 1.4) slab(rect(X - L * 0.25, X + L * 0.2, Z - W * 0.28, Z + W * 0.28), H * 0.4, H * 1.25, 0.12, pick([m, 2])); }
      else if (k < 0.62) { // vent
        slab(rect(a, b, c, e), -0.3, H * 0.35, 0.1, 2);
        const n = Math.max(2, Math.floor(L / 0.42)); for (let i = 0; i < n; i++) box(mix(a + 0.25, b - 0.25, (i + 0.5) / n), Y + H * 0.45, Z, 0.17, 0.26, W * 0.76, 3, 0.03);
      } else if (k < 0.73) { // pipes along the longer side
        const n = Math.max(2, Math.min(4, Math.floor(Math.min(L, W) / 0.5)));
        for (let i = 0; i < n; i++) { const q = (i + 0.5) / n; if (L > W) rod([a, Y + 0.18, mix(c, e, q)], [b, Y + 0.18, mix(c, e, q)], 0.17, i % 2 ? 3 : 2, 0.17, 6); else rod([mix(a, b, q), Y + 0.18, c], [mix(a, b, q), Y + 0.18, e], 0.17, i % 2 ? 3 : 2, 0.17, 6); }
      } else if (k < 0.8) { const r = Math.min(L, W) * 0.36; turn([X, Y - 0.1, Z], [0, 1, 0], [[0, r * 1.15], [H * 0.4, r * 1.15], [H * 0.4, r], [H * 0.9, r * 0.85, m, 1], [H * 1.05, 0]], 2, 12); }
      else if (k < 0.89) { slab(rect(a, b, c, e), -0.3, H * 0.5, 0.12, m); lamp(X + L * 0.24, Y + H * 0.5, Z, Math.min(0.5, L * 0.2), 0.12, Math.min(0.28, W * 0.3)); if (L > 1.5) lamp(X - L * 0.1, Y + H * 0.5, Z, 0.3, 0.12, 0.2); }
      else if (k < 0.96) { slab(rect(a, b, c, e), -0.3, H, [0.35, 0.35], m); box(X, Y + H + 0.12, Z, L * 0.5, 0.24, W * 0.16, 2, 0.05); }
    };
    cell(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 0);
  };
  // dress the walls of an outline with armour blocks, window rows, pipes and recesses
  const flank = (poly, y0, y1, o = {}) => {
    poly = ccw(poly);
    const h = y1 - y0, { t = 0.9, mats = [0, 0, 1, 2], win = 0.4 } = o;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z);
      if (l < 1.6) return;
      // frame: x along the wall, y up, z outward
      at([a[0], 0, a[1]], [x / l, 0, z / l], [0, 1, 0], [z / l, 0, -x / l], () => {
        for (let s = 0.25; s < l - 0.8;) {
          const w = Math.min(ran(1.3, 4.6), l - 0.25 - s), X = s + w / 2, k = rnd(), d = t * ran(0.3, 1);
          if (k < win) {
            box(X, y0 + h * 0.5, 0, w - 0.15, h * 0.92, d * 0.7, 2, 0.1);
            const rows = h > 3 ? 2 : 1;
            for (let r = 0; r < rows; r++) for (let q = s + 0.4; q < s + w - 0.4; q += 0.55) if (rnd() < 0.72) lamp(q, y0 + h * (rows > 1 ? 0.33 + r * 0.34 : 0.5), d * 0.35, 0.3, 0.2, 0.08);
          } else if (k < 0.78) { box(X, y0 + h * ran(0.42, 0.58), 0, w - 0.12, h * ran(0.6, 1.05), d * 2, pick(mats), 0.18); if (rnd() < 0.4) box(X, y0 + h * 0.5, d, w * 0.5, h * 0.4, 0.3, 2, 0.06); }
          else if (k < 0.9) for (let r = 0; r < 3; r++) rod([s, y0 + h * (0.25 + r * 0.25), 0.25], [s + w, y0 + h * (0.25 + r * 0.25), 0.25], 0.16, r === 1 ? 3 : 2, 0.16, 6);
          else for (let q = s + 0.2; q < s + w - 0.1; q += 0.6) box(q, y0 + h * 0.5, 0.1, 0.22, h * 0.9, 0.7, 3, 0.05);
          s += w + 0.08;
        }
      });
    });
  };
  // a full hull block: armoured top and belly with a lit machinery trench between
  const hull = (poly, y0, y1, o = {}) => {
    poly = ccw(poly);
    const h = y1 - y0, m = o.mat ?? 0, core = inset(poly, o.trench ?? 0.9);
    plate(core, y0 + h * 0.2, y1 - h * 0.2, 0.1, 2);
    plate(poly, y1 - h * 0.42, y1, o.bevel || [0.7, 0.6], m);
    plate(inset(poly, 0.25), y0, y0 + h * 0.34, [0.4, 0.3], o.belly ?? 0, { keel: [Math.min(2.2, h * 0.3), h * 0.24] });
    flank(core, y0 + h * 0.33, y1 - h * 0.4, { win: 0.55, ...o.side });
    flank(inset(poly, 0.1), y1 - h * 0.36, y1 - Math.min(0.7, h * 0.12), { t: o.out ?? 0.55, win: 0.12, mats: [m, m, 0, 1, 2], ...o.belt });
    if (o.g !== 0) greeb(inset(poly, 1), y1, { h: o.g ?? 0.8, s: o.s ?? 4.2, d: o.d ?? 0.86, mats: o.mats || [0, m, m, 1, 2], skip: o.skip });
    under(() => greeb(inset(poly, Math.min(2.6, h * 0.34 + 0.5)), -y0, { h: 0.7, s: 5.5, d: 0.6, mats: [0, 0, 2] }));
  };
  // a smaller raised block
  const deck = (poly, y0, y1, o = {}) => {
    const m = o.mat ?? 0;
    plate(poly, y0, y1, o.bevel || 0.45, m, o);
    if (o.side !== 0) flank(poly, y0 + 0.1, y1 - 0.45, { t: 0.45, win: 0.4, mats: [m, 0, 2], ...o.side });
    if (o.g !== 0) greeb(inset(ccw(poly), 0.8), y1, { h: o.g ?? 0.6, s: o.s ?? 3, d: o.d ?? 0.85, mats: o.mats || [m, m, 0, 2], skip: o.skip });
  };
  const barrel = (q, L) => {
    turn([2.6, 1.9, q], [1, 0, 0], [[0, 0.36], [L * 0.35, 0.36, 3], [L * 0.35, 0.25], [L * 0.85, 0.22, 2], [L * 0.85, 0.34, 24], [L, 0.34, 24, 1], [L, 0.18], [L - 0.5, 0.18, 24], [L - 0.5, 0]], 2, 10);
  };
  const gunhouse = (guns, m) => {
    turn([0, -0.5, 0], [0, 1, 0], [[0, 2.6], [0.9, 2.6], [1, 2.4, 3, 1], [1, 2], [1.4, 2], [1.4, 0]], 2, 20);
    plate([[-2.6, -1.4], [-1.6, -2.1], [1, -2.1], [2.4, -1.3], [2.4, 1.3], [1, 2.1], [-1.6, 2.1], [-2.6, 1.4]], 0.9, (X) => 3 - Math.max(-9, X) * 0.12, [0.5, 0.6], m);
    box(-1.1, 3.2, 0, 1.6, 0.5, 1.7, 2); box(-0.7, 3.35, 1.1, 0.8, 0.6, 0.5, 0); box(0.7, 3.05, -0.9, 0.9, 0.3, 0.8, m); lamp(-0.2, 3.3, 1.1, 0.2, 0.2, 0.3);
    both(() => { box(-0.4, 1.9, 2.1, 2, 1, 0.4, 2, 0.1); });
    for (let i = 0; i < guns; i++) box(2.4, 1.9, gunAt(i, guns), 1.3, 0.8, 0.7, 2, 0.12);
  };
  const gunAt = (i, guns) => (i - (guns - 1) / 2) * (guns > 2 ? 0.95 : 1.25);
  const turret = (x, y, z, k = 1, guns = 2, o = {}) => {
    const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0), m = o.mat ?? 0, L = o.len || 5.2;
    if (rig && !mute) {
      const p = px([x, y, z]), a = nx([c, 0, s]), up = nx([0, 1, 0]);
      mounts.push({ p, yaw: Math.atan2(a[2], a[0]), k, guns, len: L, down: up[1] < 0 });
    }
    at([x, y, z], [c * k, 0, s * k], [0, k, 0], [-s * k, 0, c * k], () => {
      const draw = () => { gunhouse(guns, m); for (let i = 0; i < guns; i++) barrel(gunAt(i, guns), L); };
      if (rig && lod < 2) quiet(draw);
      else if (lod > 1) { quiet(draw); if (!mute) far(m, L, guns); }
      else draw();
    });
  };
  // a turret a few pixels wide: a block and one barrel
  const far = (m, L, guns) => {
    const faces = (x0, x1, y0, y1, w, mat) => { for (const s of [1, -1]) quad([x0, y0, s * w], [x1, y0, s * w], [x1, y1, s * w], [x0, y1, s * w], [0, 0, s], mat); quad([x0, y1, -w], [x1, y1, -w], [x1, y1, w], [x0, y1, w], [0, 1, 0], mat); quad([x1, y0, -w], [x1, y1, -w], [x1, y1, w], [x1, y0, w], [1, 0, 0], mat); };
    faces(-2.4, 2.4, 0, 2.9, 1.9, m); faces(2.4, 2.6 + L, 1.5, 2.3, guns * 0.35, 2);
  };
  // a named piece that moves on its own; without a rig it is part of the hull
  // o: pivot, travel (how far it kicks back) and turns (whether it follows a target)
  const piece = (name, o, fn) => {
    if (!rig || lod > 1) return fn();
    const old = sink, p = (pieces[name] ||= { ...o, data: [] });
    sink = p.data;
    fn(); sink = old;
  };
  const plume = (o, dir, r, len, mat) => { const p = px(o); let d = nx(dir); plumes.push({ p, d, r, len, mat }); };
  // the colour that burns inside this hull, and soft pools of it hanging in the open
  const glow = (r, g, b) => { light = [r, g, b]; };
  const halo = (x, y, z, r) => halos.push([x, y, z, r]);
  // a turned shape with flat sides, drawn along the x axis of the current frame: [distance, radius, material?, wear?]
  const facet = (prof, n, mat, o = {}) => {
    part();
    if (mute) return;
    if (lod > 1) prof = prof.filter((p, i) => i === 0 || i === prof.length - 1 || i % 2 === 0);
    const { tw = 0.5, ky = 1, kz = 1 } = o, P = ([x, r], i) => { const a = (i + tw) / n * Math.PI * 2; return [x, Math.cos(a) * r * ky, Math.sin(a) * r * kz]; };
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) {
      const A = P(prof[k], i), B = P(prof[k + 1], i), C = P(prof[k + 1], i + 1), D = P(prof[k], i + 1), m = prof[k + 1][2] ?? mat, w = prof[k + 1][3] ?? 0;
      const e = prof[k][1] > 0.01 ? sub(D, A) : sub(C, B), f = sub(mix3(B, C, 0.5), mix3(A, D, 0.5)), c = unit(cross(e, f));
      const out = [0, (A[1] + B[1] + C[1] + D[1]) / ky, (A[2] + B[2] + C[2] + D[2]) / kz], along = prof[k + 1][0] - prof[k][0];
      // a wall that runs back on itself is the inside of a nozzle
      const inward = along < -1e-6, d = dot3(c, out), N = Math.abs(d) < 1e-4 * Math.hypot(...out) ? [prof[k + 1][1] < prof[k][1] ? 1 : -1, 0, 0] : (d < 0) !== inward ? [-c[0], -c[1], -c[2]] : c;
      quad(A, B, C, D, N, m, w);
    }
  };
  // engine: an armoured eight-sided nacelle faired into the hull, a waist of machinery, and a bell of
  // overlapping petals round a deep throat. x runs the way the exhaust goes
  const engine = (x, y, z, r, o = {}) => {
    const g = o.mat ?? 5, L = o.len ?? r * 2.6, dir = o.dir || [-1, 0, 0], [X, Y, Z] = frameOf(dir);
    at([x, y, z], X, Y, Z, () => {
      facet([[-L * 0.75, 0], [-L * 0.75, r * 0.78], [-L * 0.55, r * 1.06, 0, 0.5], [-L * 0.02, r * 1.14, 0], [L * 0.06, r * 1.0, 3, 1], [L * 0.06, r * 0.74, 2]], 8, 0);
      facet([[L * 0.02, r * 0.76], [L * 0.24, r * 0.72, 2]], 8, 2);
      facet([[L * 0.13, r * 0.74], [L * 0.13, r * 0.9, 3], [L * 0.19, r * 0.9, 3, 0.6], [L * 0.19, r * 0.7, 3]], 8, 3);
      // the bell, its lip and the throat
      facet([[L * 0.2, r * 0.7], [L * 0.3, r * 0.86, 2], [L * 0.56, r * 0.98, 2], [L * 0.6, r * 0.97, 3, 1], [L * 0.6, r * 0.86, 3], [L * 0.34, r * 0.7, 2], [L * 0.16, r * 0.5, 3], [L * 0.16, 0, g]], 16, 2, { tw: 0 });
      if (lod > 1) return;
      for (let i = 0; i < 8; i++) {
        const a = (i + 0.5) / 8 * Math.PI * 2, C = Math.cos(a), S = Math.sin(a), up = [0, C, S], side = [0, -S, C], c8 = Math.cos(Math.PI / 8);
        // a petal over each flat of the bell, longer above and below
        at([0, 0, 0], [1, 0, 0], up, side, () => {
          const e = L * (i % 4 === 0 || i % 4 === 3 ? 0.76 : 0.68), h0 = r * 0.93, h1 = r * 1.07, w0 = r * 0.31, w1 = r * 0.36, t = r * 0.09;
          part();
          const q = [[L * 0.24, h0, w0], [L * 0.52, h1, w1], [e, h1 * 0.96, w1 * 0.45]], n0 = unit([-(h1 - h0), L * 0.28, 0]);
          quad([q[0][0], h0, -w0], [q[1][0], h1, -w1], [q[1][0], h1, w1], [q[0][0], h0, w0], n0, 0, 0.35); quad([q[1][0], h1, -w1], [e, q[2][1], -q[2][2]], [e, q[2][1], q[2][2]], [q[1][0], h1, w1], unit([0.12, 1, 0]), 0, 0.9);
          quad([q[1][0], h1 - t, -w1], [e, q[2][1] - t, -q[2][2]], [e, q[2][1] - t, q[2][2]], [q[1][0], h1 - t, w1], [0, -1, 0], 3); quad([e, q[2][1], -q[2][2]], [e, q[2][1] - t, -q[2][2]], [e, q[2][1] - t, q[2][2]], [e, q[2][1], q[2][2]], [1, 0, 0], 3, 1);
          for (const s of [1, -1]) { quad([q[0][0], h0, s * w0], [q[1][0], h1, s * w1], [q[1][0], h1 - t, s * w1], [q[0][0], h0 - t, s * w0], [0, 0, s], 3); quad([q[1][0], h1, s * w1], [e, q[2][1], s * q[2][2]], [e, q[2][1] - t, s * q[2][2]], [q[1][0], h1 - t, s * w1], [0.3, 0, s], 3); }
          // armour on alternate faces of the nacelle, coolant pipes on the rest
          if (i % 2) box(-L * 0.28, r * 1.1 * c8, 0, L * 0.4, r * 0.16, r * 0.52, i % 4 === 1 ? 1 : 0, r * 0.05);
          else { for (const q1 of [-0.13, 0.13]) rod([-L * 0.5, r * 1.04 * c8, q1 * r], [L * 0.16, r * 0.96, q1 * r], r * 0.05, 3, r * 0.05, 5); box(-L * 0.12, r * 1.1 * c8, 0, L * 0.09, r * 0.14, r * 0.46, 2, r * 0.03); }
          lamp(L * 0.03, r * 1.0, r * 0.2, r * 0.07, r * 0.07, r * 0.16);
        });
      }
      // vanes across the throat
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; beam([L * 0.3, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62], [L * 0.3, -Math.cos(a) * r * 0.62, -Math.sin(a) * r * 0.62], r * 0.06, r * 0.05, 3); }
    });
    plume(add([x, y, z], X, L * 0.36), dir, r * 0.72, o.plume ?? r * 5, g);
  };
  const mast = (x, y, z, h) => { rod([x, y, z], [x, y + h, z], 0.13, 3, 0.04, 5); for (const [q, w] of [[0.45, 1], [0.7, 0.6]]) beam([x, y + h * q, z - w], [x, y + h * q, z + w], 0.07, 0.07, 3); };
  const tower = (x, y, z, k = 1) => move(x, y, z, () => {
    deck(rect(-4.5, 4, -3.4, 3.4, 1), -0.5, 2, { side: { win: 0.5 } });
    deck(rect(-3, 3, -2.4, 2.4, 0.8), 2, 3.8, { mat: 1, g: 0.4 });
    plate(rect(-1.6, 1.9, -1.7, 1.7, 0.5), 3.8, 6, 0.2, 2);
    plate([[-2.6, -2.6], [1.6, -3.2], [3.2, -1.6], [3.2, 1.6], [1.6, 3.2], [-2.6, 2.6]], 5.4, 7.4, [0.5, 0.5], 0);
    // wrap-round bridge windows
    for (let z1 = -1.4; z1 < 1.5; z1 += 0.55) lamp(3.2, 6.35, z1, 0.12, 0.34, 0.36);
    both(() => { for (let x1 = -2; x1 < 1.4; x1 += 0.6) lamp(x1, 6.35, mix(2.68, 3.2, (x1 + 2.6) / 4.2), 0.36, 0.3, 0.14); });
    deck(rect(-1.8, 1.2, -1.4, 1.4, 0.4), 7.4, 8.5, { g: 0.4, s: 1.4 });
    mast(-0.8, 8.4, 0.3, 5.5); mast(0.5, 8.4, -0.8, 3.4); mast(-1.6, 7.3, -1.8, 3.8);
    turn([0.2, 8.5, 0.9], [0.5, 0.8, 0], [[0, 0.1], [0.5, 0.1], [0.55, 0.3], [0.9, 0.95, 3], [0.8, 0.8], [0.55, 0]], 3, 14);
  }, k);
  const truss = (a, b, w, h = w, mat = 2, r = 0.28) => {
    const d = sub(b, a), l = Math.hypot(...d), [X, Y, Z] = frameOf(d), n = Math.max(2, Math.round(l / Math.max(w, h) / 0.9));
    at(a, X, Y, Z, () => {
      const c = [[h / 2, w / 2], [h / 2, -w / 2], [-h / 2, -w / 2], [-h / 2, w / 2]];
      for (const [y, z] of c) box(l / 2, y, z, l, r * 2.1, r * 2.1, mat, 0.08);
      for (let i = 0; i <= n; i++) for (let j = 0; j < 4; j++) { const p = c[j], q = c[(j + 1) % 4], x0 = l * i / n; beam([x0, ...p], [x0, ...q], r * 1.5, r * 1.5, mat); if (i < n) beam([x0, ...(i % 2 ? p : q)], [l * (i + 1) / n, ...(i % 2 ? q : p)], r, r, 3); }
    });
  };
  // lit hangar mouth on the +z side, x0..x1 by y0..y1
  const hangar = (x0, x1, y0, y1, z, dpt = 3) => {
    const X = (x0 + x1) / 2, Y = (y0 + y1) / 2, l = x1 - x0, h = y1 - y0;
    box(X, y1 + 0.35, z, l + 1.6, 0.7, 1.4, 0); box(X, y0 - 0.3, z + 0.2, l + 1.6, 0.6, 1.9, 0);
    for (const x of [x0 - 0.45, x1 + 0.45]) box(x, Y, z, 0.9, h + 0.4, 1.4, 1);
    box(X, Y, z - dpt, l, h, 0.2, 17, 0.01); box(X, y1 - 0.2, z - dpt / 2 + 0.3, l, 0.1, dpt - 0.6, 4, 0.01);
    for (let i = 0; i < l / 1.6; i++) box(x0 + 0.8 + i * 1.6, y0 + h * 0.22, z - dpt * ran(0.3, 0.7), 0.9, h * 0.45, 1, 2, 0.1);
    for (let x = x0 + 0.4; x < x1; x += 0.7) box(x, y0 + 0.05, z + 0.95, 0.35, 0.2, 0.15, 6, 0.02);
  };
  const stripe = (x, z0, z1, slope = 0.55, w = 0.72) => stripes.push([x, z0, z1, slope, w]);
  const emblem = (x, y, z, k = 1) => { const w = [[0, 0.25], [1, 0.7], [1.3, 2.4], [0.7, 2], [0.5, 2.5], [0.1, 1.9], [-0.2, 2.1], [-0.5, 1.4], [-0.8, 1.3], [-0.7, 0.5], [-1.4, 0.2]]; plate(whole(w).map(([a, b]) => [x + a * k, z + b * k]), y, y + 0.1, 0.01, 7); };

  // ------------------------------------------------------------ alien growth
  const span = (u) => (u < 0.3 ? mix(0.3, 1, smooth(u / 0.3)) : Math.pow(1 - (u - 0.3) / 0.7, 0.85));
  // a sweeping armoured blade: points root to tip, shingled plates, bright rim, optional teeth
  const blade = (pts, w, o = {}) => {
    const { t = 0.34, mat = 14, rim = 15, plates = 6, up = [0, 1, 0], teeth = 0, tooth = 1, prof = span, ridge = 0.15, lift = 0.4, skew = 0.05, rimR = 0.07, back = null } = o;
    const N = 72, c = curve(pts, N), rows = [];
    const fr = (u) => { u = clamp01(u); const k = Math.min(N - 1, Math.floor(u * N)), p = mix3(c[k], c[k + 1], u * N - k), d = unit(sub(c[Math.min(N, k + 2)], c[Math.max(0, k - 1)])); const B = unit(cross(d, up)); return { p, B, U: unit(cross(B, d)) }; };
    const us = [];
    for (let k = 0; k < plates; k++) for (const f of plates > 1 ? [0, 0.25, 0.55, 0.85, 0.999] : [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88, 0.95]) us.push([(k + f) / plates, f]);
    us.push([1, 1]);
    const place = (u, f, s, side) => { // s: -1 inner edge .. 1 outer edge
      const F = fr(u - Math.abs(s - ridge) * skew * (1 - u) + skew * 0.4 * (1 - u) * (u > 0.02 ? 1 : 0)), W = Math.max(0.02, w * prof(u)), E = Math.abs(s) > 0.98;
      const k = s > ridge ? (1 - s) / (1 - ridge) : (s + 1) / (1 + ridge), H = W * t * Math.pow(Math.max(0, k), 0.75) * (1 + lift * f) * (side < 0 ? 0.65 : 1) + (E ? 0 : W * 0.045 * f);
      return add(add(F.p, F.B, W * s * (1 + (E ? 0.1 * f : 0))), F.U, H * side);
    };
    const strips = [[1, 0.8, 0.45, ridge], [ridge, -0.3, -0.7, -1]];
    for (const side of [1, -1]) for (const s of strips) grid(us.map(([u, f]) => s.map((q) => place(u, f, q, side))), side < 0 && back != null ? back : mat, { wear: plates > 1 ? us.map((q) => q[1]) : null, face: (p, i) => { const U = fr(us[i][0]).U; return [U[0] * side, U[1] * side, U[2] * side]; } });
    if (rim != null) for (const s of [1, -1]) tube(us.filter((_, i) => i % 2 === 0).map(([u, f]) => place(u, f, s, 1)), (u) => Math.max(0.05, w * rimR * (1 - u * 0.75)), rim, plates > 1 ? 60 : 16, plates > 1 ? 5 : 4);
    if (o.glow) tube(us.filter(([u], i) => i % 3 === 0 && u > (o.gFrom ?? 0.1) && u < (o.gTo ?? 0.7)).map(([u, f]) => { const F = fr(u); return add(place(u, 0, -0.8, -1), F.U, -w * 0.05); }), Math.max(0.16, w * 0.07), o.glow, 50, 6);
    for (let i = 0; i < teeth; i++) {
      const u = mix(o.from ?? 0.3, o.to ?? 0.95, i / teeth), F = fr(u), W = w * prof(u), side = o.side ?? -1, base = add(F.p, F.B, W * side * 0.93), L = tooth * (0.45 + 0.75 * (1 - u)) * (i % 3 ? 0.7 : 1.15), d = unit(sub(fr(u + 0.02).p, F.p));
      turn(base, add([F.B[0] * side, F.B[1] * side, F.B[2] * side], d, 0.45), [[0, L * 0.3], [L * 0.35, L * 0.2], [L * 1.2, 0]], i % 2 ? mat : rim ?? mat, 4);
    }
  };
  const thorn = (pts, w, o = {}) => blade(pts, w, { plates: 1, lift: 0, mat: 15, rim: null, t: 0.6, prof: (u) => mix(1, 0.03, Math.pow(u, 0.8)), ...o });
  // skin stretched between two edge curves, with ribs and a scalloped trailing edge
  const sail = (A, B, o = {}) => {
    const { mat = 11, rim = 12, ribs = 5, scallop = 0.12, camber = 1.5, thick = 0.5, back = 21, rib = 0.22 } = o, N = 60, V = 14, a = curve(A, N), b = curve(B, N);
    const at2 = (u, q) => { const i = Math.round(u * N), e = q * (1 - scallop * Math.abs(Math.sin(u * Math.PI * ribs))), p = mix3(a[i], b[i], e); return [p[0], p[1] + camber * Math.sin(Math.PI * Math.min(1, e * 0.8 + 0.1)) * Math.sin(Math.PI * clamp01(u * 0.9 + 0.05)), p[2]]; };
    for (const s of [1, -1]) grid(a.map((_, i) => Array.from({ length: V + 1 }, (_, j) => { const p = at2(i / N, j / V), q = Math.sin(Math.PI * j / V) * Math.sin(Math.PI * clamp01(i / N + 0.03)); return [p[0], p[1] + s * thick * q, p[2]]; })), s > 0 ? mat : back, { face: () => [0, s, 0] });
    tube(a.filter((_, i) => i % 6 === 0), (u) => mix(rib * 2.2, rib, u), rim, 50, 6);
    tube(Array.from({ length: N + 1 }, (_, i) => at2(i / N, 1)), rib, rim, 90, 5);
    for (let k = 1; k < ribs; k++) tube([0, 0.25, 0.5, 0.75, 1].map((q) => add(at2(Math.round(k / ribs * N) / N, q), [0, thick * Math.sin(Math.PI * q) + 0.1, 0])), (u) => mix(rib * 1.1, rib * 0.6, u), rim, 14, 5);
  };
  // smooth hull through [x, half width, half height, lift] with a keel ridge and shingled plates
  const body = (secs, o = {}) => {
    const { mat = 11, plates = 0, lift = 0.09, n = 28, z = 0 } = o, inner = mat === 21, ridge = inner ? 0 : o.ridge ?? 0.25, sk = inner ? 0.84 : 1, R = 64, c = curve(secs.map((s) => [s[0], s[1] * sk, s[2] * sk, (s[3] || 0) - (inner ? 0.35 : 0)]), R);
    const P = c.map(([x, w, h, y], i) => { const f = plates ? 1 + lift * ((i / R * plates) % 1) : 1; return Array.from({ length: n }, (_, j) => { const a = j / n * Math.PI * 2, C = Math.cos(a), S = Math.sin(a); return [x, y + S * Math.max(0.02, h) * f * (1 + ridge * Math.pow(Math.abs(S), 6)) * (S < 0 ? 0.8 : 1), z + Math.sign(C) * Math.pow(Math.abs(C), 0.85) * Math.max(0.02, w) * f]; }); });
    grid(P, mat, { closed: true, wear: plates ? c.map((_, i) => Math.max(0.0002, (i / R * plates) % 1)) : null, face: (p, i) => sub(p, [c[i][0], c[i][3], z]) });
    if (o.seams) for (const s of [1, -1]) tube(c.filter((_, i) => i % 4 === 0).map(([x, w, h, y]) => [x, y + h * 0.12, z + s * w * 1.0]), 0.2, o.seams, 60, 5);
  };
  // an armoured cowl over the back: open below, its rim swept to points. secs as in body
  const cowl = (secs, o = {}) => {
    const { mat = 11, rim = 12, sweep = 6, a0 = -0.15, a1 = 1.15, tip = 0.35, th = 0.3, z = 0 } = o, NU = 30, NV = 28, c = curve(secs.map((s) => [s[0], s[1], s[2], s[3] || 0]), NU);
    const at2 = (i, j, k) => { const q = j / NV, a = mix(a0, a1, q) * Math.PI, e = Math.abs(Math.cos(a)), u = i / NU, [x, w, h, y] = c[i], pk = 1 + tip * Math.pow(Math.max(0, Math.cos((q - 0.5) * Math.PI * 4)), 2) * (1 - u) * 0.5; return [x - sweep * Math.pow(e, 1.6) * (1 - u * 0.6) - (pk - 1) * sweep, y + Math.sin(a) * (h + k), z + Math.cos(a) * (w + k)]; };
    const rows = c.map((_, i) => Array.from({ length: NV + 1 }, (_, j) => at2(i, j, th))), low = c.map((_, i) => Array.from({ length: NV + 1 }, (_, j) => at2(i, j, 0)));
    grid(rows, mat, { wear: c.map((_, i) => Math.max(0.0002, i / NU * 0.86)), face: (p, i) => sub(p, [p[0], c[i][3], z]) }); grid(low, 21, { face: (p, i) => sub([p[0], c[i][3], z], p) });
    for (const e of [0, NU]) tube(rows[e].filter((_, j) => j % 2 === 0), o.rimR ?? 0.2, rim, 44, 5);
    for (const e of [0, NV]) tube(rows.filter((_, i) => i % 3 === 0).map((r) => r[e]), o.rimR ?? 0.2, rim, 30, 5);
  };
  const crystal = (x, y, z, l, w, h, tilt = 0) => { const c = Math.cos(tilt), s = Math.sin(tilt); at([x, y, z], [c, s, 0], [-s, c, 0], [0, 0, 1], () => { body([[-l, 0.05, 0.05], [-l * 0.6, w * 0.8, h * 0.8], [0, w, h], [l * 0.55, w * 0.62, h * 0.6], [l, 0.05, 0.05]], { mat: 13, ridge: 0 }); both(() => tube([[-l, 0, 0], [-l * 0.5, 0.1, w * 0.9], [0.1 * l, 0.1, w * 1.02], [l * 0.6, 0, w * 0.6], [l, 0, 0]], 0.22, 12, 30, 5)); }); };
  const shard = (x, y, z, l, w, a = 0) => at([x, y, z], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)], () => blade([[-l, 0, 0], [0, 0.3, 0], [l, 0, 0]], w, { mat: 11, rim: 12, plates: 1, lift: 0, t: 0.35, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u)), 0.9) + 0.01, ridge: 0 }));
  // alien drive: claws grown round a burning throat, closing to points behind it. x runs aft
  const claws = (r, n, o = {}) => {
    const { mat = 22, from = 0, len = 2.4, open = 1, wide = 0.94, tw = 0, inner = 21 } = o, U = lod ? 5 : 9, V = 4;
    for (let i = 0; i < n; i++) {
      const a0 = (i + tw) / n * Math.PI * 2, at2 = (u, v, k) => { const w = wide * Math.PI / n * Math.pow(Math.max(0, 1 - Math.pow(u, 2.4)), 0.75), a = a0 + v * w, R = r * open * (0.62 + 0.62 * Math.sin(Math.PI * Math.min(1, u * 0.72 + 0.1)) - 0.1 * u) * (1 - 0.07 * v * v) - k; return [r * (from + len * u), Math.cos(a) * R, Math.sin(a) * R]; };
      const sheet = (k) => Array.from({ length: U + 1 }, (_, p) => Array.from({ length: V + 1 }, (_, q) => at2(p / U, q / V * 2 - 1, k))), wear = Array.from({ length: U + 1 }, (_, p) => 0.15 + 0.85 * p / U);
      grid(sheet(0), mat, { face: (p) => [0, p[1], p[2]], wear }); grid(sheet(r * 0.09), inner, { face: (p) => [0, -p[1], -p[2]] });
    }
  };
  const drum = (x, y, z, r, o = {}) => {
    const g = o.mat ?? 10, shell = o.shell ?? 22, bone = shell === 14 ? 15 : 12, n = r > 2.6 ? 7 : 5;
    at([x, y, z], [-1, 0, 0], [0, 1, 0], [0, 0, -1], () => {
      // the root swells out of the hull; its scales overlap like a stem
      turn([0, 0, 0], [1, 0, 0], [[-r * 2.4, r * 0.3], [-r * 1.4, r * 0.78, shell], [-r * 0.3, r * 0.9, shell], [r * 0.5, r * 0.62, 21], [r * 0.7, r * 0.5, 21]], shell, 16);
      claws(r, n, { mat: shell, from: -1.5, len: 2.1, open: 0.98 });
      claws(r, n, { mat: shell, from: -0.5, len: 3, open: 1.02, tw: 0.5, inner: g === 17 ? 23 : 21 });
      // throat
      turn([0, 0, 0], [1, 0, 0], [[r * 0.3, r * 0.6], [r * 1.0, r * 0.72, 21], [r * 1.12, r * 0.7, bone, 1], [r * 1.12, r * 0.6, g], [r * 0.7, r * 0.42, g], [r * 0.6, 0, g]], 21, 20);
      if (lod < 1) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, C = Math.cos(a), S = Math.sin(a); tube([[-r * 1.2, C * r * 0.9, S * r * 0.9], [-r * 0.2, C * r * 1.04, S * r * 1.04], [r * 0.9, C * r * 0.92, S * r * 0.92]], (u) => r * 0.05 * (1 - u * 0.5), g, 10, 5); }
    });
    plume([x - r * 1.0, y, z], [-1, 0, 0], r * 0.5, r * 5, g);
  };
  // glowing slits along a line
  const slits = (a, b, n, h, mat = 10, w = 0.35) => { for (let i = 0; i < n; i++) { const p = mix3(a, b, n > 1 ? i / (n - 1) : 0.5); beam(add(p, [-h * 0.3, h * 0.5, 0]), add(p, [h * 0.3, -h * 0.5, 0]), w, 0.18, mat); } };
  const spire = (x, y, z, h, r = 0.5) => { turn([x, y, z], [0, 1, 0], [[0, r], [h * 0.25, r * 0.6], [h * 0.28, r * 0.9, 12], [h * 0.34, r * 0.5], [h * 0.6, r * 0.28], [h, 0.01, 12]], 11, 7); };
  const done = () => ({ data: new Float32Array(out), plumes, stripes, mounts, pieces, halos, glow: light });
  return { lod, rnd, ran, pick, at, move, both, under, tri, quad, plate, box, beam, turn, rod, ball, ring, grid, tube, lamp, greeb, flank, hull, deck, turret, gunhouse, barrel, piece, plume, facet, engine, mast, tower, truss, hangar, stripe, emblem, blade, thorn, sail, body, cowl, crystal, shard, claws, drum, slits, spire, glow, halo, seed: part, done };
}

return { MAT, STRIDE, add, sub, cross, dot3, unit, mix, mix3, clamp01, smooth, rect, whole, ccw, inset, curve, kit };
}
