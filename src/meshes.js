// ============================================================================
// Procedural meshes. Vertex = position, normal, material. Forward is +X, up is +Y.
// Materials: 0 hull, 1 player accent, 2 engine glow, 3 dark metal, 4 glow trim, 5 glass, 6 rock
// Every model is built twice: in detail for close views and lean for distant ones.
// ============================================================================
function builder(detail = true, tiny = 0) {
  const out = [], engines = [];
  const tri = (a, b, c, mat) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) out.push(p[0], p[1], p[2], nx, ny, nz, mat);
  };
  const quad = (a, b, c, d, mat) => { tri(a, b, c, mat); tri(a, c, d, mat); };
  const lean = (n) => (detail ? n : Math.max(4, n >> 1));

  // hull lofted through cross-sections [x, halfWidth, halfHeight, yOffset], tail to nose
  const loft = (sections, sides, mat, opt = {}) => {
    const { cx = 0, cy = 0, cz = 0, power = 1, turn = 0.5 } = opt;
    const n = lean(sides);
    const list = detail || sections.length <= 3 ? sections : [sections[0], sections[sections.length >> 1], sections[sections.length - 1]];
    const ring = ([x, w, h, y = 0]) => {
      const r = [];
      for (let i = 0; i < n; i++) {
        const a = ((i + turn) / n) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        r.push([cx + x, cy + y + Math.sign(s) * Math.abs(s) ** power * h, cz + Math.sign(c) * Math.abs(c) ** power * w]);
      }
      return r;
    };
    const rings = list.map(ring);
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        quad(rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j], mat);
      }
    }
    for (let i = 1; i < n - 1; i++) {
      tri(rings[0][0], rings[0][i], rings[0][i + 1], mat);
      const e = rings[rings.length - 1];
      tri(e[0], e[i + 1], e[i], mat);
    }
  };

  // flat plate: outline [x, z], extruded in y
  const plate = (pts, y, t, mat, dihedral = 0) => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts = pts.slice().reverse();
    const at = (p, dy) => [p[0], y + dy + Math.abs(p[1]) * dihedral, p[1]];
    for (let i = 1; i < pts.length - 1; i++) {
      tri(at(pts[0], t / 2), at(pts[i + 1], t / 2), at(pts[i], t / 2), mat);
      tri(at(pts[0], -t / 2), at(pts[i], -t / 2), at(pts[i + 1], -t / 2), mat);
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      quad(at(a, -t / 2), at(a, t / 2), at(b, t / 2), at(b, -t / 2), mat);
    }
  };
  const wings = (pts, y, t, mat, dihedral) => {
    plate(pts, y, t, mat, dihedral);
    plate(pts.map(([x, z]) => [x, -z]), y, t, mat, dihedral);
  };
  const solid = (x, y, z, sx, sy, sz, mat) => {
    const c = [];
    for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) c.push([x + dx * sx, y + dy * sy, z + dz * sz]);
    quad(c[4], c[6], c[7], c[5], mat); quad(c[0], c[1], c[3], c[2], mat);
    quad(c[2], c[3], c[7], c[6], mat); quad(c[0], c[4], c[5], c[1], mat);
    quad(c[1], c[5], c[7], c[3], mat); quad(c[0], c[2], c[6], c[4], mat);
  };
  // parts too small to see from afar are left out of the lean model
  const box = (x, y, z, sx, sy, sz, mat) => { if (detail || Math.max(sx, sy, sz) > tiny) solid(x, y, z, sx, sy, sz, mat); };
  // solid of revolution around the vertical axis: profile is [radius, y] from bottom to top
  const lathe = (profile, mat, opt = {}) => {
    const { x = 0, z = 0, n = 16 } = opt;
    const sides = lean(n);
    const p = (i, k) => {
      const a = (i / sides) * Math.PI * 2;
      return [x + Math.cos(a) * profile[k][0], profile[k][1], z + Math.sin(a) * profile[k][0]];
    };
    const last = profile.length - 1;
    for (let i = 0; i < sides; i++) {
      for (let k = 0; k < last; k++) quad(p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k), mat);
      tri([x, profile[last][1], z], p(i + 1, last), p(i, last), mat);
      tri([x, profile[0][1], z], p(i, 0), p(i + 1, 0), mat);
    }
  };
  // ring of radius R and thickness r, flat (axis y) or upright around the ship (axis x)
  const torus = (x, y, z, R, r, mat, n = 32, axis = 'y') => {
    const steps = detail ? n : Math.max(6, n >> 2), tube = detail ? 6 : 4;
    const p = (u, v) => {
      const a = (u / steps) * Math.PI * 2, b = (v / tube) * Math.PI * 2;
      const ring = R + r * Math.cos(b), h = r * Math.sin(b);
      return axis === 'y' ? [x + ring * Math.cos(a), y + h, z + ring * Math.sin(a)] : [x + h, y + ring * Math.sin(a), z + ring * Math.cos(a)];
    };
    for (let u = 0; u < steps; u++) for (let v = 0; v < tube; v++) {
      if (axis === 'y') quad(p(u, v), p(u, v + 1), p(u + 1, v + 1), p(u + 1, v), mat);
      else quad(p(u, v), p(u + 1, v), p(u + 1, v + 1), p(u, v + 1), mat);
    }
  };
  // engine nozzle: dark shell with a glowing disc at the back
  const nozzle = (x, y, z, r, len) => {
    engines.push([x, y, z, r]);
    if (!detail) return solid(x + len / 2, y, z, len, r * 1.6, r * 1.6, 3), solid(x - 0.02, y, z, 0.05, r * 1.3, r * 1.3, 2);
    loft([[0, r, r], [len * 0.3, r * 1.08, r * 1.08], [len, r * 0.75, r * 0.75]], 10, 3, { cx: x, cy: y, cz: z });
    loft([[-0.06, r * 0.72, r * 0.72], [0.04, r * 0.72, r * 0.72]], 10, 2, { cx: x, cy: y, cz: z });
  };
  const turret = (x, y, z, s, barrels = 2) => {
    if (!detail) return solid(x, y, z, s * 1.1, s * 0.5, s * 1.1, 3);
    loft([[-0.55 * s, 0.6 * s, 0.24 * s], [0.45 * s, 0.45 * s, 0.24 * s]], 8, 3, { cx: x, cy: y, cz: z });
    for (let i = 0; i < barrels; i++) {
      const k = (i - (barrels - 1) / 2) * 0.42 * s;
      solid(x + 0.95 * s, y + 0.05 * s, z + k, 1.3 * s, 0.13 * s, 0.13 * s, 3);
    }
    solid(x - 0.1 * s, y + 0.3 * s, z, 0.4 * s, 0.14 * s, 0.4 * s, 1);
  };
  // thin spike from a to b
  const spike = (a, b, r, mat) => {
    const base = [[a[0] + r, a[1], a[2]], [a[0], a[1] + r, a[2]], [a[0] - r, a[1], a[2]], [a[0], a[1] - r * 0.4, a[2] - r]];
    let mx = 0, my = 0, mz = 0;
    for (const p of base) mx += p[0] / 4, my += p[1] / 4, mz += p[2] / 4;
    for (let i = 0; i < 4; i++) {
      let p = base[i], q = base[(i + 1) % 4];
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = b[0] - p[0], vy = b[1] - p[1], vz = b[2] - p[2];
      const inward = (uy * vz - uz * vy) * (p[0] - mx) + (uz * vx - ux * vz) * (p[1] - my) + (ux * vy - uy * vx) * (p[2] - mz) < 0;
      if (inward) [p, q] = [q, p];
      tri(p, q, b, mat);
    }
  };
  // surface clutter: small raised boxes scattered over a rectangle
  const greeble = (seed, x0, x1, z0, z1, y, count, size) => {
    if (!detail) return;
    const r = makeRng(seed);
    for (let i = 0; i < count; i++) {
      const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      const w = size * (0.4 + r()), h = size * (0.2 + r() * 0.6), d = size * (0.3 + r() * 0.8);
      solid(x, y + h / 2, z, w, h, d, r() < 0.6 ? 3 : r() < 0.85 ? 0 : 1);
    }
  };
  // detail for close views only, so big battles seen from afar cost no more
  const fine = (draw) => { if (detail) draw(); };
  const antenna = (x, y, z, h) => { if (detail) { solid(x, y + h / 2, z, 0.08, h, 0.08, 3); solid(x, y + h, z, 0.2, 0.12, 0.2, 4); } };
  // faceted armour: sections [x, halfWidth, top, bottom, y], tail to nose, with a sharp side edge
  const armor = (sections, mat, opt = {}) => {
    const { cx = 0, cy = 0, cz = 0 } = opt;
    const list = detail || sections.length <= 3 ? sections : [sections[0], sections[sections.length >> 1], sections[sections.length - 1]];
    const rings = list.map(([x0, w, up, down, y0 = 0]) => {
      const x = cx + x0, y = cy + y0;
      return [[x, y + up, cz + w * 0.22], [x, y + up * 0.42, cz + w * 0.7], [x, y, cz + w], [x, y - down, cz + w * 0.5],
        [x, y - down, cz - w * 0.5], [x, y, cz - w], [x, y + up * 0.42, cz - w * 0.7], [x, y + up, cz - w * 0.22]].reverse();
    });
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; quad(rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j], mat); }
    }
    for (let i = 1; i < 7; i++) {
      tri(rings[0][0], rings[0][i], rings[0][i + 1], mat);
      const e = rings[rings.length - 1];
      tri(e[0], e[i + 1], e[i], mat);
    }
  };
  // a plate ground to a sharp edge all round, thickest in the middle
  const blade = (pts, y, t, mat, dihedral = 0) => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts = pts.slice().reverse();
    let mx = 0, mz = 0;
    for (const p of pts) mx += p[0], mz += p[1];
    mx /= pts.length; mz /= pts.length;
    const at = (p, dy) => [p[0], y + dy + Math.abs(p[1]) * dihedral, p[1]];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      tri(at([mx, mz], t / 2), at(b, 0), at(a, 0), mat);
      tri(at([mx, mz], -t / 2), at(a, 0), at(b, 0), mat);
    }
  };
  const blades = (pts, y, t, mat, dihedral) => {
    blade(pts, y, t, mat, dihedral);
    blade(pts.map(([x, z]) => [x, -z]), y, t, mat, dihedral);
  };
  // an upright blade: outline [x, y], standing at z and leaning outwards as it rises
  const fin = (pts, z, t, mat, tilt = 0) => {
    let area = 0;
    for (let i = 0; i < pts.length; i++) area += pts[i][0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * pts[i][1];
    if (area < 0) pts = pts.slice().reverse();
    let mx = 0, my = 0;
    for (const p of pts) mx += p[0], my += p[1];
    mx /= pts.length; my /= pts.length;
    const at = (p, dz) => [p[0], p[1], z + p[1] * tilt + dz];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      tri(at([mx, my], t / 2), at(a, 0), at(b, 0), mat);
      tri(at([mx, my], -t / 2), at(b, 0), at(a, 0), mat);
    }
  };
  // a long barrel with a muzzle brake and a hot tip; (x, y, z) is the muzzle
  const gun = (x, y, z, len, r) => {
    box(x - len * 0.55, y, z, len * 0.9, r * 1.1, r * 1.1, 3);
    box(x - len * 0.85, y, z, len * 0.3, r * 2.2, r * 2, 3);
    box(x - len * 0.09, y, z, len * 0.14, r * 1.8, r * 1.8, 3);
    box(x, y, z, len * 0.04, r * 0.8, r * 0.8, 4);
  };
  // draw something, then stretch what was drawn
  const stretched = (sx, sy, sz, dy, draw) => {
    const from = out.length, first = engines.length;
    draw();
    for (let i = from; i < out.length; i += 7) {
      out[i] *= sx; out[i + 1] = out[i + 1] * sy + dy; out[i + 2] *= sz;
      const nx = out[i + 3] / sx, ny = out[i + 4] / sy, nz = out[i + 5] / sz, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      out[i + 3] = nx / l; out[i + 4] = ny / l; out[i + 5] = nz / l;
    }
    for (let i = first; i < engines.length; i++) {
      const e = engines[i];
      e[0] *= sx; e[1] = e[1] * sy + dy; e[2] *= sz; e[3] *= Math.min(sy, sz);
    }
  };
  // draw something, then move every point of it through `map` (normals are worked out again)
  const shaped = (map, grow, draw) => {
    const from = out.length, first = engines.length;
    draw();
    for (let i = from; i < out.length; i += 21) {
      const p = [0, 7, 14].map((o) => map([out[i + o], out[i + o + 1], out[i + o + 2]]));
      const [a, b, c] = p;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      // a squashed-flat triangle has no direction of its own: let it face up rather than carry nothing
      const flat = l < 1e-9;
      for (let k = 0; k < 3; k++) {
        const o = i + k * 7;
        out[o] = p[k][0]; out[o + 1] = p[k][1]; out[o + 2] = p[k][2];
        out[o + 3] = flat ? 0 : nx / l; out[o + 4] = flat ? 1 : ny / l; out[o + 5] = flat ? 0 : nz / l;
      }
    }
    for (let i = first; i < engines.length; i++) {
      const e = engines[i], p = map([e[0], e[1], e[2]]);
      e[0] = p[0]; e[1] = p[1]; e[2] = p[2]; e[3] *= grow;
    }
  };
  return { detail, out, engines, shaped, tri, quad, loft, plate, wings, box, lathe, torus, nozzle, turret, spike, greeble, antenna, fine, armor, blade, blades, fin, gun, stretched, done: () => new Float32Array(out) };
}


