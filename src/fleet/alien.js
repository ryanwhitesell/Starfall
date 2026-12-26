// Alien fleet: cracked violet chitin over a burning core, and silver blades round a lit spine.
function alienFleet({ add, sub, cross, dot3, unit, mix, mix3, clamp01, smooth, curve }) {
const SCYTHE = (u) => (u < 0.35 ? mix(0.42, 1, smooth(u / 0.35)) : Math.pow(1 - (u - 0.35) / 0.65, 0.8));
// serrated chitin with light running under its inner edge
const HORN = { mat: 22, rim: 12, plates: 7, t: 0.38, prof: SCYTHE, rimR: 0.05, skew: 0.1, teeth: 14, tooth: 1.3, glow: 17, gFrom: 0.12, gTo: 0.82 };
const SPUR = { mat: 22, rim: 12 };
const FIRE = [1, 0.27, 0.03], TIDE = [0.05, 0.62, 1];
// what is left of polygon P on the near side of a neighbour: f is positive there
const clip = (P, f, lerp) => { const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = f(a), v = f(b); if (u >= 0) Q.push(a); if (u * v < 0) Q.push(lerp(a, b, u / (u - v))); } return Q; };
// one raised plate: rings of points from the skirt up, then a peak
const scale = (k, rings, top, mid, out) => {
  const up = unit(sub(top, mid)), n = rings[0].length;
  const face = (P, w, wear) => { let q = unit(cross(sub(P[1], P[0]), sub(P[2], P[0]))); if (Math.hypot(...q) < 0.5) return; if (dot3(q, w) < 0) q = q.map((v) => -v); P.length > 3 ? k.quad(...P, q, 22, wear) : k.tri(...P, q, 22, wear); };
  k.seed();
  const use = k.lod > 1 ? rings.slice(-1) : k.lod ? [rings[0], rings.at(-1)] : rings;
  for (let e = 0; e < n; e++) {
    const g = (e + 1) % n, o = unit(sub(mix3(rings[0][e], rings[0][g], 0.5), mid));
    for (let y = 0; y < use.length - 1; y++) face([use[y][e], use[y][g], use[y + 1][g], use[y + 1][e]], y ? add(up, o, 0.6) : add(o, up, 0.3), [0.14, 0.95][y] ?? 0.3);
    face([use.at(-1)[e], use.at(-1)[g], top], up, 0.25);
  }
};
// A hull of cracked plates over a molten body. secs as in body; wound(u, a) from 0 (whole) to 1 (torn open),
// with a running from 0 on the side through half pi on the back.
const hide = (k, secs, o = {}) => {
  const { size = 5.4, th = 0.7, gap = 0.9, lift = 0.8, wound = () => 0, core = 23, spikes = 0, mirror = true } = o, R = 64, PI = Math.PI;
  const c = curve(secs.map((s) => [s[0], s[1], s[2], s[3] || 0]), R), x0 = c[0][0], x1 = c[R][0], W = Math.max(...secs.map((s) => (s[1] + s[2]) / 2)) * 0.86;
  const at = (x) => { let i = 0; while (i < R - 1 && c[i + 1][0] < x) i++; return mix3([c[i][1], c[i][2], c[i][3]], [c[i + 1][1], c[i + 1][2], c[i + 1][3]], clamp01((x - c[i][0]) / (c[i + 1][0] - c[i][0] || 1))); };
  const S = ([x, t], d) => { const [w, h, y] = at(x), a = t / W, C = Math.cos(a), s = Math.sin(a), e = d * Math.min(1, (w + h) / 5); return [x, y + s * Math.max(0.05, h + e) * (s < 0 ? 0.8 : 1) * (1 + 0.2 * Math.pow(Math.abs(s), 6)), Math.sign(C) * Math.pow(Math.abs(C), 0.85) * Math.max(0.05, w + e)]; };
  k.body(secs.map(([x, w, h, y]) => [x, w * 0.9, h * 0.9, y]), { mat: core, ridge: 0 });
  const dx = size * 1.35, rows = Math.max(3, Math.round((x1 - x0) / dx)), wide = (mirror ? PI : 2 * PI) * W, cols = Math.max(3, Math.round(wide / size)), sites = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) sites.push([mix(x0, x1, (i + 0.5 + k.ran(-0.24, 0.24)) / rows), -PI / 2 * W + wide * (j + 0.25 + (i % 2) * 0.5 + k.ran(-0.24, 0.24)) / cols, k.rnd(), k.rnd()]);
  const all = sites.flatMap((s) => (mirror ? [s, [s[0], PI * W - s[1]], [s[0], -PI * W - s[1]]] : [s, [s[0], s[1] + 2 * PI * W], [s[0], s[1] - 2 * PI * W]]));
  const plates = sites.map((s) => {
    let P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => [Math.max(x0, Math.min(x1, s[0] + x * dx * 2)), s[1] + y * size * 2]);
    for (const m of all) { const u = s[0] - m[0], v = s[1] - m[1]; if (m === s || Math.abs(u) > dx * 3 || Math.abs(v) > size * 4) continue; P = clip(P, (p) => (p[0] - (s[0] + m[0]) / 2) * u + (p[1] - (s[1] + m[1]) / 2) * v, (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)]); }
    return P;
  });
  const draw = () => sites.forEach((s, i) => {
    const P = plates[i], w = clamp01(wound((s[0] - x0) / (x1 - x0), s[1] / W)); if (P.length < 3 || (w > 0.6 && s[2] < w - 0.15)) return;
    const q = mix(gap, 0.62, w), rise = th * (1 + 0.5 * s[3] + w * 0.8), ring = (g, d) => P.map((p) => S([mix(s[0], p[0], g), mix(s[1], p[1], g)], d + lift * Math.max(-0.2, (s[0] - p[0]) / dx)));
    const top = S(s, rise * 1.35), mid = S(s, -1.5);
    scale(k, [ring(q * 0.98, -0.5), ring(q, rise * 0.55), ring(q * 0.82, rise)], top, mid);
  });
  mirror ? k.both(draw) : draw();
  // spines down the back
  for (let i = 0; i < spikes; i++) { const u = mix(0.1, 0.72, i / Math.max(1, spikes - 1)), x = mix(x0, x1, u), l = (o.spike ?? 6) * (0.6 + 0.4 * Math.sin(PI * u) + 0.25 * (i % 2)), p = S([x, PI / 2 * W], 0); k.blade([p, add(p, [-l * 0.2, l * 0.55, 0]), add(p, [-l * 0.75, l, 0])], l * 0.26, { ...SPUR, plates: 1, lift: 0, t: 0.5, up: [0, 0, 1], prof: (v) => Math.pow(1 - v, 0.8) + 0.02 }); }
};
// a star breaking out of its shell
const star = (k, O, r, n, wound = () => 0, o = {}) => {
  const M = (v, d = 1) => [O[0] + v[0] * r * d, O[1] + v[1] * r * d, O[2] + v[2] * r * d], sites = Array.from({ length: n }, (_, i) => { const y = 1 - (i + 0.5) / n * 2, q = Math.sqrt(1 - y * y), a = i * 2.39996; return unit([Math.cos(a) * q + k.ran(-0.12, 0.12), y + k.ran(-0.12, 0.12), Math.sin(a) * q + k.ran(-0.12, 0.12)]); });
  k.ball(...O, r * 0.94, o.core ?? 23, 1, 36);
  for (const s of sites) {
    const B = unit(cross(s, Math.abs(s[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), C = cross(B, s), w = clamp01(wound(s)); if (w > 0.6 && k.rnd() < w) continue;
    let P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => add(add(s, B, x), C, y));
    for (const m of sites) if (m !== s) P = clip(P, (p) => dot3(p, sub(s, m)), mix3);
    P = P.map(unit); const pop = 1 + 0.05 * k.rnd() + w * 0.16, lay = (q, d) => P.map((p) => M(unit(mix3(s, p, q)), d * pop)), g = mix(0.86, 0.6, w);
    scale(k, [lay(g * 0.97, 0.9), lay(g, 1.02), lay(g * 0.8, 1.08)], M(s, 1.11 * pop), M(s, 0.8));
  }
};
// a patch of open honeycomb: at(u, v) gives a point, out the way it faces
const comb = (k, U, V, at, out, o = {}) => {
  const lit = o.lit ?? 0.7, H = [[1, 0], [0.5, 0.5], [-0.5, 0.5], [-1, 0], [-0.5, -0.5], [0.5, -0.5]];
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
    const u = (i + 0.5) / U, v = (j + 0.25 + (i % 2) * 0.5) / V, c = at(u, v), C = H.map(([x, y]) => at(u + x / 1.5 / U, v + y / V)), on = k.rnd() < lit, w = Math.hypot(...sub(C[1], C[4])), n = out(u, v), d = w * 0.4, ring = (q, y) => C.map((p) => add(mix3(c, p, q), n, y)), T = ring(0.95, d * 0.5), I = ring(0.72, d * 0.35), F = ring(0.6, -d * 0.2);
    k.seed();
    for (let e = 0; e < 6; e++) { const g = (e + 1) % 6, a = unit(sub(mix3(C[e], C[g], 0.5), c)); if (k.lod < 2) { k.quad(C[e], C[g], T[g], T[e], unit(add(n, a)), 22, 0.12); k.quad(I[e], I[g], F[g], F[e], a.map((x) => -x), 22, 0.2); } k.quad(T[e], T[g], I[g], I[e], n, 22, 0.95); k.tri(F[e], F[g], add(c, n, -d * 0.2), n, on ? 17 : 2, 0); }
  }
};
// hooked jaws either side of a burning throat
const jaws = (k, x, y, z, reach, w, o = {}) => { k.ball(x, y, 0, z * 0.8, 23, 0.8, 20); k.both(() => { const e = o.gape ?? 1.9; k.blade([[x - 7, y + 0.4, z], [x + reach * 0.25, y + 0.2, z * e], [x + reach * 0.7, y - 0.4, z * e * 0.8], [x + reach, y - 0.8, z * 0.3]], w, { ...HORN, plates: 5, teeth: 9, tooth: w * 0.42, up: [0, 1, 0.25] }); k.blade([[x - 6, y + z * 0.7, z * 0.5], [x + reach * 0.25, y + z * 1.05, z * 0.75], [x + reach * 0.75, y + 0.5, z * 0.4]], w * 0.7, { ...SPUR, plates: 3, t: 0.5 }); }); };
// clawed eyes: burning slashes down the side of a head
const eyes = (k, n, a, b, r = 0.55) => k.both(() => { for (let i = 0; i < n; i++) { const p = mix3(a, b, i / Math.max(1, n - 1)); k.body([[p[0] - r * 2.2, 0.05, 0.05, p[1]], [p[0], r * 0.7, r * 0.8, p[1]], [p[0] + r * 1.6, 0.05, 0.05, p[1] - r * 0.3]], { mat: 17, z: p[2], ridge: 0, n: 10 }); } });
// a fan of bone spines sweeping out of the root and forward
const fan = (k, n, x, dx, z, len, o = {}) => { for (let i = 0; i < n; i++) { const q = i / Math.max(1, n - 1), X = x + dx * q, L = len * mix(o.k0 ?? 1, o.k1 ?? 0.7, q), Y = o.y ?? 0.5; k.thorn([[X, Y, z], [X + L * 0.05, Y + 1.6, z + L * 0.32], [X + L * 0.45, Y + 2.4, z + L * (o.out ?? 0.62)], [X + L, Y + 1, z + L * (o.end ?? 0.68)]], o.w ?? 0.8, { mat: o.mat ?? (i % 3 ? 15 : 14) }); } };
// crossed bone struts between the keel and a blade
const lattice = (k, n, x0, x1, z0, zf, r = 0.22) => { for (let i = 0; i < n; i++) { const a = mix(x0, x1, i / n), b = mix(x0, x1, (i + 1.3) / n), Z = zf(b), Z2 = zf(a); k.tube([[a, 0.2, z0], [mix(a, b, 0.4), 1.5, mix(z0, Z, 0.5)], [b, 2, Z]], r, 15, 12, 5); k.tube([[b, 0, z0], [mix(a, b, 0.6), 0.9, mix(z0, Z2, 0.5)], [a, 1.6, Z2]], r * 0.75, 15, 12, 5); } };
// the blackthorn keel: a dark engine spine under narrow silver blades
const keel = (k, x0, x1, w, o = {}) => {
  const L = x1 - x0, lamps = Array.from({ length: 9 }, (_, i) => mix(x0 + L * 0.14, x0 + L * 0.66, i / 8));
  k.body([[x0, 0.1, 0.1], [x0 + L * 0.16, w * 0.8, w * 0.7], [x0 + L * 0.4, w, w * 0.85], [x0 + L * 0.7, w * 0.6, w * 0.5], [x1 - L * 0.08, 0.2, 0.2]], { mat: 2, ridge: 0.1 });
  k.blade([[x0 - 1, 0.3, 0], [x0 + L * 0.3, w * 0.75, 0], [x0 + L * 0.65, w * 0.55, 0], [x1, 0, 0]], w * 0.62, { plates: o.plates ?? 9, ridge: 0, t: 0.55 });
  k.both(() => {
    k.blade([[x0 + 1, 0, 0.4], [x0 + L * 0.2, 0.4, w * 1.1], [x0 + L * 0.48, 0.3, w * 1.05], [x0 + L * 0.8, 0, w * 0.35]], w * 0.32, { plates: 5 });
    for (let i = 0; i < (o.ribs ?? 14); i++) { const x = mix(x0 + L * 0.12, x0 + L * 0.68, i / 13); k.tube([[x, w * 0.7, 0], [x + 0.6, w * 0.5, w * 0.8], [x - 0.4, -w * 0.3, w * 1.05], [x + 0.8, -w * 0.7, 0]], 0.17, 15, 10, 5); }
    k.slits([x0 + L * 0.18, 0.35 * w, w * 0.92], [x0 + L * 0.62, 0.3 * w, w * 0.78], o.lights ?? 16, 0.7, 17, 0.3);
    // the light inside: a vein down each side of the spine, beads where the ribs cross it, threads running outward
    k.tube([[x0 + L * 0.1, 0.1, w * 0.7], [x0 + L * 0.3, 0.2, w * 1.02], [x0 + L * 0.55, 0.2, w * 0.86], [x0 + L * 0.8, 0.1, w * 0.3]], (u) => w * 0.17 * Math.sin(Math.PI * clamp01(u * 0.9 + 0.08)), 26, 48, 7);
    lamps.forEach((x, i) => { if (i % 2 === 0) k.ball(x, 0.2, w * (1.04 - Math.max(0, i - 4) * 0.08), w * 0.15, 26, 1, 10); });
  });
  k.body([[x0 + L * 0.1, 0.1, 0.1], [x0 + L * 0.3, w * 0.72, w * 1.02], [x0 + L * 0.5, w * 0.7, w * 0.96], [x0 + L * 0.72, 0.1, 0.1]], { mat: 26, ridge: 0, n: 16 });
  for (const q of [0.24, 0.42, 0.6]) k.halo(x0 + L * q, 0.6, 0, w * 2.6);
  // a small silver bloom round the light at the stern
  k.drum(x0 + w * 0.7, 0.2, 0, w * 0.5, { mat: 17, shell: 14 });
};
return {
  // a wasp the size of a gunship: jaws, clawed wings and a burning, broken back
  glider(k) {
    k.glow(...FIRE);
    k.drum(-35, 0.6, 0, 3.6, { mat: 17 }); k.both(() => k.drum(-31, -1.6, 5.4, 2.3, { mat: 17 }));
    // abdomen, thorax and head, each with its own shell
    hide(k, [[-36, 2, 2], [-28, 4.8, 4.4], [-17, 5.4, 5, 0.3], [-7, 2.6, 2.6, 0.4]], { size: 4, wound: (u, a) => 1.15 - Math.abs(a - 1.57) * 1.5, spikes: 4, spike: 9 });
    hide(k, [[-10, 2.4, 2.4, 0.4], [-2, 6, 5.4, 0.9], [9, 6.2, 5.2, 0.7], [18, 2.8, 2.6, 0]], { size: 4.2, wound: (u, a) => (u > 0.35 ? 0.9 - Math.abs(a - 0.7) * 1.6 : 0), spikes: 3, spike: 7 });
    hide(k, [[14, 2, 2, 0], [20, 4.2, 3.5, -0.2], [28, 3.8, 2.9, -0.9], [35, 1.8, 1.4, -1.7]], { size: 3, th: 0.5 });
    eyes(k, 3, [21, 1.5, 3.9], [29, 0, 3.4], 0.8); jaws(k, 32, -1.8, 2.8, 21, 2.5, { gape: 2.3 });
    k.blade([[14, 4, 0], [24, 5.6, 0], [34, 4, 0], [45, 0.6, 0]], 1.6, { ...SPUR, plates: 5, teeth: 8, tooth: 1.1 });
    k.both(() => {
      // forewing: arm, wrist claw, then a long finger swept back, with skin between
      k.sail([[8, 2.4, 5], [17, 6.4, 14], [15, 8.4, 22], [-6, 8, 31], [-42, 3.4, 37]], [[-9, 1.8, 5], [-11, 4, 12], [-15, 5.6, 19], [-24, 5.6, 27], [-42, 3.4, 36.6]], { mat: 25, back: 25, ribs: 5, scallop: 0.3, camber: 1.6, rib: 0.3 });
      k.blade([[4, 1.6, 4], [16, 6, 12], [18, 8.6, 21], [-4, 8.4, 31], [-46, 3, 38]], 3.6, { ...HORN, plates: 11, teeth: 26, tooth: 1.5, side: 1, prof: (u) => (u < 0.3 ? mix(0.7, 1, u / 0.3) : Math.pow(1 - (u - 0.3) / 0.7, 0.7)) });
      k.blade([[13, 7.6, 18], [25, 9.4, 23], [36, 6.4, 20]], 2.3, { ...SPUR, plates: 4, t: 0.5 }); k.thorn([[6, 8.6, 26], [13, 10, 32], [22, 8, 33]], 1.8, SPUR); k.thorn([[-12, 7.6, 33], [-16, 9, 39], [-28, 9, 43]], 1.6, SPUR);
      // hind wing, and a killing scythe slung beneath
      k.sail([[-8, 0.4, 4.4], [-13, -1, 12], [-26, -3, 20], [-47, -6, 23]], [[-24, 0, 4.4], [-29, -1.6, 9], [-36, -4, 15], [-47, -6, 22.6]], { mat: 25, back: 25, ribs: 4, scallop: 0.26, camber: 1 });
      k.blade([[-6, 0.4, 4], [-12, -0.6, 12], [-26, -3, 20.6], [-51, -6.4, 24]], 2.1, { ...HORN, plates: 6, teeth: 12, tooth: 1, side: 1 });
      k.blade([[-2, -3.4, 4], [-9, -8, 11], [2, -11, 17], [21, -10, 16], [39, -6, 8]], 2.6, { ...HORN, plates: 7, teeth: 13, tooth: 1.3 });
      k.tube([[-14, 3, 4], [-8, 5.4, 6], [0, 5, 5.6], [6, 3, 6]], 0.5, 23, 24, 6); k.tube([[-26, -2.8, 3], [-16, -5, 5], [-6, -3.4, 4.6]], (u) => mix(0.6, 0.4, u), 22, 20, 6);
      for (const [y, z, l] of [[4, 2, 15], [1, 6, 17], [-3, 4, 12]]) k.thorn([[-25, y * 0.8, z * 0.8], [-34, y * 1.7, z * 1.7], [-34 - l, y * 2.4, z * 1.5]], 1.7, SPUR);
    });
  },
  // two scythe wings either side of a crystal prow
  talon(k) {
    k.glow(...FIRE); k.drum(-37, 0, 0, 3.6, { mat: 17 }); k.both(() => k.drum(-32, 2, 5, 2.1, { mat: 17 }));
    hide(k, [[-34, 2.4, 2.4], [-24, 5.4, 4.8, 0.4], [-8, 5.8, 5.2, 0.6], [4, 3.8, 3.4, 0.4]], { size: 4.4, wound: (u, a) => 1.2 - Math.abs(a - 1.57) * 1.3, spikes: 4, spike: 8 });
    hide(k, [[0, 3, 3, 0.4], [9, 5, 4.2, 0.2], [20, 4, 3.2, -0.2], [30, 1.8, 1.5, -0.8]], { size: 3.4, th: 0.55, wound: (u, a) => (u < 0.4 ? 0.7 - Math.abs(a - 0.6) : 0) });
    eyes(k, 3, [13, 1.4, 4.6], [22, 0.2, 3.8], 0.8); jaws(k, 26, -0.9, 2.4, 15, 2, { gape: 2 });
    k.both(() => {
      k.blade([[-22, 0, 4], [-27, 2, 14], [-16, 4, 26], [7, 4.8, 33], [30, 3.4, 32], [52, 0.6, 22]], 7, { ...HORN, plates: 11, teeth: 30, tooth: 2.2 });
      k.blade([[-18, 2.4, 5], [-20, 6, 14], [-9, 9, 23], [10, 9.4, 29], [24, 7, 29]], 3.4, { ...HORN, plates: 7, teeth: 12, tooth: 1.5, glow: 0 }); k.blade([[-18, -2, 5], [-20, -4, 13], [-9, -5, 21], [9, -4, 26], [30, -2, 25]], 2.6, { ...HORN, plates: 6, teeth: 14 });
      k.sail([[-6, 1.4, 4], [-7, 2.6, 11], [-8, 3.4, 18], [-6, 4, 25]], [[-20, 0, 4], [-21, 1.6, 10], [-22, 2.4, 16], [-20, 3.4, 22]], { mat: 25, back: 25, ribs: 4, scallop: 0.2, camber: 0.8 });
      // sinews of fire strung between hull and wing
      for (const [a, b] of [[-14, -10], [-6, 0], [2, 9]]) k.tube([[a, 1, 4], [mix(a, b, 0.5) + 3, 3.4, 13], [b, 3.6, 26]], (u) => 0.5 - 0.6 * u * (1 - u), 23, 26, 6);
      k.thorn([[-21, 3, 18], [-33, 5, 25], [-37, 6, 35]], 3, SPUR); k.thorn([[-22, 1, 11], [-33, 2, 15], [-46, 2, 20]], 2.2, SPUR); k.thorn([[-9, 5, 30], [-19, 8, 36], [-22, 10, 43]], 2.2, SPUR); k.thorn([[8, 5, 35], [1, 7, 40], [2, 8, 45]], 1.7, SPUR);
      k.thorn([[2, 4.4, 28], [-3, 3, 21], [7, 1.4, 14]], 1.6, SPUR); k.thorn([[16, 4.4, 29], [13, 3.4, 23], [21, 2, 18]], 1.3, SPUR);
    });
  },
  // hooked shears of engraved silver
  hookbill(k) {
    k.glow(1, 0.10, 0.02);
    keel(k, -49, 47, 3.4);
    k.halo(-8, 2, 0, 15); k.halo(8, 2, 0, 12);
    k.both(() => {
      k.tube([[-24, 2, 10], [-8, 4, 18], [12, 4, 21], [30, 2.4, 17]], (u) => 0.55 * Math.sin(Math.PI * clamp01(u)) + 0.08, 26, 50, 6);
      k.blade([[-31, 0.6, 5], [-26, 3, 16], [-9, 5.4, 27], [14, 5.4, 30], [35, 3, 24], [52, 0.4, 11]], 6, { plates: 11, teeth: 40, tooth: 1.7, from: 0.32, skew: 0.09, prof: SCYTHE });
      k.blade([[-22, 3.4, 9], [-18, 5.8, 19], [-4, 7.4, 26], [12, 7, 28]], 3, { plates: 5, skew: 0.1, prof: SCYTHE });
      k.blade([[-40, 0.4, 2.4], [-31, 2.4, 9], [-14, 3.2, 15], [8, 2.4, 16.5]], 1.9, { plates: 5 });
      fan(k, 9, -46, 26, 1.6, 26, { k0: 0.55, k1: 1, w: 0.95 }); lattice(k, 7, -26, 14, 1.8, (x) => 21 - Math.pow((x - 4) / 12, 2) * 0.8);
      k.thorn([[8, 1, 2.4], [16, 1.4, 6], [28, 0.6, 6.6]], 0.9); k.thorn([[2, 0.6, 2.6], [8, 1, 8], [20, 0.6, 10]], 0.8, { mat: 14 });
    });
  },
  // great jaws shut on a star that is cracking its shell
  maw(k) {
    k.glow(...FIRE); k.drum(-41, 0, 0, 3.6, { mat: 17 }); k.both(() => k.drum(-36, 1.4, 6, 2.3, { mat: 17 }));
    hide(k, [[-38, 2.4, 2.4], [-28, 7.4, 6, 0.4], [-16, 8, 6.4, 0.4], [-6, 3, 2.6]], { size: 5, wound: (u, a) => 1.1 - Math.abs(a - 1.57) * 1.2, spikes: 5, spike: 11 });
    star(k, [9, 0, 0], 8.2, 46, (s) => 1.25 - Math.hypot(s[0] - 0.5, s[1] - 0.7, s[2]) * 1.1);
    for (let i = 0; i < 14; i++) { const d = unit([k.ran(-0.3, 1), k.ran(0.3, 1), k.ran(-0.6, 0.6)]), p = add([9, 0, 0], d, k.ran(10, 14)), r = k.ran(0.4, 1); k.turn(p, unit([k.ran(-1, 1), k.ran(-1, 1), k.ran(-1, 1)]), [[0, 0], [r * 0.4, r], [r * 1.2, 0]], i % 3 ? 22 : 23, 5); }
    k.both(() => {
      k.blade([[-34, 0.4, 3], [-26, 3, 14], [-8, 5.6, 23], [14, 5, 22.5], [34, 2.4, 15], [51, 0, 5]], 7.4, { ...HORN, plates: 11, teeth: 30, tooth: 2.6, t: 0.4 });
      k.blade([[-30, 4, 6], [-22, 11, 13], [-4, 15, 17], [16, 12, 14], [32, 6, 7]], 3.8, { ...HORN, plates: 8, teeth: 14, tooth: 1.8, up: [0, 0.75, 0.66] }); k.blade([[-26, -3, 6], [-18, -9, 14], [-2, -12, 17], [18, -9, 15], [36, -3, 8]], 3.8, { ...HORN, plates: 8, teeth: 14, tooth: 1.8, up: [0, -0.75, 0.66] });
      k.thorn([[-27, 3, 12], [-38, 6, 20], [-44, 8, 31]], 3, SPUR); k.thorn([[-14, 5, 23], [-24, 7, 30], [-27, 8, 38]], 2.6, SPUR); k.thorn([[2, 6, 27], [-7, 8, 33], [-8, 9, 38]], 2, SPUR); k.thorn([[-32, 1, 6], [-42, 1, 10], [-52, 0, 12]], 2, SPUR);
      // talons sunk into the shell, and the fire it bleeds
      k.thorn([[9, 1, 20], [12, 3, 14], [10, 3, 8.4]], 2, SPUR); k.thorn([[-4, 1, 20], [-2, 4, 13], [4, 4, 7]], 1.8, SPUR); k.thorn([[22, 1, 18], [21, 1, 11], [15, 0, 6.6]], 1.6, SPUR);
      for (const [x, y] of [[-12, 3], [-10, -2], [-14, 0]]) k.tube([[x, y, 5], [x + 6, y * 1.8, 7], [x + 15, y * 1.5, 7]], (u) => mix(0.9, 0.5, u), 23, 22, 7);
    });
  },
  // a crown broken in two: twin hulls, ten horns and the burning heart they cage
  split_crown(k) {
    k.glow(...FIRE);
    k.drum(-40, 1, 0, 3.2, { mat: 17 }); k.both(() => { k.drum(-43, 0, 9, 3.7, { mat: 17 }); k.drum(-37, 4.6, 14, 2, { mat: 17 }); });
    // the chasm: raw fire from stern to bow, stitched across by ribs
    k.body([[-37, 2, 2], [-24, 4.4, 4], [-4, 5, 4.4], [14, 3.8, 3.4], [30, 0.2, 0.2, -1]], { mat: 23, ridge: 0 });
    for (let i = 0; i < 9; i++) { const x = -32 + i * 6.6; if (Math.abs(x + 5) < 7) continue; k.tube([[x - 1, 3, -8], [x, 7.4, -4], [x + 1.4, 8, 0], [x, 7.4, 4], [x - 1, 3, 8]], (u) => 0.45 + 0.55 * Math.abs(2 * u - 1), 22, 24, 7); k.tube([[x, -2, -8], [x + 1, -5, 0], [x, -2, 8]], 0.6, 22, 18, 6); }
    // the heart
    star(k, [-5, 9.4, 0], 7.4, 44, (s) => 1.2 - Math.hypot(s[0] - 0.3, s[1] - 0.8, s[2]) * 1.05); k.halo(-5, 10, 0, 17);
    k.both(() => {
      k.move(0, 0, 9, () => hide(k, [[-42, 2.6, 2.6], [-31, 5.2, 5.6, 0.4], [-12, 6.2, 6.6, 0.6], [10, 5.4, 5.6], [28, 3.6, 3.8, -1], [40, 1.6, 1.6, -2.4]], { mirror: false, size: 5, wound: (u, a) => { const d = Math.abs(Math.atan2(Math.sin(a - 2.9), Math.cos(a - 2.9))); return Math.max(1.2 - d * 0.75, u > 0.45 && u < 0.7 ? 0.75 - Math.abs(a - 0.5) : 0); } }));
      // the split prow
      k.blade([[26, -0.6, 9], [36, -2, 13], [46, -3.4, 10], [55, -4.6, 3]], 4.6, { ...HORN, plates: 8, teeth: 14, tooth: 1.9, t: 0.5 }); k.blade([[22, 3.4, 8], [33, 5, 10.6], [43, 3, 7.6], [50, 0, 2.6]], 2.8, { ...HORN, plates: 6, teeth: 8, glow: 0 }); k.blade([[24, -3, 8], [33, -8, 9], [43, -9.4, 6], [49, -7.6, 2]], 2.4, { ...HORN, plates: 5, teeth: 8 });
      // the crown
      const H = [[-31, 0.72, -9], [-19, 0.92, -4], [-6, 1.04, 2], [7, 0.94, 8], [19, 0.7, 13]];
      for (const [x, l, f] of H) {
        k.blade([[x, 2.4, 12], [x - 3, 8 * l, 12 + 11 * l], [x - 2, 18 * l, 12 + 17 * l], [x + f * 0.5, 27 * l, 12 + 11 * l], [x + f, 31 * l, 12 - 1 * l]], 4.6 * (0.6 + 0.4 * l), { ...HORN, up: [0, 0, 1], plates: 8, teeth: 12, tooth: 1.7, gTo: 0.7, prof: (u) => (u < 0.2 ? mix(0.75, 1, u / 0.2) : Math.pow(1 - (u - 0.2) / 0.8, 0.72)) + 0.01 });
        k.thorn([[x - 2, 9 * l, 12 + 12 * l], [x - 7, 12 * l, 12 + 19 * l], [x - 12, 18 * l, 12 + 22 * l]], 2.3, SPUR); k.thorn([[x - 1, 4, 14], [x - 4, 4, 14 + 9 * l], [x - 12, 3, 15 + 13 * l]], 1.9, SPUR);
      }
      // hooked legs reaching forward under the hull
      for (const [x, l] of [[-28, 0.85], [-9, 1.05], [10, 0.85]]) k.blade([[x, -3, 11], [x - 4, -9 * l, 12 + 9 * l], [x + 2, -17 * l, 12 + 9 * l], [x + 14 * l, -21 * l, 12 + 2 * l]], 3, { ...HORN, up: [0, 0, 1], plates: 5, teeth: 7, tooth: 1.4, glow: 0 });
      k.blade([[34, -3, 10], [18, -0.4, 16], [-4, 0.6, 18.6], [-26, 0.8, 17], [-46, 0, 14]], 2.8, { ...HORN, plates: 10, teeth: 26, tooth: 1.4, side: 1 });
      for (const [y, z, l] of [[5, 9, 15], [1, 15, 17], [-4, 9, 12]]) k.thorn([[-32, y, z], [-42, y * 1.7, z * 1.2], [-40 - l, y * 2.2, z * 1.1]], 2.4, SPUR);
    });
  },
  // terraced flagship: a lit city grown out of a cracked shell
  tide_sovereign(k) {
    k.glow(...FIRE); k.drum(-46, 1, 0, 4, { mat: 17 }); k.both(() => { k.drum(-41, -2, 10, 2.8, { mat: 17 }); k.drum(-38, 4, 7, 2, { mat: 17 }); });
    hide(k, [[-43, 3, 2.6], [-32, 10.4, 6.8, 0.6], [-10, 12.6, 8.4, 0.8], [14, 11.6, 7.4, 0.3], [32, 7.4, 5.2, -1.6], [46, 2.4, 2, -3.8]], { size: 6, th: 0.9, wound: (u, a) => (u > 0.56 ? 1.15 - Math.abs(a - 1.57) * 1.15 : 0.95 - Math.abs(a - 0.25) * 2.2) });
    eyes(k, 4, [27, 0.6, 9], [40, -2, 5], 1.1); jaws(k, 41, -3.6, 3.4, 15, 3, { gape: 2.2 });
    // pagoda decks
    for (const [x, y, l, w] of [[-16, 9.2, 21, 10], [-19, 12, 16, 8], [-21, 14.8, 12, 6.4], [-22, 17.4, 8, 4.6], [9, 8.6, 13, 7.4], [8, 11, 9, 5.4]]) { k.body([[x - l, 0.3, 0.2], [x - l * 0.6, w * 0.8, 0.8], [x, w, 1], [x + l * 0.6, w * 0.7, 0.7], [x + l, 0.2, 0.15]], { mat: 22, plates: 5, ridge: 0 }); k.both(() => { k.tube([[x - l, y, 0], [x - l * 0.6, y, w * 0.82], [x, y, w * 1.02], [x + l * 0.6, y, w * 0.72], [x + l, y, 0]], 0.3, 12, 40, 5); k.slits([x - l * 0.5, y - 1.5, w * 0.7], [x + l * 0.45, y - 1.5, w * 0.68], 12, 1, 17); for (let i = 0; i < 6; i++) { const q = i / 5, X = mix(x - l * 0.75, x + l * 0.6, q), Z = w * (0.55 + 0.47 * Math.sin(Math.PI * clamp01(q * 0.8 + 0.12))); k.turn([X, y, Z - 0.4], [-0.55, 0.4, 0.7], [[0, 0.55], [1.2, 0.4], [3.8, 0]], 22, 5); } }); }
    for (const [x, y, h, r] of [[-22, 18, 11, 1], [-25, 17.6, 7, 0.7], [-19, 17.6, 8, 0.8], [-28.5, 15, 5, 0.6], [8, 11.6, 8, 0.8], [5, 11.6, 5, 0.6], [12, 11, 5, 0.6]]) k.spire(x, y, 0, h, r);
    k.both(() => {
      for (const [x, y, h, z] of [[-22, 17.4, 7, 2], [-17, 15, 5, 4], [-26, 15, 5, 4], [-10, 12, 5, 4.6], [8, 11, 5, 2.6], [15, 9, 4, 3]]) k.spire(x, y, z, h, 0.55);
      k.blade([[46, -4.4, 2], [32, -1, 9], [8, 1, 14.6], [-16, 1.6, 16], [-40, 1.4, 11]], 3, { ...HORN, plates: 12, teeth: 34, tooth: 1.7, side: 1 }); k.blade([[24, -2, 9], [10, -4, 16], [-6, -7, 21], [-24, -11, 25]], 5, { ...HORN, plates: 7, teeth: 12, tooth: 2 }); k.blade([[36, -4, 5.6], [27, -7, 10], [16, -11, 13], [4, -15, 14]], 3.8, { ...HORN, plates: 6, teeth: 9, tooth: 1.6 });
      k.blade([[-14, 3, 13], [-24, 5, 20], [-38, 7, 25], [-49, 8, 27]], 4, { ...HORN, plates: 6, teeth: 10, tooth: 1.6 });
      k.slits([-24, -1.6, 10.6], [-6, -1.8, 11.4], 9, 3.4, 17, 1); k.slits([-3, -2, 11.6], [16, -2.2, 10.6], 14, 2.2, 17); k.slits([18, -3, 9.4], [40, -4, 4], 13, 1.8, 17); // horns rising round the city, and hives in the flanks
      for (const [x, l] of [[-34, 0.9], [-20, 1.1], [-4, 1], [14, 0.8]]) k.blade([[x, 3, 12], [x - 5, 7, 12 + 9 * l], [x - 7, 15 * l, 12 + 12 * l], [x - 2, 24 * l, 12 + 7 * l]], 3.4 * l, { ...HORN, up: [0, 0, 1], plates: 5, teeth: 7, tooth: 1.3, glow: 0 });
      comb(k, 11, 3, (u, v) => [mix(-31, 20, u), mix(-5.4, -0.6, v), 9.4 + 3.6 * Math.sin(Math.PI * clamp01(u * 0.8 + 0.12)) + v * 1.6], () => unit([0, -0.35, 1]), { lit: 0.75 });
      for (const [y, z, l] of [[7, 8, 14], [0, 14, 18], [-7, 9, 14]]) k.thorn([[-32, y, z], [-43, y * 1.6, z * 1.25], [-42 - l, y * 2, z * 1.1]], 2.8, SPUR);
    });
  },
  // a jellyfish parasol, its skin alight with veins, trailing healing tendrils
  mender_bloom(k) {
    k.glow(...TIDE); k.drum(-38, 2, 0, 3.2); hide(k, [[-34, 2, 1.8], [-20, 5.4, 4], [6, 6.4, 4.8], [26, 5, 3.6, -0.8], [44, 0.8, 0.8, -3.4]], { size: 4.6, wound: (u, a) => 0.9 - Math.abs(a + 0.4) * 1.1 }); jaws(k, 38, -3, 1.8, 10, 1.5); k.crystal(-10, 8.6, 0, 9, 3, 2, 0.05);
    const hub = [6, 11.5, 0], ribs = [[50, -4.4, 0], [40, -2, 13], [22, -2, 24], [0, -2, 31], [-20, 0, 30], [-32, 3, 19], [-36, 5, 0]];
    k.both(() => {
      for (let i = 0; i < 6; i++) { const a = ribs[i], b = ribs[i + 1], N = 18, M = 12, P = Array.from({ length: N + 1 }, (_, r) => Array.from({ length: M + 1 }, (_, j) => { const u = r / N, q = j / M, e = mix3(a, b, q), dip = 1 - 0.16 * Math.sin(Math.PI * q) * u, p = mix3(hub, e, u * dip); return [p[0], p[1] + Math.sin(Math.PI * u) * 3.2 - Math.sin(Math.PI * q) * u * 1.4 + 2.6 * u * (1 - u), p[2]]; })); k.grid(P, 25, { face: () => [0, 1, 0] }); k.grid(P.map((r) => r.map(([x, y, z]) => [x, y - 0.35, z])), 25, { face: () => [0, -1, 0] }); k.tube(P[N].filter((_, j) => j % 2 === 0), 0.3, 12, 20, 5); k.tube(P.filter((_, r) => r % 3 === 0).map((r) => add(r[0], [0, 0.15, 0])), (u) => mix(0.9, 0.36, u), 22, 24, 6); k.thorn([add(P[N][0], [0, 0.4, 0]), add(mix3(hub, a, 1.05), [0, -1.6, 0]), add(mix3(hub, a, 1.09), [0, -5, 0])], 1.4, SPUR); k.thorn([add(P[12][0], [0, 0.4, 0]), add(P[12][0], [-1.5, 3, 0]), add(P[12][0], [-5, 5, 0])], 1.2, SPUR); }
      for (let i = 0; i < 9; i++) { const x = 14 - i * 5, z = 3 + (i % 3) * 5, L = 26 + (i * 7) % 13, y = -8 - (i % 4) * 3; const pts = [[x, 0, z], [x - L * 0.25, y * 0.8, z + 3], [x - L * 0.6, y * 1.25, z + 6 + (i % 2) * 5], [x - L, y * 1.5, z + 6 + (i % 3) * 4], [x - L * 1.25, y * 1.35, z + 8]]; k.tube(pts, (u) => mix(0.55, 0.1, u), i % 2 ? 22 : 26, 34, 6); k.ball(...pts[4], 0.6, 10, 1, 10); if (i % 3 === 1) { const p = pts[2]; k.body([[p[0] - 4, 0.1, 0.1, p[1]], [p[0], 2.6, 0.9, p[1]], [p[0] + 4, 0.1, 0.1, p[1]]], { mat: 22, z: p[2] }); k.ball(p[0], p[1] + 0.9, p[2], 0.9, 23); k.slits([p[0] - 2, p[1] - 0.4, p[2] + 2], [p[0] + 2, p[1] - 0.4, p[2] + 2], 4, 0.4); } }
      k.slits([-22, -1.4, 5], [22, -1.6, 5], 20, 2.2); k.thorn([[30, -2, 3.6], [36, -5, 6], [45, -8, 5]], 1.6, SPUR); k.blade([[34, -2.6, 3], [20, -1.4, 8], [0, -1, 9.4], [-24, -0.4, 7]], 2, { ...HORN, plates: 7, teeth: 16, tooth: 1, side: 1, glow: 10 });
    });
    k.body([[-1, 0.1, 0.1, 13], [6, 3.4, 1, 13], [13, 0.1, 0.1, 13]], { mat: 22, plates: 4 }); star(k, [6, 14, 0], 3.2, 22, (s) => s[1] * 0.7); k.halo(6, 5, 0, 16); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832 + 0.5, C = Math.cos(a), S = Math.sin(a); k.thorn([[6 + C * 4, 13, S * 4], [6 + C * 6, 16.5, S * 6], [6 + C * 3, 20, S * 3]], 1.3, SPUR); }
  },
  // a thorned reliquary round a pearl that has cracked its case
  spire_anchor(k) {
    k.glow(...TIDE); k.drum(-47, 0, 0, 2.6);
    k.both(() => {
      k.blade([[-46, 0, 0.6], [-34, 1.4, 15], [-8, 2.4, 24], [18, 2, 23.6], [38, 1, 14], [53, 0, 0.4]], 5.4, { ...HORN, plates: 13, teeth: 30, tooth: 1.8, t: 0.6, prof: (u) => 0.55 + 0.45 * Math.sin(Math.PI * clamp01(u)), glow: 10, gFrom: 0.12, gTo: 0.88 }); k.blade([[-40, 3.4, 6], [-26, 5.6, 18], [-4, 6.4, 24], [18, 5.6, 23], [36, 3.4, 13]], 2.4, { ...HORN, glow: 0, side: 1, plates: 9, teeth: 16, tooth: 1.5, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u)), 0.6) + 0.02 });
      k.slits([-28, 0.4, 14.6], [-14, 0.8, 18.6], 7, 3.4, 23, 0.9); k.slits([22, 0.4, 17], [38, 0.2, 9.4], 8, 3.4, 23, 0.9);
      // cardinal towers above, below and outward
      for (const [x, z, h] of [[4, 24.6, 17], [-39, 9, 12], [43, 9, 12]]) { for (const s of [1, -1]) k.at([x, 1 * s, z], [1, 0, 0], [0, s, 0], [0, 0, 1], () => { k.spire(0, 1, 0, h, 1.7); for (const [dx, dz] of [[2.4, 0], [-2.4, 0], [0, 1.8]]) k.spire(dx, 0.6, dz, h * 0.5, 0.8); }); k.thorn([[x - 4, 1, z], [x, 1.4, z + 5], [x, 1, z + 14 * h / 17]], 2.2, { ...SPUR, plates: 1 }); k.thorn([[x + 4, 1, z], [x, 1.4, z + 5], [x, 1, z + 14 * h / 17]], 2.2, { ...SPUR, plates: 1 }); k.crystal(x, 3.4, z, 2.6, 1.3, 1.3); }
      for (let i = 0; i < 7; i++) k.spire(-26 + i * 9, 4.6, 21 + Math.sin(i) * 1.2, 4 + (i * 5) % 4, 0.5);
      k.thorn([[4, 1, 20], [4, 1, 15], [4, 0.6, 9.8]], 2, SPUR); k.tube([[4, 0.5, 13], [4, 0.6, 10.5], [4, 0.2, 8.2]], 0.32, 10, 10, 6); k.tube([[-31, 1, 9], [-16, -2.4, 7.6], [-5, 0, 3]], 0.3, 26, 24, 5); k.tube([[38, 1, 9], [24, -2.4, 7.6], [13, 0, 3]], 0.3, 26, 24, 5); for (const [x, z, a] of [[-30, 16, 1], [-16, 23, 0.6], [16, 25, -0.2], [30, 20, -0.7]]) k.thorn([[x, 1, z], [x - 3, 2, z + 6], [x - 8, 3, z + 11 + a]], 2, SPUR); k.sail([[-36, 0.6, 12], [-30, 0, 11], [-22, -0.4, 13], [-16, 0, 18]], [[-32, 0.6, 15], [-26, 0.4, 16], [-21, 0.4, 18], [-17, 0.4, 19.6]], { mat: 25, back: 25, ribs: 3 }); k.shard(-34, 5, 26, 4, 1.1, 0.4); k.shard(30, 5, 27, 4, 1.1, -0.4); k.shard(-14, -6, 33, 3.4, 0.9, 0.1); k.shard(48, 3, 14, 3, 0.8, -0.6);
    });
    for (const x of [-46, 53]) k.crystal(x === 53 ? 48 : -42, 2.4, 0, 4, 1.8, 1.4); star(k, [4, 0.6, 0], 7, 40, (s) => 1.5 - Math.hypot(s[0] - 0.2, s[1] - 0.9, s[2]) * 0.9, { core: 20 }); k.halo(4, 1, 0, 17); k.ring([4, 0.6, 0], [0.2, 1, 0.1], 8.4, 0.2, 12, 72, 6); k.ring([4, 0.6, 0], [0.9, 0.3, 0.3], 7.8, 0.12, 10, 72, 6); for (const s of [1, -1]) k.thorn([[4 + s * 17, 0.6, 0], [4 + s * 12, 0.8, 0], [4 + s * 7.4, 0.6, 0]], 1.8, SPUR);
  },
  // a needle inside a shattered halo, every broken end still burning
  broken_ring(k) {
    k.glow(...TIDE); k.drum(-42, 0, 0, 3.2); hide(k, [[-38, 2, 1.8], [-26, 6, 4.4, 0.2], [-12, 5.4, 4.2, 0.3], [6, 3.6, 2.9, 0.2], [28, 2, 1.7], [54, 0.1, 0.1]], { size: 4, wound: (u, a) => (u < 0.42 ? 1.1 - Math.abs(a - 1.57) * 1.3 : 0), spikes: 4, spike: 7 }); k.crystal(22, 1.7, 0, 16, 1.9, 1.5, -0.03);
    k.both(() => {
      const E = (a, r = 1) => [2 + Math.cos(a) * 33 * r, 1.4 + Math.sin(a) * 1.4, Math.sin(a) * 25 * r];
      const arc = (a, b, w, o = {}) => { k.blade(Array.from({ length: 7 }, (_, i) => E(mix(a, b, i / 6))), w, { ...HORN, plates: (o.plates || 3) + 2, teeth: Math.round((a - b) * 16), tooth: 1.5, side: 1, t: 0.5, prof: o.prof || (() => 1), glow: o.glow, gFrom: 0.05, gTo: 0.95 }); k.tube(Array.from({ length: 5 }, (_, i) => E(mix(a + 0.045, b - 0.045, i / 4))), (u) => w * 0.3 * (o.prof ? o.prof(u) : 1), 23, 30, 7); for (const e of [a, b]) for (let i = 0; i < 4; i++) { const p = E(e + (e === a ? 1 : -1) * k.ran(0.03, 0.08), k.ran(0.93, 1.07)), r = k.ran(0.3, 0.8); k.turn(add(p, [0, k.ran(-1, 1), 0]), unit([k.ran(-1, 1), k.ran(-1, 1), k.ran(-1, 1)]), [[0, 0], [r * 0.4, r], [r * 1.3, 0]], i % 2 ? 22 : 23, 5); } };
      arc(2.62, 1.62, 3.2, { plates: 5, glow: 10, prof: (u) => 0.35 + 0.65 * smooth(u / 0.4) }); arc(1.52, 1.2, 2.3, { glow: 10, plates: 2 }); arc(1.1, 0.82, 1.9, { glow: 10, plates: 2 }); arc(0.72, 0.46, 1.6, { glow: 10, plates: 2, prof: (u) => 1 - 0.6 * u });
      k.blade([[-16, 1, 4], [-20, 2, 10], [-20, 2.6, 17], [-26, 2.4, 22]], 3.4, { ...HORN, glow: 10, plates: 5, teeth: 9 }); k.blade([[-26, 0, 4], [-31, 1.4, 10], [-28, 2, 17]], 2.4, { ...HORN, glow: 0, plates: 4, teeth: 8 }); k.blade([[6, 0.8, 3], [-4, 2.2, 7], [-18, 3, 8.4], [-32, 3, 8]], 2, { ...HORN, glow: 0, plates: 6, teeth: 10, side: 1 });
      k.thorn([[26, 0.4, 1.6], [24, 0.8, 5], [21, 1, 9]], 1.4, SPUR); k.thorn([[24, 0.4, 1.6], [28, 0.8, 4], [34, 0.6, 4.4]], 0.9, SPUR); k.slits([-30, 0, 4.8], [-6, 0, 4.4], 12, 1.4); k.tube([[-6, 0.4, 4], [10, 0.4, 2.6], [40, 0.2, 0.8]], 0.2, 10); k.shard(-34, 4, 13, 4, 0.9, 0.2); k.shard(-36, -4, 9, 3, 0.8, 0.1); k.tube([[-20, 2.4, 16], [-6, 2, 20], [14, 2, 23]], 0.2, 26, 24, 4); for (const a of [2.3, 1.95, 1.62]) k.thorn([E(a, 1.04), E(a + 0.06, 1.2), E(a + 0.17, 1.32)], 2, SPUR); for (const a of [1.36, 0.96, 0.6]) k.thorn([E(a, 0.95), E(a - 0.05, 0.8), E(a - 0.16, 0.7)], 1.3, SPUR);
    });
  },
  // carnivorous petals, veined with light, on a dart body
  orchid(k) {
    k.glow(...TIDE); k.drum(-39, 0.6, 0, 3.4); k.both(() => k.drum(-34, -0.6, 5, 2)); hide(k, [[-35, 2, 2], [-22, 5.8, 4.8, 0.3], [-4, 6.4, 5.2, 0.5], [14, 5.2, 4.2, 0.2], [32, 3, 2.6, -0.8], [52, 0.15, 0.15, -3]], { size: 4.6, wound: (u, a) => (u < 0.55 ? 1.1 - Math.abs(a - 1.57) * 1.2 : 0), spikes: 4, spike: 7 }); k.crystal(26, 2.2, 0, 11.5, 2.7, 2.2, -0.16);
    k.both(() => {
      const petal = (root, tip, lead, trail, o) => { k.sail([root, ...lead, tip], [[root[0] - 5, root[1], root[2]], ...trail, tip], { mat: 25, back: 25, scallop: 0.16, ribs: 5, camber: 2.4, rib: 0.3, ...o }); k.blade([root, ...lead, tip, add(tip, [-6, 1, 1])], 2, { ...HORN, glow: 0, plates: 9, teeth: 20, tooth: 1.5, side: 1 }); };
      petal([18, 1.4, 4], [-36, 12, 39], [[18, 4, 14], [8, 8, 27], [-14, 11, 37]], [[2, 3, 11], [-12, 6, 17], [-28, 9, 28]], {}); petal([-2, -1, 4.4], [-46, -8, 26], [[-6, -2, 14], [-20, -5, 22], [-36, -7, 26]], [[-18, -1.6, 8], [-28, -3.4, 13], [-40, -6, 19]], { ribs: 3 }); petal([12, 3.6, 3], [-20, 15, 22], [[12, 7, 9], [4, 11, 16], [-8, 14, 21]], [[2, 6, 7], [-6, 9, 11], [-14, 12, 16]], { ribs: 3, mat: 13, rib: 0.24 });
      k.blade([[34, -0.6, 2.6], [22, 1.4, 6.6], [6, 2.4, 8.8], [-12, 2.2, 8]], 2.3, { ...HORN, glow: 10, plates: 6, teeth: 14, side: 1 }); k.thorn([[30, -2, 2.8], [36, -4, 5.6], [45, -5.4, 4.4]], 1.3, SPUR); for (const [y, z, l] of [[4, 5, 13], [-3, 5, 12]]) k.thorn([[-26, y, z], [-36, y * 1.8, z * 1.5], [-36 - l, y * 2.2, z * 1.4]], 1.8, SPUR); k.slits([-22, 0, 5], [10, 0, 5.6], 14, 1.8); k.shard(-37, 7, 13, 5, 1.1, 0.2); k.shard(-33, -5, 9, 3.4, 0.9, 0.1); k.shard(-41, 13, 32, 3, 0.8, 0.5);
    });
  },
  // three-pronged raptor cross
  trisk(k) {
    k.glow(1.5, 0.55, 0.06);
    keel(k, -50, 53, 3.2, { plates: 11 });
    k.halo(-14, 2, 0, 15); k.halo(8, 2, 0, 13);
    k.both(() => {
      k.tube([[-30, 1.6, 6], [-18, 4, 13], [-2, 5.4, 18], [12, 4.4, 21.6]], (u) => 0.5 * Math.sin(Math.PI * clamp01(u)) + 0.08, 26, 44, 6); k.tube([[-8, 1, 3], [4, 2.4, 7], [18, 3, 11], [30, 2, 14]], (u) => 0.42 * Math.sin(Math.PI * clamp01(u)) + 0.08, 26, 40, 6);
      k.blade([[-36, 0.8, 3], [-26, 4, 13], [-10, 6.4, 21], [16, 5, 26]], 4.6, { plates: 8, teeth: 20, tooth: 1.4, side: 1, skew: 0.12, prof: SCYTHE }); k.blade([[-9, 0.8, 3], [2, 2.6, 8], [16, 3.4, 13], [37, 2, 17]], 3.2, { plates: 7, teeth: 20, tooth: 1.3, side: 1, skew: 0.12, prof: SCYTHE }); k.blade([[-30, 4, 6], [-19, 7, 14], [-4, 8, 19]], 2.4, { plates: 4 });
      k.blade([[-46, 0.4, 1], [-38, 2.4, 11], [-22, 4.4, 22], [2, 4, 28.6]], 1.5, { mat: 15, plates: 3 }); fan(k, 8, -46, 22, 1.4, 20, { k0: 0.7, k1: 0.9 }); lattice(k, 5, -22, 8, 1.8, (x) => 10 + (8 - x) * 0.16); k.thorn([[20, 0.6, 1.6], [28, 1, 4], [40, 0.5, 4.4]], 0.7, { mat: 14 }); k.thorn([[12, 0.4, 2], [20, 1, 6], [31, 0.5, 7]], 0.7);
    });
  },
  // a torn living hive: honeycomb hull, broken shell, drones pouring from one flank
  wasp_queen(k) {
    const TAU = Math.PI * 2, U = k.lod > 1 ? 11 : 25, V = k.lod > 1 ? 10 : 24;
    const S = (u, a) => {
      const q = clamp01(u), p = Math.pow(Math.sin(Math.PI * Math.pow(q, 0.8)), 0.62), l = 1 + 0.17 * Math.sin(a * 2 + u * 7) + 0.11 * Math.sin(a * 3 - u * 13 + 1) + 0.07 * Math.sin(a * 5 + u * 21);
      return [mix(-40, 33, u) + 1.6 * Math.sin(a * 2 + 1), Math.sin(a) * 11.5 * p * l + 2.4 * Math.sin(u * 5), Math.cos(a) * 15.5 * p * l + 3 * Math.sin(u * 4 + 0.6)];
    };
    const mid3 = (u) => { const p = S(u, 0), q = S(u, Math.PI); return mix3(p, q, 0.5); };
    const Nm = (u, a) => { const c = unit(cross(sub(S(u + 0.01, a), S(u - 0.01, a)), sub(S(u, a + 0.05), S(u, a - 0.05)))), o = sub(S(u, a), mid3(u)); return dot3(c, o) < 0 ? c.map((v) => -v) : c; };
    const off = (u, a, d) => add(S(u, a), Nm(u, a), d), mouths = [];
    k.body([[-39, 2, 2], [-28, 8, 6], [-6, 10, 7], [14, 8, 6], [31, 1, 1]], { mat: 2, z: 1 });
    // honeycomb: every cell is a real cup, some sealed, some lit, some empty
    for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
      const du = 1 / U, da = TAU / V, u = (i + 0.5) * du, a = (j + (i % 2) / 2) * da, R = du / 1.5, n = Nm(u, a), c = S(u, a);
      const C = [[R, 0], [R / 2, 0.5], [-R / 2, 0.5], [-R, 0], [-R / 2, -0.5], [R / 2, -0.5]].map(([x, y]) => S(clamp01(u + x), a + y * da));
      const wide = Math.hypot(...sub(C[1], C[4])), torn = Math.cos(a - 0.35) > -0.15, r = k.rnd(), open = wide > 2 && r < (torn ? 0.68 : 0.2), lit = open && k.rnd() < 0.72, h = k.ran(0.3, 1.1) * Math.min(1, wide / 3.4), d = open ? k.ran(1.6, 2.8) : 0;
      const ringAt = (q, y) => C.map((p) => add(mix3(c, p, q), n, y)), T = ringAt(0.88, h), I = ringAt(0.68, h * 0.72), F = ringAt(0.56, -d), top = add(c, n, h + k.ran(0.1, 0.7));
      for (let e = 0; e < 6; e++) {
        const g = (e + 1) % 6, out = unit(sub(mix3(C[e], C[g], 0.5), c)), face = (P, w, m, wear) => { let q = unit(cross(sub(P[1], P[0]), sub(P[2], P[0]))); if (!Number.isFinite(q[0])) return; if (dot3(q, w) < 0) q = q.map((x) => -x); k.quad(...P, q, m, wear); };
        if (k.lod) { // cells seen from further off: a rim and a lit or sealed floor
          if (k.lod < 2) face([C[e], C[g], T[g], T[e]], add(n, out), 22, 0.12);
          if (open) { face([T[e], T[g], F[g], F[e]], n, 22, 0.3); k.tri(F[e], F[g], c, n, lit ? 17 : 2, 0); } else k.tri(T[e], T[g], top, unit(add(n, out, 0.35)), 22, 0.3);
          continue;
        }
        face([C[e], C[g], T[g], T[e]], add(n, out), 22, 0.12); face([T[e], T[g], I[g], I[e]], n, 22, 0.95);
        if (open) { const L = I.map((p, x) => mix3(p, F[x], 0.45)); face([I[e], I[g], L[g], L[e]], out.map((x) => -x), 22, 0.2); face([L[e], L[g], F[g], F[e]], out.map((x) => -x), lit ? 17 : 2, 0); k.tri(F[e], F[g], add(c, n, -d), n, lit ? 4 : 2, 0); } else k.tri(I[e], I[g], top, unit(add(n, out, 0.35)), 22, 0.3);
      }
      if (open && torn && wide > 3) mouths.push([c, n]);
    }
    // shell still clinging to the far side, its broken ends flaring back into hooks
    for (const [u, a, l, w, up] of [[0.9, 1.7, 0.62, 6.4, 5], [0.84, 2.35, 0.7, 7, 7], [0.8, 3.0, 0.66, 6.4, 6], [0.72, 3.65, 0.6, 5.4, 5], [0.58, 1.9, 0.5, 6, 9], [0.5, 2.6, 0.46, 6, 9], [0.45, 3.3, 0.4, 5, 7], [0.93, 1.15, 0.36, 4, 4], [0.66, 4.3, 0.46, 4, 5], [0.3, 2.2, 0.26, 4, 8]]) {
      const P = [0, 0.3, 0.62, 0.85, 1].map((q) => off(u - l * q, a + 0.12 * Math.sin(q * 5), 1.3 + up * Math.pow(q, 2.6))); k.blade(P, w, { mat: 22, rim: 12, plates: 5, t: 0.24, up: Nm(u - l * 0.4, a), ridge: 0.1, rimR: 0.04, prof: (q) => (0.4 + 0.6 * smooth(q / 0.3)) * Math.pow(1 - q, 0.55) + 0.01, teeth: 9, tooth: 1.7, from: 0.35 });
    }
    // snapped shell edge over the wound, and ribs bridging it
    for (let i = 0; i < 7; i++) { const u = 0.2 + i * 0.1; k.thorn([off(u, 1.25, 0.8), off(u + 0.02, 0.95, 3.4), off(u + 0.05, 0.6, 4.6 + (i * 3) % 4)], 1.7 + (i % 3) * 0.4, { mat: 22, rim: 12, up: [1, 0, 0] }); if (i % 2) k.tube([off(u, 0.95, 1), off(u + 0.03, 0.4, 3.6), off(u + 0.02, -0.2, 3.2), off(u - 0.01, -0.75, 0.6)], (q) => mix(0.75, 0.4, q), 22, 24, 7); }
    // uneven mandibles round a burning throat
    k.ball(31, -0.4, 0.4, 3.4, 23, 0.9, 24); k.ring([32, -0.4, 0.4], [1, 0, 0], 3.7, 0.9, 22, 32, 8);
    for (const [y, z, l, w, o] of [[5, 6, 25, 3.6, 8], [-1, 9, 19, 3, 9], [6, -5, 20, 3.2, 8], [-2, -8, 27, 3.8, 9], [-7, 1, 17, 2.8, 5], [8, 0, 13, 2.4, 4]]) { const m = Math.hypot(y, z), Y = y / m, Z = z / m; k.blade([[21, y * 0.8, z * 0.8], [30, Y * (o + 2.4), Z * (o + 2.4)], [30 + l * 0.55, Y * (o + 1.6), Z * (o + 1.6)], [30 + l, Y * 1.6, Z * 1.6]], w, { mat: 22, rim: 12, plates: 5, t: 0.42, up: [0, Y, Z], teeth: 12, tooth: 1.4, glow: 17, gFrom: 0.2, gTo: 0.7 }); }
    // hanging comb and stern spines
    for (let i = 0; i < 9; i++) { const u = 0.16 + i * 0.075, a = -1.57 + Math.sin(i * 2.3) * 0.5, L = 6 + (i * 5) % 9, p = S(u, a); k.thorn([p, add(p, [-L * 0.25, -L * 0.6, 0]), add(p, [-L * 0.1 + (i % 2) * 3, -L, Math.sin(i) * 1.5])], 1.5, { mat: 22, rim: null, up: [1, 0, 0] }); if (i % 3 === 0) k.ball(p[0], p[1] - 1.2, p[2], 1.5, 17, 1.3, 14); }
    for (const [y, z, l] of [[7, -7, 17], [2, -12, 14], [8, 5, 12], [-6, -6, 12]]) k.thorn([[-30, y * 0.7, z * 0.7], [-39, y * 1.2, z * 1.25], [-34 - l, y * 1.6, z * 1.2]], 2.4, { mat: 22, rim: 12 });
    k.drum(-41, 1, -3, 3.8, { mat: 17 }); k.drum(-37, -3, 5, 2.6, { mat: 17 }); k.drum(-36, 5.4, 3, 2, { mat: 17 });
    // the swarm
    const drone = (p, yaw, pit, s) => { const c = Math.cos(yaw), q = Math.sin(yaw), e = Math.sin(pit), X = unit([c, e, q]), Z = unit(cross(X, [0, 1, 0])), Y = cross(Z, X); k.at(p, X.map((v) => v * s), Y.map((v) => v * s), Z.map((v) => v * s), () => { k.blade([[-1.5, 0, 0], [0, 0.35, 0], [2.4, 0, 0]], 0.62, { mat: 22, rim: null, plates: 1, t: 0.8, lift: 0 }); k.both(() => k.blade([[-0.2, 0.1, 0.2], [-0.3, 0.6, 1.4], [1.9, 0.1, 2.1]], 0.5, { mat: 11, rim: null, plates: 1, t: 0.3, lift: 0 })); k.ball(-1.3, 0, 0, 0.36, 17, 1, 8); }); k.plume(add(p, X, -1.5 * s), X.map((v) => -v), 0.32 * s, 3.4 * s, 17); };
    for (let i = 0; i < 26 && mouths.length; i++) { const [c, n] = mouths[Math.floor(k.rnd() * mouths.length)], t = Math.pow(k.rnd(), 0.8), D = mix(1.5, 19, t), p = add(add(c, n, D), [t * t * 16, 0, 0]); if (p[0] > 50) continue; drone(p, Math.atan2(n[2], n[0] + 0.4 + t * 1.8), n[1] * (1 - t) * 0.8, k.ran(0.75, 1.25)); }
  },
  // a living bomb gripped in talons, its shell splitting over a molten core
  bloat_ray(k) {
    const O = [2, -0.6, 0], M = (p) => { const e = 1 - 0.16 * p[0]; return [O[0] + p[0] * 23, O[1] + p[1] * 14.5 * e, O[2] + p[2] * 18.5 * e]; }, G = 2.39996, n = 74, sites = [];
    for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * G; sites.push(unit([Math.cos(a) * r + k.ran(-0.1, 0.1), y + k.ran(-0.1, 0.1), Math.sin(a) * r + k.ran(-0.1, 0.1)])); }
    const core = Array.from({ length: 33 }, (_, i) => Array.from({ length: 48 }, (_, j) => { const t = i / 32 * Math.PI, a = j / 48 * Math.PI * 2, r = 0.93; return M([Math.cos(t) * r, Math.sin(t) * Math.cos(a) * r, Math.sin(t) * Math.sin(a) * r]); })); k.grid(core, 23, { closed: true, face: (p) => sub(p, O) });
    // where the shell has burst: a long split from the crown to the nose, and one flank
    const wound = (s) => Math.min(Math.hypot(s[2] - 0.12 * Math.sin(s[0] * 6), s[1] > 0 ? 0 : 1) * 1.6 + Math.max(0, -s[0] - 0.45), Math.hypot(s[0] - 0.15, s[1] + 0.05, s[2] - 0.98) * 0.9);
    for (const s of sites) {
      const B = unit(cross(s, Math.abs(s[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), C = cross(B, s); let P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => add(add(s, B, x), C, y));
      for (const m of sites) { if (m === s) continue; const d = sub(s, m), f = (p) => dot3(p, d), Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = f(a), v = f(b); if (u >= 0) Q.push(a); if (u * v < 0) Q.push(mix3(a, b, u / (u - v))); } P = Q; }
      P = P.map(unit); const w = wound(s), gap = w < 0.3 ? 0.62 : mix(0.8, 0.93, clamp01(w - 0.3)), pop = w < 0.3 ? k.ran(1.12, 1.24) : 1 + 0.05 * k.rnd(); if (w < 0.14 && k.rnd() < 0.7) continue;
      const lay = (q, r) => P.map((p) => M(unit(mix3(s, p, q)).map((v) => v * r * pop))), L = [lay(gap * 0.97, 0.92), lay(gap, 1.0), lay(gap * 0.82, 1.05), lay(gap * 0.42, 1.075)], top = M(s.map((v) => v * 1.09 * pop)), No = unit(sub(M(s.map((v) => v * 2)), M(s)));
      k.part?.(); for (let e = 0; e < P.length; e++) { const g = (e + 1) % P.length, out = unit(sub(mix3(L[1][e], L[1][g], 0.5), M(s))); for (let y = 0; y < 3; y++) { const Q = [L[y][e], L[y][g], L[y + 1][g], L[y + 1][e]]; let q = unit(cross(sub(Q[1], Q[0]), sub(Q[2], Q[0]))); if (!Number.isFinite(q[0])) continue; if (dot3(q, y ? No : out) < 0) q = q.map((v) => -v); k.quad(...Q, q, 22, [0.14, 0.95, 0.3][y]); } k.tri(L[3][e], L[3][g], top, No, 22, 0.25); }
      // spikes, longest toward the enemy
      if (w > 0.2 && k.rnd() < 0.75) { const l = (s[0] > 0.3 ? 8 : 5) * k.ran(0.7, 1.5), d = unit(add(No, [0.55, 0, 0])), Bv = Math.abs(d[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]; k.thorn([add(top, No, -0.6), add(top, No, l * 0.45), add(add(top, No, l * 0.55), d, l * 0.65)], 1.5 * k.ran(0.8, 1.2), { mat: 22, rim: null, up: Bv, t: 0.85 }); }
    }
    // burst fragments hanging over the split
    for (let i = 0; i < 16; i++) { const x = k.ran(-0.4, 0.75), z = k.ran(-0.22, 0.22), p = M(unit([x, 1, z]).map((v) => v * k.ran(1.2, 1.5))), r = k.ran(0.5, 1.3); k.turn(p, unit([k.ran(-1, 1), k.ran(-1, 1), k.ran(-1, 1)]), [[0, 0], [r * 0.4, r], [r * 1.1, 0]], i % 3 ? 22 : 23, 5); }
    // thorax and engines
    k.body([[-46, 2.4, 2], [-36, 7.6, 5], [-26, 9.4, 6], [-14, 6, 5]], { mat: 22, plates: 6, lift: 0.16 }); k.blade([[-14, 13, 0], [-26, 10.6, 0], [-38, 8.6, 0], [-52, 12, 0]], 4.6, { mat: 22, rim: 12, plates: 5, ridge: 0, t: 0.4, teeth: 8, tooth: 1.6 }); k.drum(-46, 0, 0, 4.2, { mat: 17 });
    k.both(() => {
      k.drum(-41, -1, 8, 2.8, { mat: 17 });
      const arm = (P, w, o = {}) => k.blade(P, w, { mat: 22, rim: 12, plates: 9, t: 0.42, skew: 0.12, glow: 17, gFrom: 0.15, gTo: 0.85, teeth: 18, tooth: 1.9, prof: SCYTHE, ...o });
      arm([[-34, 1, 6], [-24, 2, 19], [-4, 2, 27], [20, 0.6, 25], [40, -0.6, 14], [54, -1.4, 2.4]], 5.6); arm([[-32, 5, 4], [-22, 13, 11], [-3, 18, 15], [17, 15, 13], [33, 8, 7], [43, 3, 2]], 3.6, { up: [0, 0.75, 0.66], teeth: 10 }); arm([[-32, -4, 4], [-22, -12, 11], [-3, -18, 15], [18, -15, 13], [36, -8, 7], [48, -4, 2]], 3.8, { up: [0, -0.75, 0.66], teeth: 10 });
      for (const [x, z, l] of [[-24, 19, 15], [-9, 26, 13], [8, 27, 10]]) k.thorn([[x, 2, z], [x - l * 0.35, 4, z + l * 0.55], [x - l * 1.1, 6, z + l * 0.7]], 2.6, { mat: 22, rim: 12 });
      for (const y of [4, -4]) k.tube([[-30, y, 6], [-20, y * 2, 13], [-12, y * 1.5, 16]], (u) => mix(1.1, 0.5, u), 23, 24, 7);
    });
  },
  // a manta of veined skin stretched on serrated bone
  sabre_ray(k) {
    k.glow(...FIRE); k.drum(-42, 1, 0, 3.4, { mat: 17 }); k.both(() => k.drum(-37, 0, 6, 2.4, { mat: 17 }));
    hide(k, [[-38, 2.2, 2.2, 0.4], [-24, 6.4, 5, 0.8], [-4, 7.4, 5.8, 0.9], [16, 6, 4.6, 0.4], [32, 3.6, 2.9, -0.6], [42, 1.4, 1.2, -1.8]], { size: 5, wound: (u, a) => 1.15 - Math.abs(a - 1.57) * (u > 0.6 ? 2.4 : 1.2), spikes: 6, spike: 8 });
    eyes(k, 3, [26, 1, 5], [35, -0.4, 3.4], 0.9); jaws(k, 38, -1.8, 2.2, 15, 2.2, { gape: 2.2 });
    k.both(() => {
      k.sail([[34, -0.4, 3], [24, 2.4, 13], [8, 4.4, 24], [-14, 5, 34], [-44, 3.6, 42]], [[-26, 0.6, 4], [-24, 2, 12], [-22, 3, 20], [-28, 3.6, 30], [-44, 3.6, 41.6]], { mat: 25, back: 25, ribs: 7, scallop: 0.3, camber: 3.4, thick: 0.9, rib: 0.42 }); k.sail([[20, 4, 5], [8, 7, 13], [-8, 9, 21], [-28, 9.6, 27]], [[-10, 4.6, 4], [-12, 6, 10], [-17, 7.6, 16], [-28, 9.6, 26.6]], { mat: 25, back: 25, ribs: 5, scallop: 0.25, camber: 2 });
      k.blade([[40, -1.2, 2], [28, 1.8, 11], [12, 4.4, 22], [-10, 5.6, 33], [-38, 4.6, 41]], 2.9, { ...HORN, plates: 13, teeth: 34, tooth: 1.8, side: 1, prof: (u) => 0.5 + 0.5 * Math.sin(Math.PI * clamp01(u)) }); k.thorn([[-12, 5, 33], [-26, 7, 38], [-38, 11, 36]], 2.6, SPUR); k.blade([[22, 4, 5], [8, 7.4, 13], [-8, 9.6, 21.6], [-32, 10, 28]], 1.8, { ...HORN, glow: 0, plates: 8, teeth: 16, side: 1 }); for (const [x, y, z] of [[26, 3, 13], [13, 5, 23], [-2, 6, 30]]) k.thorn([[x - 2, y, z - 1], [x + 4, y + 1.6, z + 4], [x + 13, y + 0.4, z + 5]], 2, SPUR); k.thorn([[34, -2, 3], [40, -4, 6], [48, -5.4, 5]], 1.4, SPUR);
      for (const [y, z, l] of [[4, 6, 14], [-2, 8, 18]]) k.thorn([[-27, y, z], [-38, y * 1.7, z * 1.4], [-38 - l, y * 2, z * 1.3]], 2.2, SPUR);
    });
  },
  // a whip-tailed duellist in crescent armour
  stingtail(k) {
    k.glow(1, 0.10, 0.02);
    keel(k, -30, 53, 3.4, { plates: 10 }); k.blade([[-50, 0, 0], [-24, 3, 0], [4, 5, 0], [22, 3, 0]], 6.8, { plates: 11, t: 0.5, ridge: 0, skew: 0.16, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.97 + 0.02)), 1.1) });
    k.both(() => {
      k.tube([[-36, 1.4, 14], [-16, 3, 21], [4, 3.4, 22.6], [18, 2.6, 19]], (u) => 0.5 * Math.sin(Math.PI * clamp01(u)) + 0.08, 26, 50, 6);
      k.blade([[-46, 0.6, 13], [-30, 3, 23], [-6, 5, 28.6], [14, 4.4, 27], [27, 2.4, 20]], 4, { plates: 9, teeth: 22, tooth: 1.1, skew: 0.12, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.98 + 0.01)), 0.8) }); k.blade([[-36, 3, 19], [-18, 6, 24], [2, 7, 25], [16, 5, 22]], 2, { plates: 5, mat: 15 });
      for (let i = 0; i < 6; i++) k.tube([[-4 + i * 3.4, 1, 4], [-3 + i * 3.6, 3, 12], [-14 + i * 6, 4, 25]], (u) => mix(0.5, 0.2, u), 15, 18, 6); k.blade([[10, 0.6, 4], [17, 2, 12], [10, 3.6, 19], [-8, 4, 24]], 2, { plates: 4 }); k.blade([[4, 1, 4.6], [18, 1.8, 7.2], [34, 1, 7], [48, 0, 3.6]], 1.7, { plates: 6, teeth: 14, tooth: 0.8, side: 1 });
      // tendril whips
      for (let i = 0; i < 6; i++) { const q = i / 5; k.tube([[12 + i * 2, 0.6, 5], [24 + i * 2, 2 + q * 3, 11 + q * 4], [37 + q * 6, 3 - q * 6, 14 - q * 7], [47 + q * 5, 1 + q * 2, 4 + q * 9]], (u) => mix(0.3, 0.07, u), 15, 34, 5); } k.thorn([[24, 0.6, 7], [35, 2, 9], [44, 2, 14], [46, 1, 25]], 1.3, { mat: 14 }); fan(k, 6, -44, 18, 1.2, 14, { out: 0.4, end: 0.36 }); k.slits([-26, 1.4, 5.2], [18, 1, 4], 18, 0.8, 17, 0.3);
    });
  },
  // closed leaf armour round a hidden lance
  bellflower(k) {
    k.glow(1, 0.10, 0.02);
    keel(k, -52, 54, 3.2, { plates: 12 }); k.body([[-44, 1, 1], [-20, 8, 3.4], [6, 9, 3.6], [30, 3, 1.8], [44, 0.2, 0.2]], { mat: 26 });
    k.both(() => {
      for (let i = 0; i < 5; i++) { const x = -38 + i * 12, q = 1 - i * 0.12; k.blade([[x, 2.4 + i * 0.2, 1.6], [x + 9, 5.6 - i * 0.4, 5.6 * q], [x + 19, 4.8 - i * 0.4, 9.6 * q], [x + 33, 1.4, 10.4 * q]], 4.8 * q, { plates: 4, t: 0.32, skew: 0.16, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.93 + 0.06)), 0.7) + 0.01, rimR: 0.05 }); }
      for (let i = 0; i < 7; i++) { const x = -44 + i * 7.4, L = 21 - Math.abs(i - 2.4) * 1.4; k.blade([[x, 0.8, 3 + i * 0.7], [x + 3, 2.4, 9 + i * 0.6], [x + L * 0.5, 3, 15 + i * 0.4 - Math.max(0, i - 4) * 2], [x + L * 1.25, 1, 18.6 - Math.max(0, i - 3) * 2.4]], 1.9, { plates: 3, mat: i % 2 ? 15 : 14 }); }
      for (let i = 0; i < 5; i++) k.thorn([[-40 + i * 12, -1, 5], [-34 + i * 12, -2.6, 13], [-20 + i * 12, -2, 17 - i * 1.6]], 1); k.tube([[-10, 0.6, 8], [16, 1, 7], [40, 0.4, 2.4]], 0.24, 15); k.slits([-32, 1.4, 1.9], [28, 1.4, 1.9], 26, 0.8, 17, 0.3); k.thorn([[26, 0.6, 2.4], [36, 1, 4.6], [47, 0.4, 3.6]], 0.7, { mat: 14 });
    });
  },
  // three parallel lances
  sun_lance(k) {
    k.glow(1, 0.10, 0.02);
    keel(k, -50, 53, 3.6, { plates: 13 }); k.blade([[-24, 2.6, 0], [0, 4.6, 0], [24, 3, 0], [50, 0.6, 0]], 2.4, { plates: 9, ridge: 0, teeth: 24, tooth: 1.2, side: 1, skew: 0.12 }); k.blade([[-24, 2.6, 0], [0, 4.6, 0], [24, 3, 0], [50, 0.6, 0]], 2.4, { plates: 9, ridge: 0, teeth: 24, tooth: 1.2, skew: 0.12 });
    k.both(() => {
      k.blade([[-32, 1, 14], [-14, 2.6, 15.4], [14, 2.6, 15], [51, 0.4, 12]], 3.6, { plates: 11, teeth: 40, tooth: 1.5, skew: 0.12, prof: SCYTHE, t: 0.5 }); k.blade([[-28, 3, 14.4], [-8, 5, 15.6], [14, 3.8, 15]], 1.9, { plates: 5 });
      k.blade([[-47, 0.4, 1], [-40, 3, 9], [-26, 4.6, 18], [-8, 3, 24]], 2, { plates: 5 }); k.blade([[-44, 0.2, 1.4], [-34, 1.8, 8], [-26, 2.4, 12], [-16, 2, 14]], 2, { plates: 4 }); fan(k, 6, -46, 14, 1, 24, { k0: 0.8, k1: 0.9 });
      for (const x of [-24, -10, 4]) { k.blade([[x - 6, 1, 2.6], [x, 2.6, 7], [x + 6, 2, 13]], 1.2, { plates: 2 }); k.blade([[x + 7, 1, 2.6], [x, 1.8, 7.6], [x - 5, 2, 13]], 1.2, { plates: 2, mat: 15 }); } lattice(k, 5, -22, 12, 2.6, () => 12.4); for (const z of [6, 9.4]) { k.tube([[-20, 0.4, z], [-5, 0.6, z], [10, 0.4, z]], (u) => 0.65 * Math.sin(Math.PI * clamp01(u * 0.9 + 0.05)), 26, 30, 7); k.slits([-18, 1, z], [8, 1, z], 15, 0.4, 17, 0.32); }
    });
  },
  // twin barbed lances on a slim dart
  needlefish(k) {
    k.glow(0.04, 0.95, 0.62);
    keel(k, -50, 30, 2.8, { plates: 9 });
    k.both(() => {
      k.blade([[14, 0.4, 7.4], [22, 1.4, 7.6], [34, 1, 7], [54, 0, 5]], 1.8, { plates: 8, teeth: 20, tooth: 1.3, side: 1, skew: 0.12 }); k.blade([[14, 0.4, 7.4], [22, 1.4, 7.6], [34, 1, 7], [54, 0, 5]], 1.5, { plates: 1, teeth: 16, tooth: 1.1 }); k.tube([[-14, 0.8, 3], [0, 2, 6], [16, 1.4, 7.4]], 0.6, 15, 24, 6); k.tube([[2, 0.4, 2], [10, 1, 4], [20, 1, 7.4]], 0.3, 15, 20, 5); k.tube([[-6, 0.4, 3], [6, 1, 4.6], [17, 1, 7.4]], 0.24, 15, 20, 5);
      k.blade([[-34, 0.8, 3], [-28, 2.8, 9], [-16, 4, 14], [10, 2, 16]], 2.4, { plates: 6, skew: 0.12 }); k.blade([[-26, 1, 3.4], [-16, 3, 7], [-6, 3.4, 9], [8, 2, 9]], 2, { plates: 5 }); k.blade([[-42, 0.4, 2], [-36, 2, 10], [-26, 3, 16], [-10, 2, 19.6]], 1.4, { plates: 3, mat: 15 }); fan(k, 6, -44, 18, 1.4, 19, { k0: 0.7, k1: 0.85 }); lattice(k, 4, -22, 2, 1.8, () => 7.6, 0.17); k.thorn([[-12, 1, 3], [-2, 2.6, 8], [14, 1, 12]], 0.7, { mat: 14 });
    });
  },
  // a crest of black and bronze spears
  shroud(k) {
    k.glow(0.04, 0.95, 0.62);
    keel(k, -52, 54, 3.4, { plates: 12 }); k.body([[-44, 1, 1], [-22, 5, 2], [-2, 5.6, 2], [16, 3, 1.6], [26, 0.3, 0.3]], { mat: 26 });
    k.both(() => {
      const spear = [[4.6, 46, 2.6], [9, 26, 2.8], [13.4, 51, 2.4], [18, 24, 2.6], [22, 38, 2.2], [25.6, 14, 2]];
      spear.forEach(([z, x, y], i) => { k.blade([[-44 + i * 3, 0.6, 1.4 + i * 0.7], [-32 + i * 3, 3.4, z * 0.62], [-12 + i, y + 2, z], [x * 0.5, y + 0.6, z * 1.03], [x, 0.6, z * 0.98]], 2 - i * 0.1, { plates: 9, mat: i % 2 ? 15 : 14, teeth: 14, tooth: 0.9, skew: 0.12, side: i % 2 ? 1 : -1 }); if (i < 4) { k.blade([[-22 + i * 3, -0.6, z - 2.2], [x * 0.25, -0.2, z - 2.2], [x * 0.72, -0.4, z - 2.2]], 1.1, { mat: 2, plates: 5 }); k.slits([-16 + i * 3, 0.3, z - 2.2], [x * 0.5, 0.3, z - 2.2], 13, 0.3, 17, 0.32); } });
      for (let i = 0; i < 9; i++) k.thorn([[-48 + i * 3.4, 0.6, 1 + i * 1.4], [-43 + i * 3.8, 3.4, 9 + i * 1.7], [-28 + i * 4.4, 4, 19 + i * 1], [-8 + i * 3.4, 2, 24 + i * 0.5]], 1.1, { mat: i % 2 ? 14 : 15 }); for (let i = 0; i < 5; i++) k.blade([[-40 + i * 5, 3, 2 + i * 2], [-28 + i * 5, 6.4, 6 + i * 2.6], [-10 + i * 4, 6, 9 + i * 2.8]], 1.9, { plates: 4, mat: i % 2 ? 15 : 14 });
          });
  },
  // an open cage of bronze arches
  phase_leaper(k) {
    k.glow(0.04, 0.95, 0.62);
    keel(k, -52, 54, 3, { plates: 12 });
    for (const x of [-20, 0, 20]) k.halo(x, 2, 0, 15 - Math.abs(x) * 0.2);
    k.both(() => {
      k.tube([[-30, 1.4, 6], [-12, 3, 13], [12, 3, 13.6], [34, 1.4, 6]], (u) => 0.5 * Math.sin(Math.PI * clamp01(u)) + 0.08, 26, 50, 6);
      const E = (h, y) => [[-46, 0.4, 1.4], [-36, y * 0.5, h * 0.62], [-14, y, h], [16, y * 0.9, h * 0.94], [38, y * 0.4, h * 0.56], [51, 0, h * 0.2]];
      k.blade(E(26, 6), 1.9, { plates: 9, mat: 15, teeth: 26, tooth: 0.8, side: -1, skew: 0.1, prof: SCYTHE }); k.blade(E(22, 8.6), 2, { plates: 9, mat: 14, rim: 15, skew: 0.12, prof: SCYTHE, teeth: 26, tooth: 0.8 }); k.blade(E(17, 4), 1.2, { plates: 7, mat: 15, prof: SCYTHE }); k.blade([[-10, 0.6, 2.6], [2, 2, 8], [20, 2.4, 10.4], [40, 1, 7]], 1, { plates: 5, mat: 15 });
      for (let i = 0; i < 8; i++) { const a = -28 + i * 8.6, z = (x) => 21 * Math.sqrt(Math.max(0.05, 1 - Math.pow((x + 2) / 50, 2))); k.tube([[a, 0.4, 2], [a + 4, 2, z(a) * 0.5], [a + 9, 4.4, z(a + 9)]], 0.32, 15, 16, 5); k.tube([[a + 9, 0.4, 2], [a + 5, 2, z(a) * 0.5], [a, 4.4, z(a)]], 0.26, 15, 16, 5); }
      fan(k, 9, -48, 24, 1.2, 26, { k0: 0.6, k1: 0.9, mat: 15 }); k.thorn([[34, 0.6, 2], [42, 1, 4], [51, 0.5, 3]], 0.6, { mat: 14 }); k.blade([[-36, 2, 3], [-24, 5, 9], [-8, 6, 11]], 2, { plates: 4 });
    });
  },
  // a snare: scythe arms round a suspended point
  gravity_snare(k) {
    k.glow(0.04, 0.95, 0.62);
    keel(k, -50, 12, 3, { plates: 8 }); k.blade([[10, 0, 0], [22, 1.6, 0], [32, 1.8, 0], [54, 0, 0]], 2.6, { plates: 6, ridge: 0, t: 0.6 }); k.ring([18, 0.6, 0], [1, 0, 0], 2.4, 0.3, 14, 36, 6); star(k, [14, 0.6, 0], 2.8, 20, (s) => 0.4 + s[1] * 0.5); k.halo(14, 1, 0, 14); k.plume([11, 0.6, 0], [-1, 0, 0], 0.9, 10, 16);
    k.both(() => {
      k.blade([[-32, 0.8, 5], [-24, 4, 15], [-5, 6, 23.6], [20, 5, 23], [42, 2, 15], [54, 0.4, 9]], 4.4, { plates: 11, teeth: 40, tooth: 1.4, skew: 0.12, prof: SCYTHE }); k.blade([[-26, 4, 11], [-14, 7, 18], [4, 7.6, 22]], 2.4, { plates: 4 }); k.blade([[-38, 0.4, 2], [-28, 2.4, 8], [-16, 3, 12], [-4, 2.4, 13]], 2, { plates: 4 }); k.blade([[-46, 0.4, 1], [-39, 2.4, 10], [-27, 4, 19], [-10, 3, 25.6]], 1.4, { plates: 3, mat: 15 }); fan(k, 8, -46, 22, 1.2, 22, { k0: 0.7, k1: 0.95 });
      // the diamond of tension lines
      for (const q of [0, 0.7]) { k.tube([[-8, 1, 2 + q], [2, 1.6, 7 + q], [14, 4, 21]], 0.28, 15, 24, 5); k.tube([[14, 4, 21], [22, 1.6, 8 + q], [34, 1, 1.6 + q]], 0.28, 15, 24, 5); } k.tube([[-20, 1, 2], [-6, 1.6, 9], [6, 4, 21]], 0.22, 15); k.tube([[8, 4, 21], [18, 1, 9], [24, 0.8, 2]], 0.18, 15); k.tube([[24, 0.6, 1], [32, 1, 4], [44, 0.6, 3.6]], 0.3, 15); k.tube([[14, 0.6, 1.6], [14.4, 2, 10], [14, 4, 20]], 0.22, 26, 20, 5); lattice(k, 4, -26, -6, 1.8, (x) => 15 + (x + 26) * 0.2, 0.2); k.thorn([[24, 0.8, 1.8], [29, 1.4, 4.6], [37, 0.8, 5.2]], 0.7, { mat: 14 });
    });
  },
  // a lamprey the length of a city: a ring of hooked jaws closing on the star it is swallowing
  dread_maw(k) {
    k.glow(...FIRE);
    k.drum(-47, 2, 0, 3.8, { mat: 17 }); k.both(() => { k.drum(-43, -2, 8.4, 3, { mat: 17 }); k.drum(-39, 6, 6.6, 2.2, { mat: 17 }); });
    hide(k, [[-46, 3, 2.8, 0.6], [-34, 8.6, 7.4, 1], [-16, 11.4, 10, 0.8], [2, 13.6, 12, 0], [14, 15, 13, -0.8], [22, 12, 10.6, -1.2]], { size: 6, th: 1, wound: (u, a) => (u > 0.8 ? 0.4 : 1.05 - Math.abs(a - 0.35) * 1.7), spikes: 7, spike: 15 });
    // the star, and the throat behind it
    star(k, [29, -1.4, 0], 7.4, 34, (s) => 0.5 + s[0] * 0.5); k.ring([22, -1.4, 0], [1, 0, 0], 11.6, 1.7, 22, 40, 8); k.ring([24, -1.4, 0], [1, 0, 0], 10.2, 0.6, 17, 40, 6);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + Math.PI / 2, C = Math.cos(a), S = Math.sin(a), q = (x, r) => [x, -1.4 + S * r, C * r], long = i % 3 === 0 ? 1.15 : 0.9;
      k.blade([q(13, 13.4), q(25, 18.6 * long), q(39, 16.4 * long), q(48 + 5 * (long - 0.9), 7)], 3.8 * long, { ...HORN, plates: 7, teeth: 11, tooth: 1.7, up: [0, S, C], side: i % 2 ? 1 : -1 });
      k.thorn([q(23, 11), q(29, 12.6), q(35, 9.4)], 1.5, { ...SPUR, up: [0, S, C] });
    }
    k.both(() => {
      // ribs standing off the torn flank, hooked fins and a trailing barb each side
      for (let i = 0; i < 6; i++) { const x = -31 + i * 7.6, w = 9.4 + 4.4 * Math.sin(i / 5 * 2.4); k.blade([[x, 9, w * 0.35], [x + 2, 8.6, w * 0.95], [x + 3.6, 1, w * 1.42], [x + 1.4, -8, w * 1.02], [x - 2, -11, w * 0.4]], 1.9, { ...SPUR, plates: 5, t: 0.5, up: [1, 0, 0] }); }
      comb(k, 12, 3, (u, v) => [mix(-30, 9, u), mix(-4.4, 2.6, v), 9 + 5 * Math.sin(Math.PI * clamp01(u * 0.7 + 0.16)) - v * 0.5], () => unit([0, -0.1, 1]), { lit: 0.8 });
      k.blade([[4, 3, 13], [-8, 6, 24], [-26, 7, 32], [-50, 4, 36]], 5.4, { ...HORN, plates: 10, teeth: 18, tooth: 2.2, side: 1 });
      k.blade([[-14, -4, 11], [-26, -10, 19], [-40, -14, 22], [-53, -13, 20]], 3.8, { ...HORN, plates: 7, teeth: 11, tooth: 1.7 });
      k.sail([[0, 3, 13], [-10, 6, 22], [-26, 6.6, 29], [-44, 4, 33]], [[-22, 1, 9], [-28, 2, 13], [-36, 3, 19], [-46, 3.6, 31]], { mat: 25, back: 25, ribs: 4, scallop: 0.3, camber: 1.8, rib: 0.36 });
      k.blade([[-6, 9, 5], [-14, 16, 9], [-24, 22, 9], [-36, 25, 5]], 3.2, { ...HORN, plates: 6, teeth: 8, tooth: 1.5, up: [0, 0.4, 1] });
      k.slits([-36, 1.4, 8.6], [-22, 1.6, 10.8], 12, 2.4, 17); eyes(k, 3, [10, 9.4, 10], [18, 7, 11.6], 1.1);
    });
    k.halo(29, -1.4, 0, 21); k.halo(-10, 2, 0, 18);
  },
  // a cathedral of silver scythes hung round a caged sun, spires above and roots below
  thorn_cathedral(k) {
    k.glow(0.98, 0.42, 0.06);
    keel(k, -52, 50, 4.2, { plates: 14 });
    // the sun and its cage
    k.ball(-4, 1, 0, 6, 23, 1, 40); k.ball(-4, 1, 0, 6.3, 26, 0.35, 30);
    for (let i = 0; i < 3; i++) k.ring([-4, 1, 0], unit([Math.sin(i * 1.05 - 0.2), 0.75, Math.cos(i * 1.05 - 0.2)]), 10.6 + i * 0.8, 0.5, i % 2 ? 14 : 15, 64, 7);
    k.halo(-4, 1, 0, 26); k.halo(-4, 1, 0, 14);
    k.both(() => {
      // nave: tall arched ribs from keel to crown, closing over the sun
      for (let i = 0; i < 7; i++) { const x = -30 + i * 8.4, h = 15 + 7 * Math.sin(Math.PI * (i + 0.6) / 7.4), w = 9 + 5.4 * Math.sin(Math.PI * (i + 0.6) / 7.4); k.blade([[x, 1, 3], [x + 1.6, 3, w], [x - 1, h * 0.72, w * 0.82], [x - 4, h * 1.16, 0.5]], 1.7, { plates: 5, up: [1, 0, 0], skew: 0.1, t: 0.45 }); k.blade([[x + 2, -0.6, 3], [x + 3.4, -3, w * 0.8], [x, -h * 0.55, w * 0.5], [x - 5, -h * 0.9, 0.6]], 1.3, { plates: 4, up: [1, 0, 0], t: 0.45 }); if (i) k.tube([[x - 8.4, 3, w * 0.94], [x - 4, 4, w * 1.08], [x, 3, w]], 0.3, 15, 14, 5); }
      // the great outer scythes
      k.blade([[-46, 1, 6], [-32, 3.4, 23], [-6, 4, 32], [24, 2.6, 28], [53, 0, 11]], 5, { plates: 13, teeth: 40, tooth: 1.8, skew: 0.12, prof: SCYTHE, t: 0.42 });
      k.blade([[-40, 5, 7], [-28, 9, 19], [-8, 10, 26], [14, 8, 24]], 2.8, { plates: 8, teeth: 14, tooth: 1.2 });
      k.blade([[-38, -4, 6], [-26, -9, 16], [-6, -11, 21], [18, -8, 17], [34, -4, 9]], 3, { plates: 8, teeth: 18, tooth: 1.3, prof: SCYTHE });
      k.blade([[12, 1, 4], [26, 2, 9.6], [40, 1, 9], [55, 0, 4]], 2, { plates: 7, teeth: 14, tooth: 1, skew: 0.12 });
      fan(k, 7, -50, 16, 2, 27, { k0: 0.8, k1: 0.95, w: 1 });
      lattice(k, 6, -30, 22, 3.4, (x) => 27 - Math.abs(x + 4) * 0.22, 0.26);
      for (const [x, z, h, r] of [[-34, 4, 16, 1], [-25, 7.4, 13, 0.8], [10, 6.4, 12, 0.8], [21, 4, 9, 0.7], [-42, 3, 10, 0.7]]) { k.turn([x, 2, z], [0, 1, 0], [[0, r * 1.3], [h * 0.5, r * 0.9], [h * 0.52, r * 1.4, 15], [h * 0.58, r * 0.8], [h, 0.05]], 14, 7); k.turn([x, -2, z], [0, -1, 0], [[0, r * 1.2], [h * 0.4, r * 0.8], [h * 0.42, r * 1.2, 15], [h * 0.8, 0.05]], 14, 7); k.slits([x, 4, z + r * 1.1], [x, 2 + h * 0.4, z + r], 4, 0.9, 17, 0.4); }
      for (const z of [12, 18.6]) k.tube([[-26, 2.4, z * 0.9], [-4, 3, z], [18, 2.2, z * 0.9]], (u) => 0.8 * Math.sin(Math.PI * clamp01(u * 0.9 + 0.05)), 26, 34, 7);
    });
    // crown spires over the crossing
    for (const [x, h, r] of [[-12, 34, 1.5], [-20, 27, 1.2], [-28, 21, 1], [-1, 26, 1.1]]) { k.turn([x, 12, 0], [0, 1, 0], [[-6, r * 0.6], [0, r * 1.6], [h * 0.3, r], [h * 0.32, r * 1.6, 15], [h * 0.38, r * 0.9], [h * 0.6, r * 0.5], [h * 0.62, r, 15], [h, 0.05]], 14, 8); k.slits([x + r, 13, 0], [x + r * 0.8, 12 + h * 0.28, 0], 5, 1.1, 17, 0.45); }
    k.turn([-6, -10, 0], [0, -1, 0], [[-4, 1], [0, 2], [9, 1.2], [10, 1.8, 15], [24, 0.05]], 14, 8);
  },
  // an upright predator: a tall broken carapace between two arms, each holding a pair of plasma lances
  ravager(k) {
    k.glow(0.95, 0.12, 0.5);
    const stand = (z, fn) => k.at([0, 0, z], [0, 1, 0], [-1, 0, 0], [0, 0, 1], fn);   // drawn lying down, then stood on its tail
    k.drum(-20, 7, 0, 4.4, { mat: 17 }); k.drum(-17, -9, 0, 3.4, { mat: 17 }); k.both(() => k.drum(-24, -1, 33.5, 3, { mat: 17 }));
    stand(0, () => {
      hide(k, [[-46, 1, 1.2, 4], [-30, 4, 5.4, 2], [-10, 7.4, 10.4, 0], [12, 8.2, 12, -0.6], [30, 6, 8.6, 1], [40, 2.4, 3, 4]], { size: 5.2, th: 0.9, wound: (u, a) => 1.2 - Math.abs(a + 1.3) * 1.05 - Math.abs(u - 0.5) * 0.7, spikes: 8, spike: 10 });
    });
    // head: a crest of horns over a single burning visor
    k.both(() => {
      k.blade([[-6, 33, 3], [-1, 44, 9], [-10, 54, 10], [-24, 58, 6]], 3.8, { ...HORN, plates: 6, teeth: 8, tooth: 1.6, up: [0.3, 0, 1] }); k.blade([[2, 30, 3], [11, 36, 7], [14, 45, 6], [8, 53, 3]], 2.8, { ...HORN, plates: 5, teeth: 6, tooth: 1.3, up: [0.4, 0, 1] });
      k.thorn([[-10, 36, 2], [-20, 42, 4], [-32, 43, 3]], 2, SPUR); eyes(k, 3, [5, 32, 5], [10, 28, 4], 1.1);
      // keel scythes
      k.blade([[3, -20, 3], [12, -32, 5], [10, -44, 4], [-2, -54, 1]], 3.4, { ...HORN, plates: 6, teeth: 9, tooth: 1.5, up: [0.3, 0, 1] }); k.blade([[-8, -22, 3], [-18, -32, 6], [-26, -44, 5], [-28, -54, 2]], 2.8, { ...SPUR, plates: 5, up: [0.3, 0, 1] });
      // shoulders and arms
      k.blade([[-12, 14, 6], [-10, 21, 18], [-4, 18, 32], [6, 8, 41]], 6.6, { ...HORN, plates: 9, teeth: 14, tooth: 2, up: [-0.4, 1, 0] }); k.blade([[-10, -10, 6], [-12, -17, 17], [-6, -16, 30], [4, -8, 39]], 5.4, { ...HORN, plates: 8, teeth: 12, tooth: 1.7, up: [-0.4, -1, 0] });
      k.sail([[-12, 13, 7], [-12, 17, 18], [-8, 14, 30], [-2, 7, 38]], [[-14, -9, 7], [-16, -13, 17], [-11, -12, 28], [-3, -6, 37]], { mat: 25, back: 25, ribs: 4, scallop: 0.1, camber: 0.4, rib: 0.4 });
      k.tube([[-4, 3, 6], [-3, 5, 18], [0, 2, 33]], (u) => mix(3, 2, u), 22, 24, 9); k.tube([[0.6, 3, 7], [1, 5, 18], [2.4, 2, 32]], 0.8, 17, 24, 6);
      // the fist, and what it holds
      k.move(0, 0, 36, () => {
        hide(k, [[-24, 2, 3], [-14, 5, 9], [2, 5.8, 11.4], [14, 4, 8], [20, 1.4, 3]], { size: 4.6, wound: (u, a) => 0.95 - Math.abs(a) * 1.4, spikes: 3, spike: 7 });
        for (const s of [1, -1]) { k.blade([[4, s * 11, 0], [20, s * 14.6, 0], [36, s * 12.4, 0], [49, s * 7.4, 0]], 2.2, { ...HORN, plates: 7, teeth: 9, tooth: 1.2, up: [0, 0, 1], side: s }); k.blade([[6, s * 4, 0], [20, s * 2, 0], [34, s * 2.6, 0], [46, s * 5.2, 0]], 1.6, { ...SPUR, plates: 5, up: [0, 0, 1] }); k.both(() => k.blade([[6, s * 8, 3], [18, s * 8.4, 4.6], [32, s * 8, 3.6], [44, s * 7, 1]], 1.4, { ...SPUR, plates: 4 })); k.turn([4, s * 8, 0], [1, 0, 0], [[0, 0.4], [4, 2.4], [16, 1.6], [28, 0.8], [36, 0.1]], 26, 14); k.ball(45, s * 7, 0, 1.5, 17, 1, 16); for (let i = 0; i < 4; i++) k.ring([13 + i * 7, s * 8, 0], [1, 0, 0], 3.1 - i * 0.35, 0.42, i % 2 ? 12 : 22, 24, 6); }
      });
      k.slits([-6, 8, 8.4], [-2, 24, 7], 9, 1.8, 17, 0.5); k.halo(2, 2, 36, 11);
    });
    k.halo(6, 2, 0, 17);
  },
  // a brooding shell with hives down both flanks and a skirt of launch throats
  brood_ark(k) {
    k.glow(0.72, 0.95, 0.08);
    k.drum(-45, 1, 0, 4, { mat: 17 }); k.both(() => { k.drum(-42, -1, 11, 3, { mat: 17 }); k.drum(-38, 0, 20, 2.2, { mat: 17 }); });
    hide(k, [[-43, 5, 3, 1], [-30, 19, 8.4, 1.4], [-8, 25, 12, 1.6], [14, 23, 10.6, 1], [32, 14, 7, -0.6], [45, 4, 2.8, -2.4]], { size: 7, th: 1.2, wound: (u, a) => 0.95 - Math.abs(a - 1.57) * 2.4 - Math.abs(u - 0.45) * 0.4, spikes: 9, spike: 13 });
    jaws(k, 38, -3.4, 5, 17, 3.2, { gape: 2 }); eyes(k, 5, [24, 4, 15], [38, 0, 8.4], 1.1);
    k.both(() => {
      for (let i = 0; i < 5; i++) { const x = -27 + i * 11.4, z = 18.4 + 5 * Math.sin(Math.PI * (i + 0.8) / 5.6); k.ring([x, -3.2, z + 1], unit([0.15, -0.35, 1]), 3.9, 1.1, 22, 24, 7); k.ball(x, -2.8, z - 1.4, 3.4, 23, 1, 18); for (let j = 0; j < 6; j++) { const a = j / 6 * 6.2832, c = Math.cos(a), s = Math.sin(a); k.thorn([[x + c * 4.2, -3.2 + s * 4, z + 1.4], [x + c * 4.6, -4 + s * 4.4, z + 5], [x + c * 2.4, -4.8 + s * 2.2, z + 7.4]], 1.1, SPUR); } }
      comb(k, 14, 4, (u, v) => [mix(-30, 26, u), mix(1.6, 8.6, v), 24.6 * Math.sin(Math.PI * clamp01(u * 0.72 + 0.17)) - v * v * 6 + 0.8], (u, v) => unit([0, 0.25 + v * 0.6, 1]), { lit: 0.65 });
      k.blade([[34, -2, 12], [16, 0, 26], [-10, 0.6, 32], [-44, 1, 27]], 4.6, { ...HORN, plates: 13, teeth: 34, tooth: 2, side: 1 });
      k.blade([[-22, 3, 27], [-34, 7, 34], [-47, 7, 34], [-56, 3, 28]], 4, { ...HORN, plates: 6, teeth: 9, tooth: 1.8 });
      for (const [x, l] of [[-28, 1], [-14, 1.25], [2, 1.2], [17, 0.95]]) k.blade([[x, 9, 11], [x - 3, 15 * l, 17], [x - 8, 23 * l, 17], [x - 17, 28 * l, 11]], 3 * l, { ...HORN, up: [0, 0.4, 1], plates: 6, teeth: 8, tooth: 1.4 });
    });
    star(k, [-8, 14, 0], 5.2, 26, (s) => 0.35 + s[1] * 0.6); k.halo(-8, 14, 0, 17); k.halo(8, 2, 0, 20);
  },
  // a gate of broken silver rings with a needle running through it
  eclipse_gate(k) {
    k.glow(0.10, 0.55, 1);
    keel(k, -54, 54, 3, { plates: 13 });
    const O = [-6, 1, 0], arc = (R, a0, a1, w, x, o = {}) => k.blade(Array.from({ length: 6 }, (_, i) => { const a = mix(a0, a1, i / 5); return [O[0] + x + (i === 5 ? 6 : 0), O[1] + Math.sin(a) * R, Math.cos(a) * R]; }), w, { up: [1, 0, 0], plates: 9, teeth: 18, tooth: 1.6, prof: (u) => 0.35 + 0.65 * Math.sin(Math.PI * clamp01(u * 0.9 + 0.06)), t: 0.5, ...o });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.24; arc(34, a, a + 1.22, 4.6, 0); arc(27, a + 0.5, a + 1.75, 2.6, 5, { plates: 7, teeth: 12, tooth: 1.1 }); arc(39, a + 0.75, a + 1.6, 2.2, -6, { plates: 5, teeth: 8, tooth: 1.3 }); }
    k.ring(O, [1, 0, 0], 30.4, 0.75, 26, 96, 8); k.ring([O[0] + 5, 1, 0], [1, 0, 0], 23.6, 0.4, 15, 80, 6);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + 0.39, C = Math.cos(a), S = Math.sin(a), q = (x, r) => [x, 1 + S * r, C * r], up = [0, -C, S]; k.blade([q(-32, 2.4), q(-22, 12), q(-10, 22), q(2, 31)], 1.7, { plates: 5, up }); k.blade([q(26, 2), q(16, 10), q(6, 19), q(-4, 30)], 1.3, { plates: 4, up, mat: 15 }); k.thorn([q(-6, 36), q(-12, 42), q(-24, 45)], 1.7, { mat: 14, up }); k.halo(...q(-4, 30), 6); }
    k.both(() => { k.blade([[-50, 0, 2], [-42, 2, 11], [-30, 2, 17], [-14, 0, 20]], 2.2, { plates: 6, teeth: 8 }); k.blade([[14, 0.4, 3], [28, 1.6, 7.4], [42, 1, 6.4], [57, 0, 3]], 1.8, { plates: 7, teeth: 14, tooth: 1.1 }); fan(k, 5, -52, 12, 1.4, 22, { k0: 0.8, k1: 0.95 }); });
    k.ball(-6, 1, 0, 5, 26, 1, 30); k.halo(-6, 1, 0, 30);
  },
  // a serpent the height of a city, reared up to strike, its hood spread behind its head
  basilisk(k) {
    k.glow(0.62, 0.16, 1);
    const lean = (x, y, dx, dy, fn) => { const X = unit([dx, dy, 0]); k.at([x, y, 0], X, [-X[1], X[0], 0], [0, 0, 1], fn); };   // along the spine, belly forward
    k.drum(-26, -16, 0, 4.4, { mat: 17 }); k.drum(-17, 6, 0, 3.8, { mat: 17 }); k.both(() => { k.drum(-30, -28, 9, 3.4, { mat: 17 }); k.drum(-18, -6, 11, 3, { mat: 17 }); });
    // tail, two lengths of body, and the head
    k.move(0, -30, 0, () => hide(k, [[-52, 0.6, 0.6, 9], [-40, 4, 4, 4], [-24, 9, 8, 1], [-8, 12, 10, 0], [6, 9, 8, 1], [13, 3, 3, 3]], { size: 7, th: 1.2, wound: (u, a) => 0.9 - Math.abs(a - 0.3) * 1.3, spikes: 7, spike: 13 }));
    lean(0, -32, 0.34, 1, () => hide(k, [[-6, 6, 6], [6, 12, 11], [20, 14, 13], [34, 12, 11], [42, 6, 6]], { size: 7, th: 1.2, wound: (u, a) => 1.25 - Math.abs(a + 1.4) * 0.9, spikes: 5, spike: 12 }));
    lean(12, 0, -0.42, 1, () => hide(k, [[-8, 6, 6], [4, 12, 11], [18, 11, 10], [32, 8, 7.4], [42, 5, 5]], { size: 6.6, th: 1.1, wound: (u, a) => 1.15 - Math.abs(a + 1.4) * 0.95, spikes: 5, spike: 13 }));
    k.move(0, 38, 0, () => { hide(k, [[-16, 4, 4, 1], [-5, 9.4, 7.4, 1.6], [8, 10, 7, 1], [20, 6.4, 4.8, -1], [29, 2, 1.8, -3]], { size: 5.4, th: 0.9, wound: (u, a) => 0.6 - Math.abs(a - 0.4) * 1.2, spikes: 5, spike: 9 }); jaws(k, 24, -3.6, 4.6, 19, 3.2, { gape: 2 }); eyes(k, 4, [9, 3, 9.6], [22, 0, 5.6], 1.1); });
    star(k, [17, -4, 0], 8.4, 28, (s) => 0.3 + s[0] * 0.7); k.halo(19, -4, 0, 30); k.halo(28, 34, 0, 16); k.halo(-10, 36, 0, 36);
    k.both(() => {
      // the hood: ribs fanned from the neck with skin between them
      const rib = (q) => { const a = mix(-0.75, 1.32, q), l = mix(34, 27, Math.abs(q - 0.35) * 1.4); return [[-6, 24 + q * 14, 5], [-10, 24 + q * 14 + Math.sin(a) * l * 0.5, 5 + Math.cos(a) * l * 0.62], [-13, 24 + q * 14 + Math.sin(a) * l * 0.9, 5 + Math.cos(a) * l], [-6, 24 + q * 14 + Math.sin(a) * l * 1.22, 5 + Math.cos(a) * l * 1.12]]; };
      for (let i = 0; i < 5; i++) k.blade(rib(i / 4), 3.8, { ...HORN, plates: 6, teeth: 9, tooth: 1.6, up: [0.2, -Math.sin(i * 0.5 - 0.6), 1] });
      for (let i = 0; i < 4; i++) { const a = rib(i / 4).slice(0, 3), b = rib((i + 1) / 4).slice(0, 3); k.sail(a, b, { mat: 25, back: 25, ribs: 2, scallop: 0.12, camber: 0.5, rib: 0.35 }); }
      // scythe arms, one pair above the other
      k.blade([[10, 6, 11], [16, 18, 28], [34, 14, 33], [53, 0, 15]], 6, { ...HORN, plates: 11, teeth: 18, tooth: 2.1, up: [0, 1, 0.3] }); k.blade([[8, -14, 12], [16, -10, 27], [32, -18, 28], [46, -30, 12]], 5, { ...HORN, plates: 10, teeth: 15, tooth: 1.9, up: [0, 1, 0.3] });
      k.tube([[9, 4, 9], [14, 13, 21], [26, 13, 29]], (u) => mix(3.2, 1.4, u), 22, 22, 8); k.tube([[8, -13, 10], [14, -10, 20], [24, -14, 26]], (u) => mix(2.8, 1.2, u), 22, 22, 8);
      // coils and hooks under the belly
      k.blade([[2, -34, 9], [12, -42, 18], [16, -54, 16], [8, -64, 6]], 4.4, { ...HORN, plates: 7, teeth: 9, tooth: 1.7, up: [0.4, 0, 1] }); k.blade([[-16, -34, 9], [-14, -46, 17], [-20, -56, 14], [-30, -60, 6]], 3.8, { ...HORN, plates: 6, teeth: 8, tooth: 1.5, up: [0.4, 0, 1] }); k.blade([[-22, -28, 9], [-34, -26, 20], [-46, -20, 22], [-54, -10, 16]], 4.2, { ...HORN, plates: 7, teeth: 11, tooth: 1.7 });
      comb(k, 5, 6, (u, v) => { const y = mix(-24, -2, v); return [mix(-3, 8, u) + (y + 24) * 0.3, y, 13.4 + 1.6 * Math.sin(Math.PI * v) - Math.abs(u - 0.5) * 3]; }, () => unit([0.1, 0, 1]), { lit: 0.8 });
    });
  },
  // a cathedral stood on end: a burning spindle inside four tall scythes, crowned and hung with spires
  obelisk(k) {
    k.glow(0.05, 0.95, 0.5);
    const O = [0, 4, 0], S = { plates: 13, teeth: 26, tooth: 1.7, prof: (u) => 0.3 + 0.7 * Math.sin(Math.PI * clamp01(u * 0.94 + 0.03)), t: 0.45 };
    k.at([0, 0, 0], [0, 1, 0], [-1, 0, 0], [0, 0, 1], () => keel(k, -60, 72, 5, { plates: 15, ribs: 18, lights: 26 }));
    keel(k, -50, 46, 2.8, { plates: 11 });
    // the light at its heart, ringed
    k.ball(...O, 8.6, 26, 1.25, 40); k.halo(...O, 34); k.halo(0, 4, 0, 18); for (let i = 0; i < 3; i++) k.ring(O, unit([Math.sin(i * 2.1) * 0.5, 1, Math.cos(i * 2.1) * 0.5]), 13 + i * 1.6, 0.6, i % 2 ? 26 : 15, 64, 7);
    // fore and aft scythes
    k.blade([[4, -54, 0], [24, -30, 0], [29, 10, 0], [19, 44, 0], [1, 70, 0]], 5.4, { ...S, up: [0, 0, 1] }); k.blade([[-4, -46, 0], [-26, -24, 0], [-33, 10, 0], [-24, 42, 0], [-3, 64, 0]], 5.4, { ...S, up: [0, 0, 1] });
    k.both(() => {
      k.blade([[0, -50, 3], [-2, -26, 24], [-3, 10, 30], [-2, 42, 21], [0, 67, 2]], 5.4, { ...S, up: [1, 0, 0] });
      for (const s of [1, -1]) { k.blade([[s * 3, -34, 3], [s * 12, -16, 13], [s * 14, 12, 16], [s * 9, 38, 10], [s * 1, 56, 1]], 2.6, { ...S, plates: 9, teeth: 14, tooth: 1.1, up: [s * 0.7, 0, -0.7] }); k.spire(s * 9, 38, 9, 24, 1); }
      // buttresses from the spindle out to the scythes
      for (let i = 0; i < 7; i++) { const y = -28 + i * 11, w = 28 * Math.cos((y - 8) / 52); k.tube([[-1, y - 4, 3], [-2, y + 2, w * 0.55], [-3, y, w]], 0.4, 15, 14, 5); k.halo(-2, y, w * 0.55, 7); if (i % 2 === 0) k.thorn([[-3, y, w], [-8, y + 4, w + 8], [-18, y + 12, w + 9]], 1.7, { mat: 14 }); }
      // the lances, and the wings that trail behind
      k.blade([[8, 1, 5], [22, 4, 15], [38, 2, 14], [55, -1, 5]], 3.2, { plates: 10, teeth: 20, tooth: 1.4, prof: SCYTHE, t: 0.45 }); k.blade([[6, 14, 4], [20, 20, 10], [34, 16, 9], [47, 9, 3]], 2.4, { plates: 8, teeth: 14, tooth: 1.2, prof: SCYTHE, t: 0.45 }); k.blade([[6, -10, 4], [20, -16, 10], [34, -13, 9], [47, -8, 3]], 2.4, { plates: 8, teeth: 14, tooth: 1.2, prof: SCYTHE, t: 0.45 });
      k.blade([[-8, 2, 5], [-18, 5, 22], [-34, 6, 34], [-46, 3, 28]], 4.2, { plates: 9, teeth: 16, tooth: 1.6, prof: SCYTHE, t: 0.45 }); k.blade([[-8, -8, 4], [-20, -14, 14], [-34, -20, 18], [-47, -18, 12]], 3, { plates: 7, teeth: 11, tooth: 1.3 });
      k.drum(-30, 1, 7, 3, { mat: 17, shell: 14 }); k.spire(0, 30, 21.6, 26, 1); k.thorn([[0, -30, 20], [-2, -46, 21], [-6, -62, 15]], 2, { mat: 14 });
    });
    k.drum(-36, 9, 0, 3.4, { mat: 17, shell: 14 }); k.halo(0, 40, 0, 18); k.halo(0, -34, 0, 16); k.ball(0, 40, 0, 3.6, 26, 1.6, 20); k.ball(0, -30, 0, 3.4, 26, 1.6, 20);
    for (const y of [28, 46]) k.ring([0, y, 0], [0, 1, 0], 11.4 - (y - 28) * 0.24, 0.6, 15, 48, 6);
  },
  // a spider of silver and shadow: eight blades reaching forward, four of them armed
  widow(k) {
    k.glow(0.55, 0.2, 1);
    keel(k, -30, 34, 3.6, { plates: 9 });
    hide(k, [[-50, 2, 2, 5], [-40, 9, 8.4, 5], [-26, 11, 10, 4], [-13, 5, 4.6, 1.6], [-6, 2, 2, 0.6]], { size: 5, wound: (u, a) => 1.1 - Math.abs(a - 1.57) * 1.5, spikes: 6, spike: 11 }); k.both(() => k.drum(-44, 1, 6.6, 2.8, { mat: 17 }));
    k.both(() => {
      for (const [x, y, z, kx, ky, kz, tx, ty, tz, w] of [[12, 2, 3, 24, 20, 17, 54, 2, 13, 2.6], [4, 2, 4, 9, 24, 28, 46, 0, 29, 2.8], [-4, 1, 4, -10, 22, 34, 16, -8, 46, 2.8], [-12, 1, 4, -30, 18, 30, -38, -14, 46, 2.6]]) { k.blade([[x, y, z], [mix(x, kx, 0.6), ky * 0.75, mix(z, kz, 0.55)], [kx, ky, kz]], w * 1.1, { plates: 5, prof: (u) => 0.75 + 0.35 * Math.sin(Math.PI * u) }); k.ball(kx, ky, kz, w * 0.7, 26, 1, 14); k.blade([[kx - 1, ky + 1, kz], [mix(kx, tx, 0.45), mix(ky, ty, 0.3) + 2, mix(kz, tz, 0.6) + 2], [tx, ty, tz]], w, { plates: 7, teeth: 14, tooth: 1.3, prof: SCYTHE, side: -1 }); k.tube([[x, y - 0.6, z], [mix(x, kx, 0.6), ky * 0.75 - 1.4, mix(z, kz, 0.55)], [kx, ky - 1.4, kz], [mix(kx, tx, 0.5), mix(ky, ty, 0.35), mix(kz, tz, 0.6) + 1]], (u) => mix(0.6, 0.16, u), 26, 40, 6); k.thorn([[kx, ky, kz], [kx - 3, ky + 5, kz + 1], [kx - 9, ky + 8, kz + 1]], 1.2, { mat: 14 }); }
      k.blade([[26, 0, 2], [34, -2, 6.4], [42, -4, 6], [48, -5, 2]], 1.8, { ...HORN, plates: 4, teeth: 6, tooth: 0.9 }); eyes(k, 4, [22, 3, 3.4], [31, 1.4, 2.4], 0.8);
    });
    k.halo(-26, 6, 0, 18); k.halo(8, 3, 0, 12);
  },
  // shared with the buildings; not a ship
  TOOLS: { hide, star, comb, jaws, eyes, fan, lattice, HORN, SPUR, SCYTHE, FIRE, TIDE },
};
}
