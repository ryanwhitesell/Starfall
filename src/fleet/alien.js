// Alien fleet: violet ceramic shells, and silver blades over bronze bone.
function alienFleet({ add, sub, cross, dot3, unit, mix, mix3, clamp01, smooth, rect, whole, ccw, inset }) {
const SCYTHE = (u) => (u < 0.35 ? mix(0.42, 1, smooth(u / 0.35)) : Math.pow(1 - (u - 0.35) / 0.65, 0.8));
const VIOLET = { mat: 11, rim: 12, plates: 6, t: 0.26, prof: SCYTHE, rimR: 0.05, back: 21 };
// a fan of bone spines sweeping out of the root and forward
const fan = (k, n, x, dx, z, len, o = {}) => { for (let i = 0; i < n; i++) { const q = i / Math.max(1, n - 1), X = x + dx * q, L = len * mix(o.k0 ?? 1, o.k1 ?? 0.7, q), Y = o.y ?? 0.5; k.thorn([[X, Y, z], [X + L * 0.05, Y + 1.6, z + L * 0.32], [X + L * 0.45, Y + 2.4, z + L * (o.out ?? 0.62)], [X + L, Y + 1, z + L * (o.end ?? 0.68)]], o.w ?? 0.8, { mat: o.mat ?? (i % 3 ? 15 : 14) }); } };
// crossed bone struts between the keel and a blade
const lattice = (k, n, x0, x1, z0, zf, r = 0.22) => { for (let i = 0; i < n; i++) { const a = mix(x0, x1, i / n), b = mix(x0, x1, (i + 1.3) / n), Z = zf(b), Z2 = zf(a); k.tube([[a, 0.2, z0], [mix(a, b, 0.4), 1.5, mix(z0, Z, 0.5)], [b, 2, Z]], r, 15, 12, 5); k.tube([[b, 0, z0], [mix(a, b, 0.6), 0.9, mix(z0, Z2, 0.5)], [a, 1.6, Z2]], r * 0.75, 15, 12, 5); } };
// the blackthorn keel: a dark engine spine under narrow silver blades
const keel = (k, x0, x1, w, o = {}) => {
  const L = x1 - x0;
  k.body([[x0, 0.1, 0.1], [x0 + L * 0.16, w * 0.8, w * 0.7], [x0 + L * 0.4, w, w * 0.85], [x0 + L * 0.7, w * 0.6, w * 0.5], [x1 - L * 0.08, 0.2, 0.2]], { mat: 2, ridge: 0.1 });
  k.blade([[x0 - 1, 0.3, 0], [x0 + L * 0.3, w * 0.75, 0], [x0 + L * 0.65, w * 0.55, 0], [x1, 0, 0]], w * 0.62, { plates: o.plates ?? 9, ridge: 0, t: 0.55 });
  k.both(() => {
    k.blade([[x0 + 1, 0, 0.4], [x0 + L * 0.2, 0.4, w * 1.1], [x0 + L * 0.48, 0.3, w * 1.05], [x0 + L * 0.8, 0, w * 0.35]], w * 0.32, { plates: 5 });
    for (let i = 0; i < (o.ribs ?? 14); i++) { const x = mix(x0 + L * 0.12, x0 + L * 0.68, i / 13); k.tube([[x, w * 0.7, 0], [x + 0.6, w * 0.5, w * 0.8], [x - 0.4, -w * 0.3, w * 1.05], [x + 0.8, -w * 0.7, 0]], 0.17, 15, 10, 5); }
    k.slits([x0 + L * 0.18, 0.35 * w, w * 0.92], [x0 + L * 0.62, 0.3 * w, w * 0.78], o.lights ?? 16, 0.7, 16, 0.3);
  });
  k.plume([x0 + 1, 0.2, 0], [-1, 0, 0], 0.8, 13, 16);
};
return {
  // swept raptor fins behind a crystal beak
  glider(k) {
    k.drum(-38, 0.4, 0, 3.4);
    k.body([[-32, 1.6, 1.4], [-22, 3.6, 2.8], [-6, 4.4, 3.2], [12, 4.2, 3.4], [26, 3.8, 3.2], [38, 2.3, 1.9, -0.8], [51, 0.1, 0.15, -2.6]], { mat: 21 });
    k.cowl([[-26, 3.4, 3, 0.2], [-14, 4.8, 4.2, 0.4], [-2, 4.6, 4.2, 0.6]], { sweep: 7 }); k.cowl([[-8, 4.4, 4.4, 0.5], [4, 5.4, 5, 0.6], [15, 4.6, 4.4, 0.6]], { sweep: 8 });
    k.cowl([[10, 4.4, 3.6, 0], [22, 4.4, 3.4, -0.2], [36, 2.8, 2.2, -0.8], [51, 0.1, 0.1, -2.7]], { sweep: 4, a0: -0.2, a1: 1.2 }); k.crystal(26, 2.6, 0, 11.5, 2.9, 2.5, -0.17);
    k.both(() => {
      k.sail([[16, 1.5, 3.6], [6, 4, 13], [-9, 8, 25], [-31, 9.4, 35], [-46, 8, 37.5]], [[-10, 1, 3.6], [-15, 3, 10], [-23, 6, 18], [-34, 8, 29], [-46, 8, 37]], { ribs: 4, scallop: 0.13, camber: 2.2 });
      k.sail([[-4, -2, 3.6], [-14, -6, 11], [-28, -11, 20], [-44, -14, 24]], [[-22, -2, 3], [-25, -5, 7], [-33, -10, 14], [-44, -14, 23.6]], { ribs: 3, camber: -1, rib: 0.18 });
      k.blade([[34, -0.4, 2.8], [22, 1.6, 6.4], [6, 2.8, 8.4], [-10, 2.6, 7.4]], 1.7, { ...VIOLET, plates: 3, glow: 10, side: 1 });
      k.blade([[8, 3, 6], [-2, 5.4, 12], [-16, 8.6, 20], [-28, 10, 24]], 1.6, { ...VIOLET, plates: 3 });
      k.slits([-16, 0.2, 4.4], [8, 0.4, 4.6], 10, 1.5); k.slits([18, -0.6, 4.3], [30, -1, 3.4], 6, 1);
      k.thorn([[34, -1.6, 2.4], [40, -3, 4.8], [47, -3.8, 4]], 0.8, { mat: 12 }); k.thorn([[2, -2, 4], [6, -4.4, 7], [14, -5, 7.4]], 0.9, { mat: 11, rim: 12 });
      k.shard(-36, 6, 13, 5, 1.2, 0.2); k.shard(-33, -5, 8.5, 3.4, 0.9, 0.1);
    });
  },
  // two scythe wings either side of a crystal prow
  talon(k) {
    k.drum(-37, 0, 0, 3.6);
    k.body([[-30, 2, 1.8], [-18, 4.4, 3.2], [-4, 4.4, 3.4], [12, 3.8, 3.2], [28, 2.4, 2, -0.4], [40, 0.1, 0.1, -1.6]], { mat: 21 });
    k.cowl([[-25, 3.6, 3.2, 0.3], [-12, 5.4, 4.4, 0.4], [0, 4.6, 4.2, 0.6]], { sweep: 7 }); k.cowl([[-4, 4.4, 4, 0.4], [12, 4.4, 3.8, 0.2], [27, 2.7, 2.4, -0.4], [41, 0.1, 0.1, -1.7]], { sweep: 6 }); k.crystal(18, 2.8, 0, 10.5, 2.5, 2.2, -0.15);
    k.both(() => {
      k.blade([[-22, 0, 4], [-27, 2, 14], [-16, 4, 26], [7, 4.8, 33], [30, 3.4, 32], [52, 0.6, 22]], 6.4, { ...VIOLET, plates: 7, glow: 10, gFrom: 0.2, gTo: 0.62 });
      k.blade([[-18, 1.4, 5], [-20, 4, 14], [-9, 6.2, 24], [8, 6.4, 29]], 2.6, { ...VIOLET, plates: 4 });
      k.sail([[-8, 1, 4], [-9, 2.4, 10], [-14, 3, 17], [-20, 3, 21]], [[-20, 0, 4], [-21, 1.6, 10], [-22, 2.4, 16], [-22, 3, 21]], { ribs: 3, camber: 0.8 });
      k.thorn([[-21, 3, 18], [-33, 5, 25], [-37, 6, 35]], 2.6, { mat: 11, rim: 12 }); k.thorn([[-22, 1, 11], [-33, 2, 15], [-40, 2, 22]], 1.6, { mat: 11, rim: 12 });
      k.thorn([[2, 4.4, 28], [-3, 3, 21], [5, 1.4, 16]], 1.3, { mat: 11, rim: 12 }); k.thorn([[15, 4.4, 28], [13, 3.4, 24], [19, 2, 21]], 0.9, { mat: 12 });
      k.slits([-14, 0.4, 4.7], [8, 0.4, 4.5], 10, 1.4); k.shard(15, 1, 12, 4.4, 1, -0.3); k.shard(-31, 3, 8, 3.2, 0.8, 0.2); k.shard(-24, 7, 25, 3, 0.7, 0.6);
    });
  },
  // hooked shears of engraved silver
  hookbill(k) {
    keel(k, -49, 47, 3.4);
    k.both(() => {
      k.blade([[-31, 0.6, 5], [-26, 3, 16], [-9, 5.4, 27], [14, 5.4, 30], [35, 3, 24], [52, 0.4, 11]], 6, { plates: 11, teeth: 40, tooth: 1.7, from: 0.32, skew: 0.09, prof: SCYTHE });
      k.blade([[-22, 3.4, 9], [-18, 5.8, 19], [-4, 7.4, 26], [12, 7, 28]], 3, { plates: 5, skew: 0.1, prof: SCYTHE });
      k.blade([[-40, 0.4, 2.4], [-31, 2.4, 9], [-14, 3.2, 15], [8, 2.4, 16.5]], 1.9, { plates: 5 });
      fan(k, 9, -46, 26, 1.6, 26, { k0: 0.55, k1: 1, w: 0.95 }); lattice(k, 7, -26, 14, 1.8, (x) => 21 - Math.pow((x - 4) / 12, 2) * 0.8);
      k.thorn([[8, 1, 2.4], [16, 1.4, 6], [28, 0.6, 6.6]], 0.9); k.thorn([[2, 0.6, 2.6], [8, 1, 8], [20, 0.6, 10]], 0.8, { mat: 14 });
    });
  },
  // great jaws holding a caged star
  maw(k) {
    k.drum(-41, 0, 0, 3.6); k.body([[-36, 1.8, 1.6], [-28, 5, 4], [-18, 6, 4.6], [-8, 3.4, 2.6], [-3, 0.2, 0.2]], { mat: 21 }); k.cowl([[-33, 4, 3.4, 0.2], [-22, 7, 5.4, 0.4], [-9, 5, 3.8, 0.4]], { sweep: 9 });
    k.both(() => {
      k.blade([[-34, 0.4, 3], [-26, 3, 14], [-8, 5.6, 23], [14, 5, 22.5], [34, 2.4, 15], [51, 0, 5]], 7, { ...VIOLET, plates: 7, glow: 10, gFrom: 0.15, gTo: 0.75, t: 0.34 });
      k.blade([[-30, 4, 6], [-20, 7.4, 15], [-4, 9, 21], [14, 7.6, 21]], 3, { ...VIOLET, plates: 5 }); k.blade([[-26, -3, 6], [-18, -6, 14], [-2, -7, 19], [18, -5, 18], [32, -2, 12]], 3.2, { ...VIOLET, plates: 5, glow: 10 });
      k.thorn([[-27, 3, 12], [-38, 6, 20], [-40, 8, 31]], 2.6, { mat: 11, rim: 12 }); k.thorn([[-14, 5, 23], [-24, 7, 30], [-24, 8, 37]], 2, { mat: 11, rim: 12 }); k.thorn([[24, 2.6, 15], [20, 1.6, 10], [27, 0.6, 7]], 1.2, { mat: 12 });
      k.thorn([[9, 0.4, 17], [9, 0.4, 12], [9, 0, 9.4]], 1.6, { mat: 12 }); k.thorn([[9, 0, 9.2], [13, 0, 8.4], [17, 0, 5]], 0.7, { mat: 12 }); k.thorn([[9, 0, 9.2], [5, 0, 8.4], [1, 0, 5]], 0.7, { mat: 12 }); k.tube([[9, 0, 9.6], [9, 0.8, 8.4], [9, 0, 7]], 0.35, 10, 10, 6);
      k.slits([-29, 0.4, 5.4], [-12, 0.4, 5.4], 9, 1.8); k.shard(-34, 4, 25, 5, 1.2, 0.5); k.shard(2, 8, 31, 4, 0.9, 0);
    });
    k.ball(9, 0, 0, 6.6, 20, 1, 36); for (const t of [0, 1.05, 2.1]) k.ring([9, 0, 0], [Math.cos(t), 0.4, Math.sin(t)], 7.4, 0.14, 10, 64, 6); k.thorn([[-6, 0.5, 0], [-2, 0.6, 0], [2.6, 0, 0]], 1.1, { mat: 12 }); k.tube([[-8, 1.6, 0], [-3, 2.4, 0], [3, 0.4, 0]], 0.3, 10);
    for (const s of [1, -1]) { k.blade([[4, 9.6 * s, 0], [9, 8.4 * s, 0], [14, 9.6 * s, 0]], 2, { mat: 11, rim: 12, plates: 1, prof: (u) => Math.sin(Math.PI * clamp01(u)) + 0.02 }); k.thorn([[9, 13 * s, 0], [9, 10 * s, 0], [9, 7 * s, 0]], 0.8, { mat: 12, up: [1, 0, 0] }); }
  },
  // a crowned war-barge ringed with horns
  split_crown(k) {
    k.drum(-43, 0, 0, 3); k.body([[-40, 2, 1.8], [-30, 7, 5], [-10, 9, 6.4], [12, 8, 5.6], [32, 5, 3.8, -0.8], [52, 0.2, 0.2, -4.6]], { mat: 21 });
    k.cowl([[-37, 5, 4, 0.4], [-26, 9, 6, 0.6], [-14, 9, 6.4, 0.8]], { sweep: 8 }); k.cowl([[-20, 8.6, 6.4, 0.8], [-6, 10.4, 7.6, 0.8], [8, 9, 6.6, 0.6]], { sweep: 9 }); k.cowl([[2, 8.4, 6.2, 0.4], [18, 7.6, 5.4, 0], [36, 4.6, 3.6, -1.4], [53, 0.2, 0.2, -4.8]], { sweep: 6 }); k.crystal(31, 1.8, 0, 11, 3.2, 2.4, -0.22);
    for (const [x, h, r] of [[-20, 7, 0.7], [-16, 10, 0.9], [-12, 7.4, 0.7], [-8, 5.4, 0.6], [12, 5, 0.5], [15, 7, 0.6], [18, 4.4, 0.5]]) k.spire(x, 7.4 - Math.max(0, x) * 0.13, 0, h, r);
    k.both(() => {
      // horns sweeping up and out, then hooked tusks below
      for (const [x, l, w, y] of [[-29, 0.8, 4.6, 15], [-11, 0.98, 5.6, 21], [8, 1.05, 6, 23], [24, 0.72, 4.2, 13]]) { k.blade([[x + 1, 2, 5], [x - 3, y * 0.36, 6 + 10 * l], [x - 2, y * 0.74, 6 + 19 * l], [x + 5, y, 6 + 25 * l], [x + 14 * l, y * 1.12, 6 + 27 * l]], w, { ...VIOLET, plates: 5, t: 0.3, glow: 10, gTo: 0.5, prof: (u) => Math.pow(1 - u, 0.72) * (0.8 + 0.2 * Math.sin(Math.PI * u)) + 0.01 }); k.thorn([[x - 1, y * 0.3, 6 + 8 * l], [x - 7, y * 0.5, 6 + 13 * l], [x - 9, y * 0.8, 6 + 17 * l]], 1.6, { mat: 11, rim: 12 }); }
      for (const [x, l] of [[-24, 0.8], [-4, 1], [14, 0.9]]) k.thorn([[x + 3, -2, 7], [x, -7 * l, 13 * l + 2], [x - 3, -13 * l, 15 * l], [x + 3, -19 * l, 13 * l]], 2.4, { mat: 11, rim: 12 });
      k.blade([[42, -3, 1.6], [30, -0.4, 7], [8, 1, 11], [-14, 1.4, 12], [-34, 1, 8]], 2.4, { ...VIOLET, plates: 7, glow: 10, gTo: 0.9 });
      k.slits([-32, -1, 7], [-12, -1.4, 9.4], 11, 2.2); k.slits([-8, -1.6, 9.2], [12, -1.6, 8.2], 11, 2.2, 13, 0.7); k.slits([16, -1.6, 7.4], [36, -2.6, 4], 10, 1.6); k.shard(-42, 7, 13, 4, 1, 0.3); k.shard(-20, -9, 17, 3.4, 0.9, 0); k.spire(-15, 6.6, 3.4, 6, 0.6); k.spire(-7, 6.8, 4, 4.6, 0.5);
    });
  },
  // terraced flagship under stacked roofs
  tide_sovereign(k) {
    k.drum(-46, 1, 0, 4); k.both(() => k.drum(-41, -2, 10, 2.4)); k.body([[-43, 3, 2.6], [-32, 9, 6], [-10, 11.6, 8], [14, 11, 7], [34, 7, 5, -1.4], [53, 0.3, 0.4, -5]], { mat: 21 });
    k.cowl([[-39, 7, 5, 0.6], [-28, 11.4, 7, 0.8], [-12, 12.6, 8, 1]], { sweep: 9, a0: -0.05, a1: 1.05 }); k.cowl([[-18, 11.6, 7.6, 0.8], [0, 13.6, 8.6, 0.8], [15, 12, 7.4, 0.4]], { sweep: 11, a0: -0.08, a1: 1.08 }); k.cowl([[8, 11, 7, 0.2], [24, 10, 6.4, -0.6], [40, 5.6, 4, -2.6], [54, 0.3, 0.3, -5.4]], { sweep: 9 }); k.crystal(36, 1.8, 0, 12.5, 3.8, 2.7, -0.27);
    // pagoda decks
    for (const [x, y, l, w] of [[-16, 9.2, 21, 10], [-19, 12, 16, 8], [-21, 14.8, 12, 6.4], [-22, 17.4, 8, 4.6], [9, 8.6, 13, 7.4], [8, 11, 9, 5.4]]) { k.body([[x - l, 0.3, 0.2], [x - l * 0.6, w * 0.8, 0.8], [x, w, 1], [x + l * 0.6, w * 0.7, 0.7], [x + l, 0.2, 0.15]], { mat: 11, ridge: 0 }); k.both(() => { k.tube([[x - l, y, 0], [x - l * 0.6, y, w * 0.82], [x, y, w * 1.02], [x + l * 0.6, y, w * 0.72], [x + l, y, 0]], 0.24, 12, 40, 5); k.slits([x - l * 0.5, y - 1.5, w * 0.7], [x + l * 0.45, y - 1.5, w * 0.68], 12, 0.9); }); }
    for (const [x, y, h, r] of [[-22, 18, 11, 1], [-25, 17.6, 7, 0.7], [-19, 17.6, 8, 0.8], [-28.5, 15, 5, 0.6], [8, 11.6, 8, 0.8], [5, 11.6, 5, 0.6], [12, 11, 5, 0.6]]) k.spire(x, y, 0, h, r);
    k.both(() => {
      for (const [x, y, h, z] of [[-22, 17.4, 7, 2], [-17, 15, 5, 4], [-26, 15, 5, 4], [-10, 12, 5, 4.6], [8, 11, 5, 2.6], [15, 9, 4, 3]]) k.spire(x, y, z, h, 0.55);
      k.blade([[46, -4.4, 2], [32, -1, 9], [8, 1, 14.6], [-16, 1.6, 16], [-40, 1.4, 11]], 3, { ...VIOLET, plates: 8, glow: 10, gTo: 0.95 }); k.blade([[24, -2, 9], [10, -4, 16], [-6, -7, 21], [-24, -11, 25]], 4.4, { ...VIOLET, plates: 5 }); k.blade([[36, -4, 5.6], [27, -7, 10], [16, -11, 13], [4, -15, 14]], 3.2, { ...VIOLET, plates: 4 });
      k.blade([[-14, 3, 13], [-24, 5, 20], [-38, 7, 25], [-49, 8, 27]], 3.4, { ...VIOLET, plates: 4 });
      k.slits([-24, -1.6, 10.6], [-6, -1.8, 11.4], 9, 3.4, 13, 1); k.slits([-3, -2, 11.6], [16, -2.2, 10.6], 14, 2.2); k.slits([18, -3, 9.4], [40, -4, 4], 13, 1.8); k.shard(-44, 6, 14, 4.6, 1.2, 0.2); k.shard(-30, -9, 20, 6, 1.6, 0.3); k.shard(-46, -6, 18, 3.6, 1, 0);
    });
  },
  // a jellyfish parasol trailing healing tendrils
  mender_bloom(k) {
    k.drum(-38, 2, 0, 3.2); k.body([[-34, 1.6, 1.4], [-20, 5, 3.4], [6, 5.6, 4], [26, 4.4, 3, -0.6], [48, 0.2, 0.2, -4]], { mat: 21 }); k.crystal(-10, 8.6, 0, 9, 3, 2, 0.05);
    const hub = [6, 11.5, 0], ribs = [[50, -4.4, 0], [40, -2, 13], [22, -2, 24], [0, -2, 31], [-20, 0, 30], [-32, 3, 19], [-36, 5, 0]];
    k.both(() => {
      for (let i = 0; i < 6; i++) { const a = ribs[i], b = ribs[i + 1], N = 18, M = 12, P = Array.from({ length: N + 1 }, (_, r) => Array.from({ length: M + 1 }, (_, j) => { const u = r / N, q = j / M, e = mix3(a, b, q), dip = 1 - 0.16 * Math.sin(Math.PI * q) * u, p = mix3(hub, e, u * dip); return [p[0], p[1] + Math.sin(Math.PI * u) * 3.2 - Math.sin(Math.PI * q) * u * 1.4 + 2.6 * u * (1 - u), p[2]]; })); k.grid(P, 11, { face: () => [0, 1, 0] }); k.grid(P.map((r) => r.map(([x, y, z]) => [x, y - 0.35, z])), 21, { face: () => [0, -1, 0] }); k.tube(P[N].filter((_, j) => j % 2 === 0), 0.3, 12, 20, 5); k.tube(P.filter((_, r) => r % 3 === 0).map((r) => add(r[0], [0, 0.15, 0])), (u) => mix(0.5, 0.28, u), 12, 24, 6); k.thorn([add(P[N][0], [0, 0.4, 0]), add(mix3(hub, a, 1.05), [0, -1.6, 0]), add(mix3(hub, a, 1.09), [0, -5, 0])], 0.9, { mat: 12 }); }
      for (let i = 0; i < 9; i++) { const x = 14 - i * 5, z = 3 + (i % 3) * 5, L = 26 + (i * 7) % 13, y = -8 - (i % 4) * 3; const pts = [[x, 0, z], [x - L * 0.25, y * 0.8, z + 3], [x - L * 0.6, y * 1.25, z + 6 + (i % 2) * 5], [x - L, y * 1.5, z + 6 + (i % 3) * 4], [x - L * 1.25, y * 1.35, z + 8]]; k.tube(pts, (u) => mix(0.55, 0.1, u), i % 2 ? 11 : 12, 34, 6); k.ball(...pts[4], 0.6, 10, 1, 10); if (i % 3 === 1) { const p = pts[2]; k.body([[p[0] - 4, 0.1, 0.1, p[1]], [p[0], 2.6, 0.9, p[1]], [p[0] + 4, 0.1, 0.1, p[1]]], { mat: 11, z: p[2] }); k.ball(p[0], p[1] + 0.9, p[2], 0.8, 13); k.slits([p[0] - 2, p[1] - 0.4, p[2] + 2], [p[0] + 2, p[1] - 0.4, p[2] + 2], 4, 0.4); } }
      k.slits([-22, -1.4, 5], [22, -1.6, 5], 20, 2.2); k.slits([-16, -3, 3.6], [10, -3, 4], 12, 2.4, 13, 0.6); k.shard(-31, 10, 14, 4, 1, 0.3); k.thorn([[30, -2, 3.6], [36, -5, 6], [45, -8, 5]], 1.2, { mat: 11, rim: 12 });
    });
    k.body([[-1, 0.1, 0.1, 13], [6, 3.4, 1, 13], [13, 0.1, 0.1, 13]], { mat: 11 }); k.spire(6, 13.6, 0, 6, 0.8); k.ball(6, 12, 0, 2.2, 10, 0.5);
  },
  // an oval reliquary around a pearl
  spire_anchor(k) {
    k.drum(-47, 0, 0, 2.6);
    k.both(() => {
      k.blade([[-46, 0, 0.6], [-34, 1.4, 15], [-8, 2.4, 24], [18, 2, 23.6], [38, 1, 14], [53, 0, 0.4]], 5.4, { ...VIOLET, plates: 8, t: 0.6, prof: (u) => 0.55 + 0.45 * Math.sin(Math.PI * clamp01(u)), glow: 10, gFrom: 0.12, gTo: 0.88 }); k.blade([[-40, 3.4, 6], [-26, 5.6, 18], [-4, 6.4, 24], [18, 5.6, 23], [36, 3.4, 13]], 2.4, { ...VIOLET, plates: 7, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u)), 0.6) + 0.02 });
      k.slits([-28, 0.4, 14.6], [-14, 0.8, 18.6], 7, 3.4, 13, 0.9); k.slits([22, 0.4, 17], [38, 0.2, 9.4], 8, 3.4, 13, 0.9);
      // cardinal towers above, below and outward
      for (const [x, z, h] of [[4, 24.6, 17], [-39, 9, 12], [43, 9, 12]]) { for (const s of [1, -1]) k.at([x, 1 * s, z], [1, 0, 0], [0, s, 0], [0, 0, 1], () => { k.spire(0, 1, 0, h, 1.7); for (const [dx, dz] of [[2.4, 0], [-2.4, 0], [0, 1.8]]) k.spire(dx, 0.6, dz, h * 0.5, 0.8); }); k.thorn([[x - 4, 1, z], [x, 1.4, z + 5], [x, 1, z + 14 * h / 17]], 2.2, { mat: 11, rim: 12, plates: 1 }); k.thorn([[x + 4, 1, z], [x, 1.4, z + 5], [x, 1, z + 14 * h / 17]], 2.2, { mat: 11, rim: 12, plates: 1 }); k.crystal(x, 3.4, z, 2.6, 1.3, 1.3); }
      for (let i = 0; i < 7; i++) k.spire(-26 + i * 9, 4.6, 21 + Math.sin(i) * 1.2, 4 + (i * 5) % 4, 0.5);
      k.thorn([[4, 1, 20], [4, 1, 15], [4, 0.6, 9.8]], 1.8, { mat: 12 }); k.tube([[4, 0.5, 13], [4, 0.6, 10.5], [4, 0.2, 8.2]], 0.32, 10, 10, 6); k.tube([[-31, 1, 9], [-16, -2.4, 7.6], [-5, 0, 3]], 0.16, 10, 24, 5); k.tube([[38, 1, 9], [24, -2.4, 7.6], [13, 0, 3]], 0.16, 10, 24, 5); k.shard(-34, 5, 26, 4, 1.1, 0.4); k.shard(30, 5, 27, 4, 1.1, -0.4); k.shard(-14, -6, 33, 3.4, 0.9, 0.1); k.shard(48, 3, 14, 3, 0.8, -0.6);
    });
    for (const x of [-46, 53]) k.crystal(x === 53 ? 48 : -42, 2.4, 0, 4, 1.8, 1.4); k.ball(4, 0.6, 0, 6.8, 20, 1, 36); k.ring([4, 0.6, 0], [0.2, 1, 0.1], 8.4, 0.2, 12, 72, 6); k.ring([4, 0.6, 0], [0.9, 0.3, 0.3], 7.8, 0.12, 10, 72, 6); for (const s of [1, -1]) k.thorn([[4 + s * 17, 0.6, 0], [4 + s * 12, 0.8, 0], [4 + s * 7.4, 0.6, 0]], 1.3, { mat: 12 });
  },
  // a needle inside a shattered halo
  broken_ring(k) {
    k.drum(-42, 0, 0, 3.2); k.body([[-37, 1.6, 1.4], [-26, 4.6, 3], [-12, 4.4, 3.2], [6, 2.8, 2.2], [28, 1.6, 1.3], [54, 0.08, 0.08]], { mat: 21 }); k.cowl([[-33, 4, 3, 0.2], [-20, 6, 4, 0.4], [-6, 4.4, 3.4, 0.4]], { sweep: 8 }); k.cowl([[-10, 4.2, 3.4, 0.3], [4, 3.6, 2.8, 0.2], [20, 2.2, 1.8, 0], [54, 0.1, 0.1, 0]], { sweep: 6 }); k.crystal(20, 1.6, 0, 18, 1.7, 1.4, -0.03); k.crystal(-20, 3.8, 0, 5, 1.8, 1.4);
    k.both(() => {
      const E = (a, r = 1) => [2 + Math.cos(a) * 33 * r, 1.4 + Math.sin(a) * 1.4, Math.sin(a) * 25 * r];
      const arc = (a, b, w, o = {}) => k.blade(Array.from({ length: 7 }, (_, i) => E(mix(a, b, i / 6))), w, { ...VIOLET, plates: o.plates || 3, t: 0.45, prof: o.prof || (() => 1), glow: o.glow, gFrom: 0.05, gTo: 0.95 });
      arc(2.62, 1.62, 3.2, { plates: 5, glow: 10, prof: (u) => 0.35 + 0.65 * smooth(u / 0.4) }); arc(1.52, 1.2, 2.3, { glow: 10, plates: 2 }); arc(1.1, 0.82, 1.9, { glow: 10, plates: 2 }); arc(0.72, 0.46, 1.6, { glow: 10, plates: 2, prof: (u) => 1 - 0.6 * u });
      k.blade([[-16, 1, 4], [-20, 2, 10], [-20, 2.6, 17], [-26, 2.4, 22]], 2.8, { ...VIOLET, plates: 3, glow: 10 }); k.blade([[-26, 0, 4], [-31, 1.4, 10], [-28, 2, 17]], 1.8, { ...VIOLET, plates: 3 }); k.blade([[6, 0.8, 3], [-4, 2.2, 7], [-18, 3, 8.4], [-32, 3, 8]], 1.7, { ...VIOLET, plates: 4 });
      k.thorn([[26, 0.4, 1.6], [24, 0.8, 5], [21, 1, 9]], 1, { mat: 12 }); k.thorn([[24, 0.4, 1.6], [28, 0.8, 4], [34, 0.6, 4.4]], 0.7, { mat: 11, rim: 12 }); k.slits([-30, 0, 4.8], [-6, 0, 4.4], 12, 1.4); k.tube([[-6, 0.4, 4], [10, 0.4, 2.6], [40, 0.2, 0.8]], 0.2, 10); k.shard(-34, 4, 13, 4, 0.9, 0.2); k.shard(-36, -4, 9, 3, 0.8, 0.1); k.tube([[-20, 2.4, 16], [-6, 2, 20], [14, 2, 23]], 0.1, 10, 24, 4);
    });
  },
  // butterfly petals on a dart body
  orchid(k) {
    k.drum(-39, 0.6, 0, 3.4); k.body([[-34, 1.6, 1.5], [-22, 4.6, 3.6], [-4, 5.4, 4.2], [14, 4.6, 3.6], [32, 2.6, 2.2, -0.8], [52, 0.1, 0.1, -3]], { mat: 21 }); k.cowl([[-30, 4, 3.4, 0.3], [-17, 5.8, 4.6, 0.4], [-4, 5.4, 4.4, 0.6]], { sweep: 8 }); k.cowl([[-8, 5, 4.2, 0.4], [8, 5.4, 4.2, 0.4], [20, 4, 3.4, 0]], { sweep: 8 }); k.cowl([[14, 4, 3.2, 0], [28, 3.4, 2.6, -0.6], [52, 0.1, 0.1, -3.1]], { sweep: 4 }); k.crystal(26, 2.2, 0, 11.5, 2.7, 2.2, -0.16);
    k.both(() => {
      const petal = (root, tip, lead, trail, o) => { k.sail([root, ...lead, tip], [[root[0] - 5, root[1], root[2]], ...trail, tip], { scallop: 0.05, ribs: 4, camber: 2.4, rib: 0.26, ...o }); };
      petal([18, 1.4, 4], [-36, 12, 39], [[18, 4, 14], [8, 8, 27], [-14, 11, 37]], [[2, 3, 11], [-12, 6, 17], [-28, 9, 28]], {}); petal([-2, -1, 4.4], [-46, -8, 26], [[-6, -2, 14], [-20, -5, 22], [-36, -7, 26]], [[-18, -1.6, 8], [-28, -3.4, 13], [-40, -6, 19]], { ribs: 3 }); petal([12, 3.6, 3], [-20, 15, 22], [[12, 7, 9], [4, 11, 16], [-8, 14, 21]], [[2, 6, 7], [-6, 9, 11], [-14, 12, 16]], { ribs: 3, mat: 13, rib: 0.24 });
      k.blade([[34, -0.6, 2.6], [22, 1.4, 6.6], [6, 2.4, 8.8], [-12, 2.2, 8]], 1.8, { ...VIOLET, plates: 3, glow: 10 }); k.thorn([[30, -2, 2.8], [36, -4, 5.6], [45, -5.4, 4.4]], 1, { mat: 11, rim: 12 }); k.slits([-22, 0, 5], [10, 0, 5.6], 14, 1.8); k.shard(-37, 7, 13, 5, 1.1, 0.2); k.shard(-33, -5, 9, 3.4, 0.9, 0.1); k.shard(-41, 13, 32, 3, 0.8, 0.5);
    });
  },
  // three-pronged raptor cross
  trisk(k) {
    keel(k, -50, 53, 3.2, { plates: 11 });
    k.both(() => {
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
  // a broad manta sail
  sabre_ray(k) {
    k.drum(-42, 1, 0, 3.4); k.body([[-37, 1.8, 1.6], [-24, 5, 3.6], [-4, 6, 4.4], [16, 5, 3.8], [34, 3, 2.4, -0.6], [53, 0.1, 0.1, -2.8]], { mat: 21 });
    k.cowl([[-33, 4.4, 3.6, 0.6], [-20, 7, 5, 0.8], [-6, 6.4, 5, 0.9]], { sweep: 10 }); k.cowl([[-10, 6, 5, 0.8], [6, 6.6, 4.8, 0.6], [22, 4.6, 3.6, 0.1]], { sweep: 10 }); k.cowl([[14, 4.8, 3.6, 0.2], [30, 3.8, 2.8, -0.4], [53, 0.1, 0.1, -2.9]], { sweep: 5 }); k.crystal(29, 2.6, 0, 11, 3, 2.3, -0.15);
    k.both(() => {
      k.sail([[34, -0.4, 3], [24, 2.4, 13], [8, 4.4, 24], [-14, 5, 34], [-44, 3.6, 42]], [[-26, 0.6, 4], [-24, 2, 12], [-22, 3, 20], [-28, 3.6, 30], [-44, 3.6, 41.6]], { ribs: 6, scallop: 0.17, camber: 3.4, thick: 0.9, rib: 0.32 }); k.sail([[20, 4, 5], [8, 7, 13], [-8, 9, 21], [-28, 9.6, 27]], [[-10, 4.6, 4], [-12, 6, 10], [-17, 7.6, 16], [-28, 9.6, 26.6]], { ribs: 4, scallop: 0.12, camber: 2 });
      k.blade([[40, -1.2, 2], [28, 1.8, 11], [12, 4.4, 22], [-10, 5.6, 33], [-38, 4.6, 41]], 1.9, { ...VIOLET, plates: 8, glow: 10, gTo: 0.8, prof: (u) => 0.5 + 0.5 * Math.sin(Math.PI * clamp01(u)) }); k.thorn([[-12, 5, 33], [-26, 7, 38], [-38, 11, 36]], 2, { mat: 11, rim: 12 }); k.thorn([[34, -2, 3], [40, -4, 6], [48, -5.4, 5]], 1.1, { mat: 11, rim: 12 });
      k.slits([-20, -1, 6], [20, -1, 6.4], 17, 2); k.slits([-16, -0.4, 11], [8, 0, 14], 9, 2, 10, 0.5); k.shard(-42, 6, 13, 5, 1.2, 0.2); k.shard(-35, 9, 9, 3.4, 0.9, 0.1); k.shard(-49, 0, 30, 6, 1.4, 0.4);
    });
  },
  // a whip-tailed duellist in crescent armour
  stingtail(k) {
    keel(k, -30, 53, 3.4, { plates: 10 }); k.blade([[-50, 0, 0], [-24, 3, 0], [4, 5, 0], [22, 3, 0]], 6.8, { plates: 11, t: 0.5, ridge: 0, skew: 0.16, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.97 + 0.02)), 1.1) });
    k.both(() => {
      k.blade([[-46, 0.6, 13], [-30, 3, 23], [-6, 5, 28.6], [14, 4.4, 27], [27, 2.4, 20]], 4, { plates: 9, teeth: 22, tooth: 1.1, skew: 0.12, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.98 + 0.01)), 0.8) }); k.blade([[-36, 3, 19], [-18, 6, 24], [2, 7, 25], [16, 5, 22]], 2, { plates: 5, mat: 15 });
      for (let i = 0; i < 6; i++) k.tube([[-4 + i * 3.4, 1, 4], [-3 + i * 3.6, 3, 12], [-14 + i * 6, 4, 25]], (u) => mix(0.5, 0.2, u), 15, 18, 6); k.blade([[10, 0.6, 4], [17, 2, 12], [10, 3.6, 19], [-8, 4, 24]], 2, { plates: 4 }); k.blade([[4, 1, 4.6], [18, 1.8, 7.2], [34, 1, 7], [48, 0, 3.6]], 1.7, { plates: 6, teeth: 14, tooth: 0.8, side: 1 });
      // tendril whips
      for (let i = 0; i < 6; i++) { const q = i / 5; k.tube([[12 + i * 2, 0.6, 5], [24 + i * 2, 2 + q * 3, 11 + q * 4], [37 + q * 6, 3 - q * 6, 14 - q * 7], [47 + q * 5, 1 + q * 2, 4 + q * 9]], (u) => mix(0.3, 0.07, u), 15, 34, 5); } k.thorn([[24, 0.6, 7], [35, 2, 9], [44, 2, 14], [46, 1, 25]], 1.3, { mat: 14 }); fan(k, 6, -44, 18, 1.2, 14, { out: 0.4, end: 0.36 }); k.slits([-26, 1.4, 5.2], [18, 1, 4], 18, 0.8, 16, 0.3);
    });
  },
  // closed leaf armour round a hidden lance
  bellflower(k) {
    keel(k, -52, 54, 3.2, { plates: 12 }); k.body([[-44, 1, 1], [-20, 8, 3.4], [6, 9, 3.6], [30, 3, 1.8], [44, 0.2, 0.2]], { mat: 2 });
    k.both(() => {
      for (let i = 0; i < 5; i++) { const x = -38 + i * 12, q = 1 - i * 0.12; k.blade([[x, 2.4 + i * 0.2, 1.6], [x + 9, 5.6 - i * 0.4, 5.6 * q], [x + 19, 4.8 - i * 0.4, 9.6 * q], [x + 33, 1.4, 10.4 * q]], 4.8 * q, { plates: 4, t: 0.32, skew: 0.16, prof: (u) => Math.pow(Math.sin(Math.PI * clamp01(u * 0.93 + 0.06)), 0.7) + 0.01, rimR: 0.05 }); }
      for (let i = 0; i < 7; i++) { const x = -44 + i * 7.4, L = 21 - Math.abs(i - 2.4) * 1.4; k.blade([[x, 0.8, 3 + i * 0.7], [x + 3, 2.4, 9 + i * 0.6], [x + L * 0.5, 3, 15 + i * 0.4 - Math.max(0, i - 4) * 2], [x + L * 1.25, 1, 18.6 - Math.max(0, i - 3) * 2.4]], 1.9, { plates: 3, mat: i % 2 ? 15 : 14 }); }
      for (let i = 0; i < 5; i++) k.thorn([[-40 + i * 12, -1, 5], [-34 + i * 12, -2.6, 13], [-20 + i * 12, -2, 17 - i * 1.6]], 1); k.tube([[-10, 0.6, 8], [16, 1, 7], [40, 0.4, 2.4]], 0.24, 15); k.slits([-32, 1.4, 1.9], [28, 1.4, 1.9], 26, 0.8, 16, 0.3); k.thorn([[26, 0.6, 2.4], [36, 1, 4.6], [47, 0.4, 3.6]], 0.7, { mat: 14 });
    });
  },
  // three parallel lances
  sun_lance(k) {
    keel(k, -50, 53, 3.6, { plates: 13 }); k.blade([[-24, 2.6, 0], [0, 4.6, 0], [24, 3, 0], [50, 0.6, 0]], 2.4, { plates: 9, ridge: 0, teeth: 24, tooth: 1.2, side: 1, skew: 0.12 }); k.blade([[-24, 2.6, 0], [0, 4.6, 0], [24, 3, 0], [50, 0.6, 0]], 2.4, { plates: 9, ridge: 0, teeth: 24, tooth: 1.2, skew: 0.12 });
    k.both(() => {
      k.blade([[-32, 1, 14], [-14, 2.6, 15.4], [14, 2.6, 15], [51, 0.4, 12]], 3.6, { plates: 11, teeth: 40, tooth: 1.5, skew: 0.12, prof: SCYTHE, t: 0.5 }); k.blade([[-28, 3, 14.4], [-8, 5, 15.6], [14, 3.8, 15]], 1.9, { plates: 5 });
      k.blade([[-47, 0.4, 1], [-40, 3, 9], [-26, 4.6, 18], [-8, 3, 24]], 2, { plates: 5 }); k.blade([[-44, 0.2, 1.4], [-34, 1.8, 8], [-26, 2.4, 12], [-16, 2, 14]], 2, { plates: 4 }); fan(k, 6, -46, 14, 1, 24, { k0: 0.8, k1: 0.9 });
      for (const x of [-24, -10, 4]) { k.blade([[x - 6, 1, 2.6], [x, 2.6, 7], [x + 6, 2, 13]], 1.2, { plates: 2 }); k.blade([[x + 7, 1, 2.6], [x, 1.8, 7.6], [x - 5, 2, 13]], 1.2, { plates: 2, mat: 15 }); } lattice(k, 5, -22, 12, 2.6, () => 12.4); for (const z of [6, 9.4]) { k.beam([-20, 0.4, z], [10, 0.4, z], 0.9, 0.9, 2); k.slits([-18, 1, z], [8, 1, z], 15, 0.4, 16, 0.32); }
    });
  },
  // twin barbed lances on a slim dart
  needlefish(k) {
    keel(k, -50, 30, 2.8, { plates: 9 });
    k.both(() => {
      k.blade([[14, 0.4, 7.4], [22, 1.4, 7.6], [34, 1, 7], [54, 0, 5]], 1.8, { plates: 8, teeth: 20, tooth: 1.3, side: 1, skew: 0.12 }); k.blade([[14, 0.4, 7.4], [22, 1.4, 7.6], [34, 1, 7], [54, 0, 5]], 1.5, { plates: 1, teeth: 16, tooth: 1.1 }); k.tube([[-14, 0.8, 3], [0, 2, 6], [16, 1.4, 7.4]], 0.6, 15, 24, 6); k.tube([[2, 0.4, 2], [10, 1, 4], [20, 1, 7.4]], 0.3, 15, 20, 5); k.tube([[-6, 0.4, 3], [6, 1, 4.6], [17, 1, 7.4]], 0.24, 15, 20, 5);
      k.blade([[-34, 0.8, 3], [-28, 2.8, 9], [-16, 4, 14], [10, 2, 16]], 2.4, { plates: 6, skew: 0.12 }); k.blade([[-26, 1, 3.4], [-16, 3, 7], [-6, 3.4, 9], [8, 2, 9]], 2, { plates: 5 }); k.blade([[-42, 0.4, 2], [-36, 2, 10], [-26, 3, 16], [-10, 2, 19.6]], 1.4, { plates: 3, mat: 15 }); fan(k, 6, -44, 18, 1.4, 19, { k0: 0.7, k1: 0.85 }); lattice(k, 4, -22, 2, 1.8, () => 7.6, 0.17); k.thorn([[-12, 1, 3], [-2, 2.6, 8], [14, 1, 12]], 0.7, { mat: 14 });
    });
  },
  // a crest of black and bronze spears
  shroud(k) {
    keel(k, -52, 54, 3.4, { plates: 12 }); k.body([[-44, 1, 1], [-22, 11, 2.4], [-2, 12, 2.4], [16, 6, 2], [26, 0.3, 0.3]], { mat: 21 });
    k.both(() => {
      const spear = [[4.6, 46, 2.6], [9, 26, 2.8], [13.4, 51, 2.4], [18, 24, 2.6], [22, 38, 2.2], [25.6, 14, 2]];
      spear.forEach(([z, x, y], i) => { k.blade([[-44 + i * 3, 0.6, 1.4 + i * 0.7], [-32 + i * 3, 3.4, z * 0.62], [-12 + i, y + 2, z], [x * 0.5, y + 0.6, z * 1.03], [x, 0.6, z * 0.98]], 2 - i * 0.1, { plates: 9, mat: i % 2 ? 15 : 14, teeth: 14, tooth: 0.9, skew: 0.12, side: i % 2 ? 1 : -1 }); if (i < 4) { k.blade([[-22 + i * 3, -0.6, z - 2.2], [x * 0.25, -0.2, z - 2.2], [x * 0.72, -0.4, z - 2.2]], 1.1, { mat: 2, plates: 5 }); k.slits([-16 + i * 3, 0.3, z - 2.2], [x * 0.5, 0.3, z - 2.2], 13, 0.3, 16, 0.32); } });
      for (let i = 0; i < 9; i++) k.thorn([[-48 + i * 3.4, 0.6, 1 + i * 1.4], [-43 + i * 3.8, 3.4, 9 + i * 1.7], [-28 + i * 4.4, 4, 19 + i * 1], [-8 + i * 3.4, 2, 24 + i * 0.5]], 1.1, { mat: i % 2 ? 14 : 15 }); for (let i = 0; i < 5; i++) k.blade([[-40 + i * 5, 3, 2 + i * 2], [-28 + i * 5, 6.4, 6 + i * 2.6], [-10 + i * 4, 6, 9 + i * 2.8]], 1.9, { plates: 4, mat: i % 2 ? 15 : 14 });
          });
  },
  // an open cage of bronze arches
  phase_leaper(k) {
    keel(k, -52, 54, 3, { plates: 12 });
    k.both(() => {
      const E = (h, y) => [[-46, 0.4, 1.4], [-36, y * 0.5, h * 0.62], [-14, y, h], [16, y * 0.9, h * 0.94], [38, y * 0.4, h * 0.56], [51, 0, h * 0.2]];
      k.blade(E(26, 6), 1.9, { plates: 9, mat: 15, teeth: 26, tooth: 0.8, side: -1, skew: 0.1, prof: SCYTHE }); k.blade(E(22, 8.6), 2, { plates: 9, mat: 14, rim: 15, skew: 0.12, prof: SCYTHE, teeth: 26, tooth: 0.8 }); k.blade(E(17, 4), 1.2, { plates: 7, mat: 15, prof: SCYTHE }); k.blade([[-10, 0.6, 2.6], [2, 2, 8], [20, 2.4, 10.4], [40, 1, 7]], 1, { plates: 5, mat: 15 });
      for (let i = 0; i < 8; i++) { const a = -28 + i * 8.6, z = (x) => 21 * Math.sqrt(Math.max(0.05, 1 - Math.pow((x + 2) / 50, 2))); k.tube([[a, 0.4, 2], [a + 4, 2, z(a) * 0.5], [a + 9, 4.4, z(a + 9)]], 0.32, 15, 16, 5); k.tube([[a + 9, 0.4, 2], [a + 5, 2, z(a) * 0.5], [a, 4.4, z(a)]], 0.26, 15, 16, 5); }
      fan(k, 9, -48, 24, 1.2, 26, { k0: 0.6, k1: 0.9, mat: 15 }); k.thorn([[34, 0.6, 2], [42, 1, 4], [51, 0.5, 3]], 0.6, { mat: 14 }); k.blade([[-36, 2, 3], [-24, 5, 9], [-8, 6, 11]], 2, { plates: 4 });
    });
  },
  // a snare: scythe arms round a suspended point
  gravity_snare(k) {
    keel(k, -50, 12, 3, { plates: 8 }); k.blade([[10, 0, 0], [22, 1.6, 0], [32, 1.8, 0], [54, 0, 0]], 2.6, { plates: 6, ridge: 0, t: 0.6 }); k.ring([18, 0.6, 0], [1, 0, 0], 2.4, 0.3, 14, 36, 6); k.ball(14, 0.6, 0, 1.6, 16); k.plume([12, 0.6, 0], [-1, 0, 0], 0.9, 10, 16);
    k.both(() => {
      k.blade([[-32, 0.8, 5], [-24, 4, 15], [-5, 6, 23.6], [20, 5, 23], [42, 2, 15], [54, 0.4, 9]], 4.4, { plates: 11, teeth: 40, tooth: 1.4, skew: 0.12, prof: SCYTHE }); k.blade([[-26, 4, 11], [-14, 7, 18], [4, 7.6, 22]], 2.4, { plates: 4 }); k.blade([[-38, 0.4, 2], [-28, 2.4, 8], [-16, 3, 12], [-4, 2.4, 13]], 2, { plates: 4 }); k.blade([[-46, 0.4, 1], [-39, 2.4, 10], [-27, 4, 19], [-10, 3, 25.6]], 1.4, { plates: 3, mat: 15 }); fan(k, 8, -46, 22, 1.2, 22, { k0: 0.7, k1: 0.95 });
      // the diamond of tension lines
      for (const q of [0, 0.7]) { k.tube([[-8, 1, 2 + q], [2, 1.6, 7 + q], [14, 4, 21]], 0.28, 15, 24, 5); k.tube([[14, 4, 21], [22, 1.6, 8 + q], [34, 1, 1.6 + q]], 0.28, 15, 24, 5); } k.tube([[-20, 1, 2], [-6, 1.6, 9], [6, 4, 21]], 0.22, 15); k.tube([[8, 4, 21], [18, 1, 9], [24, 0.8, 2]], 0.18, 15); k.tube([[24, 0.6, 1], [32, 1, 4], [44, 0.6, 3.6]], 0.3, 15); k.tube([[14, 0.6, 1.6], [14.4, 2, 10], [14, 4, 20]], 0.13, 16, 20, 5); lattice(k, 4, -26, -6, 1.8, (x) => 15 + (x + 26) * 0.2, 0.2); k.thorn([[24, 0.8, 1.8], [29, 1.4, 4.6], [37, 0.8, 5.2]], 0.7, { mat: 14 });
    });
  },
};
}