// a square beam between two points
const strut = (m, a, b, t, mat = 3) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  // two directions square to the strut
  let ux = -dz, uy = 0, uz = dx;
  if (ux * ux + uz * uz < 1e-9) ux = 1, uz = 0;
  const ul = Math.sqrt(ux * ux + uz * uz);
  ux *= t / ul; uz *= t / ul;
  let vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx;
  const vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
  vx *= t / vl; vy *= t / vl; vz *= t / vl;
  const ring = ([x, y, z]) => [[x + ux, y + uy, z + uz], [x + vx, y + vy, z + vz], [x - ux, y - uy, z - uz], [x - vx, y - vy, z - vz]];
  const p = ring(a), q = ring(b);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(p[i], q[i], q[j], p[j], mat); }
};
// a row of lit ports along x
const ports = (m, x0, x1, y, z, n, s) => { for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, s * 1.6, s, s * 0.5, 4); };
// a ribbed heat exchanger
const ribs = (m, x0, x1, y, z, h, w, n) => {
  m.box((x0 + x1) / 2, y, z, x1 - x0, h * 0.6, w * 0.8, 3);
  for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y + h * 0.2, z, ((x1 - x0) / n) * 0.45, h, w, i % 4 === 3 ? 4 : 0);
};

// a collar of armour round an engine mouth
const collar = (m, x, y, z, r, mat = 3) => m.torus(x, y, z, r * 1.12, r * 0.13, mat, 16, 'x');
// radiator vanes: thin dark slats along x
const vents = (m, x0, x1, y, z, w, n) => { for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, ((x1 - x0) / n) * 0.5, w * 0.12, w, 3); };

// filled by the fleets
const MODELS = {};

// pieces the ship builder bolts together, drawn about 2 units in radius: nose near x 2.6, tail near -2
const PARTS = {
  hull_needle(m) { m.armor([[-1.9, 0.36, 0.32, 0.24], [-0.8, 0.6, 0.48, 0.32], [0.8, 0.34, 0.3, 0.22], [2.9, 0.01, 0.01, 0.01, -0.08]], 0); },
  hull_blade(m) {
    m.blade([[3.0, 0], [0.6, 0.95], [-2.0, 1.15], [-2.3, 0], [-2.0, -1.15], [0.6, -0.95]], 0, 0.75, 0);
    m.armor([[-1.7, 0.4, 0.34, 0.05, 0.1], [0.2, 0.34, 0.34, 0.05, 0.1], [1.7, 0.03, 0.03, 0.02, 0.08]], 0);
  },
  hull_slab(m) {
    m.armor([[-2.1, 0.75, 0.45, 0.45], [-1.0, 0.9, 0.55, 0.5], [1.2, 0.8, 0.5, 0.45], [2.4, 0.4, 0.22, 0.2]], 0);
    m.blade([[1.6, -0.85], [2.8, -0.6], [2.5, 0], [2.8, 0.6], [1.6, 0.85]], -0.08, 0.6, 3);
  },
  hull_hexframe(m) { m.loft([[-1.8, 0.45, 0.45], [-1, 0.95, 0.65], [0, 0.45, 0.4], [1, 0.8, 0.5], [2.6, 0.03, 0.03]], 6, 0); },
  hull_saucer(m) {
    m.lathe([[0.3, -0.45], [1.35, -0.14], [1.55, 0], [1.1, 0.2], [0.4, 0.45]], 0, { n: 8 });
    m.armor([[0.6, 0.5, 0.2, 0.2], [1.8, 0.3, 0.16, 0.14], [2.8, 0.02, 0.02, 0.02]], 0);
    for (const z of [1, -1]) m.spike([0.8, 0, z * 1.1], [2.2, 0, z * 1.5], 0.2, 3);
  },
  hull_dagger(m) {
    m.armor([[-1.9, 0.3, 0.4, 0.2], [-1.2, 0.95, 0.42, 0.25], [0, 0.42, 0.36, 0.22], [3.2, 0.01, 0.01, 0.01, -0.1]], 0);
    m.blades([[0.2, 0.35], [-1.7, 1.3], [-1.4, 0.35]], -0.05, 0.2, 0);
  },
  hull_hammerhead(m) {
    m.armor([[-1.9, 0.55, 0.45, 0.35], [-0.6, 0.45, 0.36, 0.28], [1.4, 0.3, 0.26, 0.2], [2.2, 0.3, 0.2, 0.18]], 0);
    m.blade([[1.6, -1.6], [2.7, -1.0], [2.9, 0], [2.7, 1.0], [1.6, 1.6], [1.9, 0]], 0, 0.6, 0);
  },
  hull_manta(m) {
    m.blade([[2.4, 0], [1.5, 0.7], [-0.3, 2.3], [-1.1, 2.0], [-1.0, 1.0], [-2.2, 0.55], [-2.2, -0.55], [-1.0, -1.0], [-1.1, -2.0], [-0.3, -2.3], [1.5, -0.7]], 0, 0.75, 0);
    m.armor([[-1.9, 0.35, 0.36, 0.1], [0.4, 0.4, 0.45, 0.1], [2.0, 0.04, 0.04, 0.02]], 0);
  },
  hull_catamaran(m) {
    for (const z of [0.75, -0.75]) m.armor([[-2.0, 0.34, 0.36, 0.3], [0, 0.42, 0.4, 0.32], [2.9, 0.02, 0.02, 0.02]], 0, { cz: z });
    for (const x of [-1.2, 0.3]) m.box(x, 0, 0, 0.55, 0.3, 1.3, 3);
    m.armor([[-1.2, 0.3, 0.34, 0.1], [0.6, 0.26, 0.3, 0.1], [1.4, 0.04, 0.04, 0.02]], 0);
  },
  hull_reaper(m) {
    m.armor([[-2.0, 0.6, 0.5, 0.4], [-1.0, 0.85, 0.6, 0.45], [0.6, 0.4, 0.34, 0.26], [2.0, 0.18, 0.16, 0.12]], 0);
    m.blades([[0.8, 0.3], [2.0, 1.5], [3.6, 0.9], [2.5, 1.15], [1.8, 0.7]], -0.05, 0.3, 0);
    for (let i = 0; i < 4; i++) m.spike([-1.6 + i * 0.6, 0.45, 0], [-2.3 + i * 0.6, 1.25 - i * 0.12, 0], 0.16, 3);
  },
  cockpit(m) {
    m.armor([[-0.3, 0.2, 0.1, 0.02, 0.44], [0.4, 0.25, 0.24, 0.02, 0.44], [1.3, 0.04, 0.03, 0.01, 0.28]], 5);
    m.box(0.55, 0.69, 0, 0.45, 0.04, 0.07, 4);
  },
  wings_swept(m) {
    m.blades([[0.6, 0.4], [-0.9, 2.5], [-1.9, 2.6], [-1.4, 1.5], [-1.3, 0.4]], 0, 0.22, 0);
    m.blades([[-0.6, 1.5], [-0.95, 2.4], [-1.55, 2.45]], 0.05, 0.12, 1);
  },
  wings_forward(m) {
    m.blades([[-0.2, 0.4], [0.3, 1.4], [2.2, 2.3], [0, 2.2], [-1.7, 1.2], [-1.4, 0.4]], 0, 0.22, 0);
    m.blades([[0.8, 1.75], [2.1, 2.25], [0.4, 2.15]], 0.05, 0.12, 1);
  },
  wings_delta(m) {
    m.blades([[1.6, 0.3], [-1.9, 2.3], [-1.7, 1.2], [-2.0, 0.4]], -0.05, 0.3, 0);
    m.blades([[-0.2, 1.2], [-1.7, 2.1], [-1.4, 1.2]], 0.04, 0.12, 1);
  },
  wings_ring(m) {
    m.torus(-0.4, 0, 0, 1.95, 0.16, 3, 8, 'x');
    m.torus(-0.25, 0, 0, 1.95, 0.05, 4, 8, 'x');
    for (const z of [1, -1]) {
      m.box(-0.4, 0, z * 1.15, 0.34, 0.14, 1.6, 3);
      m.spike([-0.4, 0, z * 1.95], [1.4, 0, z * 2.2], 0.2, 0);
      m.spike([-0.4, 1.95 * z, 0], [-1.8, z * 2.7, 0], 0.18, 1);
    }
  },
  wings_spikes(m) {
    for (const z of [1, -1]) for (let i = 0; i < 4; i++) m.spike([0 - i * 0.5, 0.05, z * 0.55], [-1.0 - i * 0.6, 0.3 + i * 0.25, z * (2.5 - i * 0.28)], 0.2, i % 2 ? 1 : 3);
  },
  wings_sails(m) {
    for (const z of [1, -1]) {
      m.blade([[-0.2, z * 0.7], [-0.9, z * 2.0], [-0.8, z * 2.9], [-1.6, z * 2.3], [-2.4, z * 2.7], [-1.8, z * 0.7]], 0.4, 0.14, 0);
      m.box(-1.2, 0.2, z * 0.8, 0.2, 0.5, 0.2, 3);
      m.spike([-0.9, 0.4, z * 2.0], [0.4, 0.4, z * 3.0], 0.12, 1);
    }
  },
  wings_talons(m) {
    m.blades([[-0.2, 0.4], [-0.6, 1.7], [0.6, 2.6], [2.4, 2.0], [0.9, 3.1], [-1.4, 2.6], [-1.6, 0.4]], -0.05, 0.26, 0, -0.05);
    m.blades([[1.0, 2.6], [2.3, 2.05], [1.0, 2.95]], 0.0, 0.12, 1, -0.05);
  },
  wings_scythe(m) {
    m.blades([[-0.5, 0.5], [0.2, 2.0], [2.9, 2.5], [0.4, 3.0], [-1.3, 2.4], [-1.5, 0.5]], -0.15, 0.3, 0, -0.1);
    m.blades([[0.9, 2.3], [2.8, 2.5], [0.7, 2.8]], -0.1, 0.14, 1, -0.1);
  },
  wings_bat(m) {
    m.blades([[0.5, 0.4], [1.0, 2.9], [-0.2, 2.0], [-0.5, 3.3], [-1.2, 2.1], [-2.3, 2.9], [-2.0, 1.5], [-1.5, 0.4]], 0.05, 0.18, 0, 0.14);
    for (const z of [1, -1]) m.spike([0.5, 0.2, z * 0.5], [1.05, 0.45, z * 3.0], 0.12, 1);
  },
  prow_ram(m) {
    m.blade([[1.6, -1.1], [2.9, -0.9], [3.6, 0], [2.9, 0.9], [1.6, 1.1]], -0.1, 0.65, 3);
    for (const z of [-0.6, 0, 0.6]) m.spike([3.0 - Math.abs(z) * 0.3, -0.1, z], [4.2 - Math.abs(z) * 0.4, -0.1, z * 1.1], 0.18, 1);
  },
  prow_mandibles(m) {
    for (const z of [1, -1]) {
      m.blade([[0.9, z * 0.45], [2.4, z * 1.25], [3.9, z * 0.3], [2.6, z * 0.6]], -0.12, 0.45, 0);
      for (let i = 0; i < 2; i++) m.spike([2.3 + i * 0.6, -0.12, z * (0.62 - i * 0.08)], [2.5 + i * 0.6, -0.12, z * 0.1], 0.1, 1);
    }
  },
  prow_lance(m) {
    m.gun(4.4, -0.1, 0, 3.0, 0.14);
    for (const z of [0.26, -0.26]) m.box(2.6, -0.1, z, 1.2, 0.08, 0.08, 4);
  },
  prow_trident(m) {
    m.spike([1.8, 0, 0], [4.3, 0, 0], 0.22, 3);
    for (const z of [1, -1]) {
      m.spike([1.4, 0, z * 0.6], [3.6, 0, z * 0.95], 0.18, 1);
      m.box(1.6, 0, z * 0.4, 0.3, 0.16, 0.7, 3);
    }
  },
  prow_cannons(m) {
    for (const z of [1, -1]) {
      m.box(0.9, -0.15, z * 0.95, 1.2, 0.34, 0.34, 3);
      m.gun(3.4, -0.15, z * 0.95, 2.2, 0.11);
    }
  },
  fins_dorsal(m) {
    m.fin([[-0.2, 0.35], [-2.3, 1.8], [-1.7, 0.35]], 0, 0.16, 0);
    m.fin([[-1.0, 0.9], [-2.2, 1.7], [-1.65, 0.8]], 0, 0.2, 1);
  },
  fins_twin(m) {
    for (const z of [1, -1]) {
      m.fin([[-0.6, 0.3], [-2.5, 1.5], [-2.0, 0.3]], z * 0.45, 0.14, 0, z * 0.45);
      m.fin([[-1.4, 0.85], [-2.4, 1.45], [-2.0, 0.75]], z * 0.45, 0.18, 1, z * 0.45);
    }
  },
  fins_crown(m) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 2.2;
      m.spike([-1.1, 0.4, 0], [-2.0 - Math.cos(a) * 0.4, 2.1 - Math.abs(a) * 0.7, Math.sin(a) * 1.8], 0.22, i % 2 ? 1 : 3);
    }
  },
  fins_keel(m) {
    m.fin([[0.6, -0.3], [-1.9, -1.5], [-1.6, -0.3]], 0, 0.18, 0);
    m.fin([[-0.8, -0.8], [-1.85, -1.4], [-1.55, -0.7]], 0, 0.22, 1);
  },
  spikes1(m) { for (const z of [1, -1]) m.spike([0.4, 0.2, z * 0.5], [-0.5, 1.0, z * 1.2], 0.18, 3); },
  spikes2(m) { for (const z of [1, -1]) { m.spike([0.4, 0.2, z * 0.5], [-0.5, 1.0, z * 1.2], 0.18, 3); m.spike([-0.5, 0.2, z * 0.6], [-1.5, 1.15, z * 1.45], 0.2, 3); } },
  spikes3(m) {
    for (const z of [1, -1]) {
      m.spike([0.4, 0.2, z * 0.5], [-0.5, 1.0, z * 1.2], 0.18, 3); m.spike([-0.5, 0.2, z * 0.6], [-1.5, 1.15, z * 1.45], 0.2, 3);
      m.spike([1.2, 0, z * 0.45], [2.4, 0.2, z * 1.1], 0.16, 1); m.spike([-1.4, -0.1, z * 0.6], [-2.6, -0.5, z * 1.7], 0.2, 1);
    }
  },
  plates1(m) { for (const z of [1, -1]) m.blade([[0.9, z * 0.45], [0.2, z * 0.95], [-1.0, z * 0.9], [-0.9, z * 0.45]], 0.3, 0.2, 0); },
  plates2(m) {
    for (const z of [1, -1]) {
      m.blade([[0.9, z * 0.45], [0.2, z * 0.95], [-1.0, z * 0.9], [-0.9, z * 0.45]], 0.3, 0.2, 0);
      m.blade([[-0.6, z * 0.5], [-1.2, z * 1.25], [-2.3, z * 1.1], [-2.0, z * 0.5]], 0.18, 0.28, 0);
    }
  },
  plates3(m) {
    for (const z of [1, -1]) {
      m.blade([[0.9, z * 0.45], [0.2, z * 0.95], [-1.0, z * 0.9], [-0.9, z * 0.45]], 0.3, 0.2, 0);
      m.blade([[-0.6, z * 0.5], [-1.2, z * 1.25], [-2.3, z * 1.1], [-2.0, z * 0.5]], 0.18, 0.28, 0);
      m.blade([[2.0, z * 0.25], [1.2, z * 0.8], [0.3, z * 0.7], [0.6, z * 0.3]], 0.14, 0.2, 1);
    }
  },
  trim(m) {
    for (const z of [1, -1]) {
      m.box(-0.7, 0.42, z * 0.38, 1.7, 0.04, 0.06, 4);
      m.box(1.5, 0.22, z * 0.16, 0.6, 0.04, 0.05, 4);
    }
  },
};

// more shapes for the ship builder
Object.assign(PARTS, {
  hull_reactor(m) {
    m.loft([[-2.5,.44,.42],[-1.6,.68,.66],[-.9,.42,.4],[.9,.42,.4],[1.6,.7,.52],[3,.08,.08]],10,0);
    for (const x of [-.8,0,.8]) {
      m.torus(x,0,0,1.05,.13,3,24,'x');
      m.torus(x,0,0,.91,.04,4,24,'x');
      for (const z of [-.7,.7]) m.box(x,0,z,.14,.16,.7,1);
    }
  },
  hull_carrier(m) {
    m.armor([[-2.4,1.05,.34,.35],[-1,1.28,.46,.4],[1.4,1.2,.35,.32],[2.6,.85,.18,.22]],0);
    for (const side of [-1,1]) {
      m.box(0,.34,side*.9,4.5,.22,.58,3);
      m.box(0,.46,side*.9,4.35,.025,.055,4);
      for (let i=0;i<5;i++) m.box(-1.8+i*.8,.46,side*1.09,.32,.03,.08,1);
    }
  },
  hull_fork(m) {
    m.armor([[-2.35,.63,.48,.35],[-1,1.08,.46,.4],[.7,.55,.22,.26]],3);
    for (const z of [-.78,.78]) {
      m.loft([[-1.6,.28,.33],[.1,.48,.45],[2.4,.26,.24],[3.35,.055,.08]],6,0,{cz:z});
      m.spike([.2,.46,z],[2.85,.14,z],.12,1);
      m.box(.9,0,z*.48,2.2,.07,.06,4);
    }
  },
  wings_halo(m) {
    for (const z of [-1.7,1.7]) {
      m.box(-.45,0,z/2,.5,.2,1.7,3);
      m.torus(-.45,0,z,1.02,.17,0,28);
      m.torus(-.45,.08,z,.86,.05,4,28);
      m.box(-.45,0,z,.45,.38,.45,1);
    }
  },
  wings_feather(m) {
    for (let i=0;i<5;i++) {
      const x=.9-i*.43, span=2.95-i*.29;
      m.blades([[x,.22],[x-.7,span],[x-1.4,span+.12],[x-.5,.22]],.2-i*.08,.12,i===1?1:0,.13);
    }
  },
  wings_outrigger(m) {
    m.blades([[1.3,.25],[.4,2.3],[-.3,2.3],[.15,.25]],.06,.2,0);
    m.blades([[-1,.25],[-.3,2.3],[-.8,2.3],[-2,.25]],-.08,.18,3);
    for (const z of [-2.3,2.3]) {
      m.loft([[-1.8,.18,.2],[-.6,.26,.26],[1.6,.03,.04]],6,1,{cz:z});
      m.nozzle(-1.8,0,z,.16,.32);
    }
  },
  prow_shield(m) {
    m.armor([[1.45,.4,.22,.2],[2.5,1.4,.72,.65],[2.86,1.3,.58,.53],[3.2,.18,.24,.2]],0);
    m.box(2.62,.65,0,.18,.1,1.9,1);
    m.box(3.05,0,0,.07,.09,1.38,4);
  },
  prow_harpoon(m) {
    m.spike([1,0,0],[4.35,0,0],.25,3);
    m.blades([[4.4,0],[3.17,.84],[3.55,.13],[2.7,.01]],0,.22,1);
  },
  fins_forked(m) {
    for (const z of [-.32,.32]) {
      m.fin([[-2,.1],[-2.8,1.45],[-2.25,1.3],[-.8,.08]],z,.15,0,z);
      m.fin([[-2.8,1.45],[-2.25,1.3],[-2.5,1.8]],z,.12,1,z);
    }
  },
  fins_sail(m) {
    m.fin([[-2,.2],[-1.5,1.6],[-.9,1.85],[.6,.22]],0,.16,0);
    m.fin([[-1.5,1.6],[-.9,1.85],[-.25,1.16]],0,.18,1);
  },
  tower_beacon(m) {
    m.box(-.6,.75,0,.24,1,.25,3);
    m.torus(-.6,1.36,0,.55,.085,0,20,'x');
    m.torus(-.6,1.36,0,.42,.04,4,20,'x');
    m.box(-.6,1.36,0,.18,.18,.18,4);
  },
  tower_observatory(m) {
    m.lathe([[.52,.32],[.38,.78],[.68,.98],[.66,1.12],[.26,1.35]],0,{x:-.55,n:10});
    m.torus(-.55,1.05,0,.67,.06,5,20);
    m.spike([-.55,1.3,0],[-.55,1.95,0],.075,1);
  },
  hull_spindle(m) {
    m.loft([[-2.4, 0.12, 0.12], [-1.4, 0.55, 0.55], [0.2, 0.3, 0.3], [1.6, 0.42, 0.42], [3.4, 0.02, 0.02]], 8, 0);
    m.torus(0.4, 0, 0, 0.6, 0.08, 3, 16, 'x');
  },
  hull_wedge(m) {
    m.armor([[-2.0, 1.4, 0.42, 0.3], [-0.6, 0.95, 0.36, 0.26], [1.2, 0.5, 0.26, 0.2], [3.0, 0.03, 0.04, 0.03]], 0);
    m.armor([[-1.6, 0.5, 0.5, 0.02, 0.2], [0.2, 0.3, 0.4, 0.02, 0.2], [1.2, 0.03, 0.03, 0.01, 0.12]], 3);
  },
  hull_orb(m) {
    m.lathe([[0.2, -0.95], [0.75, -0.7], [1.05, -0.2], [1.05, 0.2], [0.75, 0.7], [0.2, 0.95]], 0, { n: 12 });
    m.torus(0, 0, 0, 1.2, 0.1, 3, 24);
    m.armor([[0.7, 0.35, 0.25, 0.25], [2.4, 0.03, 0.03, 0.03]], 0);
    m.armor([[-2.0, 0.45, 0.35, 0.3], [-0.7, 0.45, 0.35, 0.3]], 3);
  },
  hull_twinboom(m) {
    m.armor([[-1.0, 0.5, 0.4, 0.3], [0.6, 0.55, 0.45, 0.3], [2.4, 0.03, 0.03, 0.02]], 0);
    for (const z of [1.05, -1.05]) {
      m.armor([[-2.6, 0.2, 0.24, 0.2], [-0.4, 0.3, 0.3, 0.24], [1.0, 0.03, 0.03, 0.02]], 0, { cz: z });
      m.box(-0.5, 0, z / 2, 0.5, 0.16, 1.0, 3);
    }
  },
  hull_barge(m) {
    m.armor([[-2.2, 0.7, 0.3, 0.55], [2.0, 0.7, 0.3, 0.55], [2.7, 0.45, 0.2, 0.3]], 0);
    for (let i = 0; i < 4; i++) m.box(-1.6 + i * 1.0, 0.4, 0, 0.72, 0.34, 1.05, i % 2 ? 1 : 3);
  },
  wings_stub(m) {
    m.blades([[0.5, 0.4], [0.1, 1.4], [-1.1, 1.4], [-1.5, 0.4]], 0, 0.3, 0);
    m.blades([[0.1, 1.15], [0.0, 1.4], [-1.1, 1.4], [-1.05, 1.15]], 0.04, 0.16, 1);
  },
  wings_xwing(m) {
    for (const up of [1, -1]) for (const side of [1, -1]) {
      m.spike([-1.0, 0.1 * up, 0.4 * side], [-1.2, 1.5 * up, 1.9 * side], 0.24, 0);
      m.spike([-0.4, 0.8 * up, 1.1 * side], [-1.9, 1.5 * up, 1.9 * side], 0.14, 0);
      m.gun(0.2, 1.5 * up, 1.9 * side, 1.5, 0.08);
    }
  },
  wings_canard(m) {
    m.blades([[1.9, 0.3], [1.1, 1.3], [0.7, 1.3], [0.9, 0.3]], 0.05, 0.14, 0);
    m.blades([[-0.7, 0.4], [-1.6, 2.2], [-2.2, 2.2], [-1.9, 0.4]], 0, 0.22, 0);
    m.blades([[-1.55, 1.9], [-1.65, 2.2], [-2.2, 2.2], [-2.1, 1.9]], 0.04, 0.14, 1);
  },
  wings_fans(m) {
    for (let i = 0; i < 3; i++) m.blades([[0.3 - i * 0.6, 0.4], [-0.2 - i * 0.8, 2.6 - i * 0.45], [-0.6 - i * 0.8, 2.5 - i * 0.45], [-0.2 - i * 0.6, 0.4]], 0.1 - i * 0.12, 0.14, i === 1 ? 1 : 0);
  },
  wings_booms(m) {
    for (const z of [1, -1]) {
      m.box(-0.5, 0, z * 1.1, 0.4, 0.14, 1.6, 3);
      m.armor([[-1.8, 0.2, 0.2, 0.2], [0.4, 0.26, 0.26, 0.24], [1.6, 0.03, 0.03, 0.02]], 0, { cz: z * 2.0 });
      m.box(-0.4, 0.27, z * 2.0, 1.1, 0.04, 0.1, 1);
      m.gun(2.4, -0.1, z * 2.0, 1.4, 0.08);
    }
  },
  tower_bridge(m) {
    m.armor([[-1.3, 0.35, 0.4, 0.02], [-0.5, 0.3, 0.45, 0.02], [0.1, 0.12, 0.15, 0.02]], 0, { cy: 0.4 });
    m.box(-0.35, 0.78, 0, 0.3, 0.1, 0.5, 5);
  },
  tower_spire(m) {
    m.spike([-0.6, 0.3, 0], [-1.1, 2.0, 0], 0.3, 0);
    m.spike([-0.2, 0.3, 0], [-0.4, 1.2, 0], 0.18, 3);
    m.box(-1.1, 2.0, 0, 0.12, 0.12, 0.12, 4);
  },
  tower_dome(m) {
    m.lathe([[0.62, 0.35], [0.58, 0.55], [0.4, 0.82], [0.1, 0.95]], 5, { x: -0.5, n: 12 });
    m.torus(-0.5, 0.5, 0, 0.66, 0.07, 3, 20);
  },
  tower_array(m) {
    for (const z of [-0.45, 0, 0.45]) {
      m.box(-0.8, 0.75, z, 0.08, 0.8, 0.08, 3);
      m.box(-0.8, 1.15, z, 0.3, 0.08, 0.2, 4);
    }
    m.box(-0.8, 0.95, 0, 0.1, 0.06, 1.0, 3);
  },
});

// add-on parts that show a ship's upgrade tier; sized for a radius of 2
const KITS = {
  kit1(m) {
    for (const z of [-0.62, 0.62]) { m.box(-0.2, 0.05, z, 1.5, 0.28, 0.14, 1); m.box(0.3, 0.22, z, 0.5, 0.05, 0.1, 4); }
  },
  kit2(m) {
    for (const z of [-0.85, 0.85]) { m.box(-1, 0.22, z, 1.2, 0.26, 0.26, 3); m.nozzle(-1.85, 0.22, z, 0.14, 0.4); }
  },
  kit3(m) {
    m.plate([[0, 0], [-1.3, 0.09], [-1.3, -0.09]], 0.95, 0.04, 4);
    m.spike([-0.6, 0.35, 0], [-1.4, 1.15, 0], 0.14, 1);
    m.box(-1.4, 1.2, 0, 0.2, 0.14, 0.14, 4);
    for (const z of [-1.2, 1.2]) m.box(-0.8, 0.02, z, 1.1, 0.07, 0.07, 4);
  },
};

// run a model function and return { data, engines }
function buildModel(fn, detail, radius = 4) {
  const m = builder(detail, radius * 0.16);
  fn(m);
  const data = m.done();
  let extent = 0;
  if (fn.draftHull) for (let i=0;i<data.length;i+=7)
    extent = Math.max(extent, Math.abs(data[i]), Math.abs(data[i+2]));
  const k = extent ? radius / extent : 1;
  if (k !== 1) {
    for (let i=0;i<data.length;i+=7) { data[i]*=k; data[i+1]*=k; data[i+2]*=k; }
    for (const engine of m.engines) for (let i=0;i<4;i++) engine[i]*=k;
  }
  return { data, engines: m.engines };
}

// lumpy rock, radius 1
function rockMesh(seed, depth = 3) {
  const rnd = makeRng(seed);
  const m = builder();
  const t = (1 + Math.sqrt(5)) / 2;
  const base = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const bumps = Array.from({ length: 11 }, () => ({ d: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], a: rnd() * 0.95 - 0.38, k: 3 + rnd() * 6 }));
  const cache = new Map();
  const squash = [1 + rnd() * 0.35, 0.7 + rnd() * 0.3, 1];
  const shape = (p) => {
    const l = Math.hypot(...p), n = p.map((v) => v / l);
    const key = n.map((v) => v.toFixed(4)).join();
    let v = cache.get(key);
    if (!v) {
      let r = 1;
      for (const b of bumps) {
        const bl = Math.hypot(...b.d) || 1;
        r += b.a * Math.max(0, (n[0] * b.d[0] + n[1] * b.d[1] + n[2] * b.d[2]) / bl) ** b.k;
      }
      r *= 0.9 + rnd() * 0.2;
      cache.set(key, (v = n.map((x, i) => x * r * squash[i])));
    }
    return v;
  };
  const unit = (p) => { const l = Math.hypot(...p); return p.map((v) => (v / l) * 1.902); };
  const mid = (p, q) => unit([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]);
  const split = (a, b, c, d) => {
    if (!d) return m.tri(shape(a), shape(b), shape(c), 6);
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    split(a, ab, ca, d - 1); split(ab, b, bc, d - 1); split(ca, bc, c, d - 1); split(ab, bc, ca, d - 1);
  };
  for (const [a, b, c] of faces) split(base[a], base[b], base[c], depth);
  return m.done();
}

// unit sphere for shield ripples
function sphereMesh() {
  const out = [], U = 20, V = 12;
  const p = (u, v) => {
    const a = (u / U) * Math.PI * 2, b = (v / V) * Math.PI;
    return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
  };
  for (let u = 0; u < U; u++) {
    for (let v = 0; v < V; v++) {
      for (const q of [p(u, v), p(u + 1, v), p(u + 1, v + 1), p(u, v), p(u + 1, v + 1), p(u, v + 1)]) out.push(...q);
    }
  }
  return new Float32Array(out);
}
