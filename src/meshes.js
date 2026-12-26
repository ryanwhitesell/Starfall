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

// shapes shared by several hulls
const slit = (m, x, y, z, len, wide = 0.08) => m.box(x, y, z, len, 0.05, wide, 4);
const barb = (m, x, y, z, dx, dy, dz, r, mat = 3) => m.spike([x, y, z], [x + dx, y + dy, z + dz], r, mat);

// the Corsairs' yard kit: lattice booms, barrel engines, tanks, rocket racks, lit decks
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
// an open girder along x
const truss = (m, x0, x1, y, z, h, w, bays, t) => {
  for (const dy of [-h, h]) for (const dz of [-w, w]) strut(m, [x0, y + dy, z + dz], [x1, y + dy, z + dz], t);
  const step = (x1 - x0) / bays;
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * step, b = a + step, s = i % 2 ? 1 : -1;
    for (const dz of [-w, w]) strut(m, [a, y - h * s, z + dz], [b, y + h * s, z + dz], t * 0.7);
    strut(m, [a, y + h, z - w * s], [b, y + h, z + w * s], t * 0.7);
  }
};
// a tank or barrel lying along x, with domed ends
const tank = (m, x0, x1, y, z, r, mat) => {
  const e = Math.min((x1 - x0) * 0.22, r * 0.7);
  m.loft([[x0, r * 0.55, r * 0.55], [x0 + e, r, r], [x1 - e, r, r], [x1, r * 0.55, r * 0.55]], 10, mat, { cy: y, cz: z });
};
// a heavy engine barrel: banded casing, intake collar and nozzle; x is the exhaust end
const pod = (m, x, y, z, r, len) => {
  tank(m, x + len * 0.12, x + len, y, z, r, 0);
  for (const k of [0.3, 0.72]) m.loft([[x + len * k, r * 1.09, r * 1.09], [x + len * (k + 0.08), r * 1.09, r * 1.09]], 10, 3, { cy: y, cz: z });
  m.loft([[x + len * 0.93, r * 0.82, r * 0.82], [x + len * 1.1, r * 0.66, r * 0.66]], 10, 3, { cy: y, cz: z });
  m.nozzle(x, y, z, r * 0.82, len * 0.2);
};
// a cluster of rocket tubes facing forward
const rack = (m, x, y, z, s, cols = 3, rows = 2) => {
  m.box(x, y, z, s * 3.2, s * rows * 1.15, s * cols * 1.15, 0);
  m.box(x - s * 0.5, y, z, s * 0.7, s * rows * 1.3, s * cols * 1.3, 3);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const dz = (i - (cols - 1) / 2) * s, dy = (j - (rows - 1) / 2) * s;
    m.box(x + s * 1.75, y + dy, z + dz, s * 0.45, s * 0.7, s * 0.7, 3);
    m.box(x + s * 2.0, y + dy, z + dz, s * 0.12, s * 0.4, s * 0.4, 4);
  }
};
// a row of lit ports along x
const ports = (m, x0, x1, y, z, n, s) => { for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, s * 1.6, s, s * 0.5, 4); };
// hazard striping in the owner's colour, running across the deck
const hazard = (m, x, y, z0, z1, n, len) => { for (let i = 0; i < n; i++) m.box(x, y, z0 + ((z1 - z0) * (i + 0.5)) / n, len, len * 0.3, (Math.abs(z1 - z0) / n) * 0.62, i % 2 ? 3 : 1); };
// a ribbed heat exchanger
const ribs = (m, x0, x1, y, z, h, w, n) => {
  m.box((x0 + x1) / 2, y, z, x1 - x0, h * 0.6, w * 0.8, 3);
  for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y + h * 0.2, z, ((x1 - x0) / n) * 0.45, h, w, i % 4 === 3 ? 4 : 0);
};

// a collar of armour round an engine mouth
const collar = (m, x, y, z, r, mat = 3) => m.torus(x, y, z, r * 1.12, r * 0.13, mat, 16, 'x');
// overlapping back plates, shrinking towards the tail end of the row
const scales = (m, x0, x1, y, w, h, n, mat = 0) => {
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * step, k = 0.7 + (0.3 * i) / n;
    m.armor([[x, w * k, h * k, 0.02], [x + step * 0.9, w * k * 0.55, h * k * 0.45, 0.02]], i % 3 === 2 ? 3 : mat, { cy: y });
  }
};
// a glowing egg sac
const sac = (m, x, y, z, r) => m.lathe([[r * 0.2, y - r], [r, y - r * 0.2], [r * 0.7, y + r * 0.6], [r * 0.1, y + r]], 4, { x, z, n: 6 });
// radiator vanes: thin dark slats along x
const vents = (m, x0, x1, y, z, w, n) => { for (let i = 0; i < n; i++) m.box(x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, ((x1 - x0) / n) * 0.5, w * 0.12, w, 3); };

const MODELS = {
  // ------------------------------------------------ Lumen Concord: raptors. Chisel prows, blade wings, cold slits
  sparrow(m) {
    m.armor([[-1.7, 0.42, 0.26, 0.22], [-0.7, 0.6, 0.42, 0.26], [0.5, 0.4, 0.3, 0.2], [1.9, 0.18, 0.13, 0.1], [3.1, 0.01, 0.01, 0.01, -0.08]], 0);
    m.armor([[-0.2, 0.2, 0.1, 0.02, 0.34], [0.5, 0.24, 0.2, 0.02, 0.34], [1.4, 0.03, 0.02, 0.01, 0.2]], 5);
    // forward-swept talons
    m.blades([[0.2, 0.4], [-0.5, 1.3], [2.0, 2.15], [-0.6, 2.05], [-1.7, 1.25], [-1.45, 0.4]], -0.02, 0.2, 0, -0.05);
    m.blades([[0.55, 1.5], [1.85, 2.1], [0.2, 1.98]], 0.01, 0.1, 1, -0.05);
    for (const z of [1, -1]) {
      m.gun(1.9, -0.1, z * 0.88, 1.9, 0.07);
      m.fin([[-0.7, 0.2], [-2.3, 1.15], [-1.95, 0.2]], z * 0.34, 0.1, 0, z * 0.45);
      slit(m, -0.9, 0.34, z * 0.34, 1.0, 0.07);
      slit(m, 0.5, 0.06, z * 1.4, 0.7, 0.05);
      m.nozzle(-1.95, 0, z * 0.34, 0.25, 0.75);
    }
    slit(m, 1.55, 0.18, 0, 0.7, 0.05);
    m.fine(() => {
      for (const z of [1, -1]) {
        vents(m, -1.35, -0.55, 0.43, z * 0.3, 0.2, 3);
        m.box(-1.45, -0.02, z * 1.3, 0.5, 0.09, 0.09, 4);
        collar(m, -1.95, 0, z * 0.34, 0.25);
      }
    });
  },
  halberd(m) {
    m.armor([[-2.6, 0.65, 0.4, 0.3], [-1.1, 0.95, 0.62, 0.4], [0.7, 0.62, 0.46, 0.3], [2.3, 0.34, 0.22, 0.2], [3.5, 0.02, 0.02, 0.02, -0.05]], 0);
    m.armor([[0.3, 0.26, 0.16, 0.02, 0.5], [1.2, 0.3, 0.22, 0.02, 0.5], [2.1, 0.04, 0.02, 0.01, 0.3]], 5);
    for (const z of [1, -1]) {
      // twin engine lances joined by a cleaver wing
      m.armor([[-2.7, 0.3, 0.3, 0.3], [-0.8, 0.42, 0.42, 0.36], [1.6, 0.24, 0.24, 0.22], [2.9, 0.01, 0.01, 0.01]], 0, { cz: z * 1.9 });
      m.nozzle(-3.0, 0, z * 1.9, 0.3, 0.65);
      slit(m, -0.3, 0.44, z * 1.9, 1.7, 0.09);
      m.fin([[-1.4, 0.3], [-3.3, 1.5], [-2.7, 0.3]], z * 1.9, 0.12, 1, z * 0.25);
      m.gun(2.2, -0.2, z * 1.9, 1.6, 0.08);
      m.nozzle(-2.8, 0.05, z * 0.45, 0.26, 0.5);
      barb(m, 0.6, 0, z * 0.7, 1.8, -0.1, z * 0.1, 0.16, 1);
    }
    m.blades([[0.9, 0.6], [-0.2, 1.9], [-0.9, 3.4], [-2.6, 3.0], [-1.7, 1.7], [-1.9, 0.6]], -0.08, 0.2, 0);
    // the torpedo slung underneath
    m.armor([[-1.6, 0.28, 0.24, 0.24], [1.0, 0.32, 0.28, 0.28], [2.1, 0.02, 0.02, 0.02]], 3, { cy: -0.75 });
    m.box(-0.2, -0.5, 0, 1.3, 0.3, 0.14, 3);
    m.box(1.0, -0.75, 0, 0.14, 0.62, 0.62, 4);
    m.greeble(5, -2.0, -0.3, -0.5, 0.5, 0.5, 10, 0.2);
    m.fine(() => {
      for (const z of [1, -1]) {
        vents(m, -2.1, -0.9, 0.7, z * 0.55, 0.3, 4);
        ports(m, -2.2, 0.8, 0.02, z * 2.32, 7, 0.09);
        collar(m, -3.0, 0, z * 1.9, 0.3);
        m.box(-1.9, 0.05, z * 3.25, 0.7, 0.1, 0.1, 4);
      }
    });
  },
  sentinel(m) {
    m.armor([[-4.2, 1.25, 0.7, 0.55], [-2.2, 1.7, 1.05, 0.75], [0.8, 1.25, 0.9, 0.62], [3.0, 0.75, 0.48, 0.4], [5.2, 0.04, 0.04, 0.04, -0.15]], 0);
    m.armor([[-2.0, 0.55, 0.3, 0.02, 0.98], [-0.4, 0.62, 0.45, 0.02, 0.98], [1.0, 0.1, 0.06, 0.02, 0.8]], 5);
    for (const z of [1, -1]) {
      m.armor([[-4.0, 0.45, 0.55, 0.45], [-1.0, 0.68, 0.72, 0.55], [2.2, 0.34, 0.32, 0.3], [4.0, 0.02, 0.02, 0.02]], 0, { cz: z * 2.75 });
      m.blade([[0.6, z * 1.2], [-1.0, z * 2.6], [-2.6, z * 2.6], [-2.4, z * 1.2]], -0.05, 0.4, 3);
      m.blade([[1.2, z * 3.1], [-1.4, z * 3.5], [-3.6, z * 4.5], [-3.0, z * 3.0]], -0.15, 0.24, 1);
      m.fin([[-2.0, 0.55], [-4.9, 2.3], [-3.9, 0.55]], z * 2.75, 0.18, 0, z * 0.22);
      m.gun(4.7, -0.2, z * 2.75, 2.4, 0.14);
      slit(m, -0.9, 0.73, z * 2.75, 3.0, 0.12);
      slit(m, 1.9, 0.55, z * 0.55, 1.1, 0.1);
      barb(m, 2.0, -0.1, z * 1.0, 2.0, -0.2, z * 0.55, 0.3);
      m.nozzle(-4.55, 0, z * 2.75, 0.45, 0.8);
      m.nozzle(-4.75, 0, z * 0.55, 0.42, 0.8);
    }
    m.turret(0.9, 1.2, 1.1, 0.9);
    m.turret(-1.3, 1.3, -1.1, 0.9);
    m.antenna(-3.0, 0.9, 0, 1.4);
    m.greeble(7, -3.4, 0.2, -0.9, 0.9, 0.95, 18, 0.26);
    m.fine(() => {
      for (const z of [1, -1]) {
        ports(m, -3.2, 1.2, -0.05, z * 3.42, 10, 0.13);
        ports(m, -2.8, 0.4, 0.36, z * 1.6, 8, 0.1);
        vents(m, -3.4, -1.6, 0.6, z * 2.75, 0.55, 5);
        collar(m, -4.55, 0, z * 2.75, 0.45);
        collar(m, -4.75, 0, z * 0.55, 0.42);
        m.box(3.4, 0.3, z * 2.75, 1.2, 0.16, 0.3, 3);
      }
      scales(m, -3.9, -2.2, 1.05, 0.7, 0.34, 3);
    });
  },
  resolve(m) {
    // a spear: split prow round a spinal lance
    m.armor([[-9.4, 2.6, 1.3, 1.0], [-6.5, 3.4, 1.9, 1.4], [-1, 2.6, 1.6, 1.2], [3.5, 1.9, 1.15, 0.9], [6.0, 1.3, 0.8, 0.6]], 0);
    for (const z of [1, -1]) {
      m.armor([[3.0, 0.85, 0.75, 0.6], [7.0, 0.66, 0.55, 0.45], [12.6, 0.02, 0.02, 0.02, -0.3]], 0, { cz: z * 1.35 });
      slit(m, 7.0, 0.62, z * 1.35, 3.4, 0.14);
      // cleaver wings with lit edges
      m.blade([[1.5, z * 2.2], [-2.0, z * 4.0], [-4.6, z * 7.4], [-9.6, z * 6.8], [-7.8, z * 4.2], [-8.4, z * 2.4]], -0.3, 0.8, 0);
      m.blade([[-2.6, z * 4.6], [-4.5, z * 7.2], [-7.4, z * 7.0], [-5.2, z * 5.0]], 0.02, 0.36, 1);
      m.armor([[-9.6, 0.6, 0.65, 0.5], [-5.8, 0.85, 0.9, 0.7], [-1.6, 0.05, 0.05, 0.05]], 0, { cz: z * 6.6, cy: -0.1 });
      m.gun(0.6, -0.1, z * 6.6, 3.6, 0.2);
      m.fin([[-5.2, 1.4], [-10.6, 4.8], [-8.8, 1.4]], z * 1.8, 0.3, 0, z * 0.3);
      for (let i = 0; i < 5; i++) barb(m, -5.4 + i * 1.7, 0.2, z * (3.1 - i * 0.28), 1.5, 0.5, z * 0.9, 0.26, i % 2 ? 3 : 0);
      for (let i = 0; i < 6; i++) m.box(-5.0 + i * 1.3, -0.15, z * (2.95 - i * 0.2), 0.7, 0.12, 0.2, 4);
      m.nozzle(-10.8, 0, z * 1.9, 1.15, 1.5);
      m.nozzle(-10.4, -0.1, z * 6.6, 0.55, 1.0);
    }
    m.gun(9.6, 0.7, 0, 6.2, 0.24);
    // raked bridge
    m.armor([[-6.6, 1.3, 0.7, 0.02, 1.8], [-3.4, 1.25, 1.25, 0.02, 1.8], [0.6, 0.5, 0.3, 0.02, 1.55], [3.2, 0.05, 0.05, 0.02, 1.2]], 0);
    m.box(-2.3, 2.72, 0, 1.4, 0.22, 1.2, 4);
    m.nozzle(-11.2, 0.9, 0, 0.8, 1.6);
    m.turret(1.5, 2.0, 1.9, 1.1);
    m.turret(-4.4, 2.1, -1.9, 1.1);
    m.antenna(-6.0, 2.4, 0, 2.2);
    m.greeble(11, -8.6, -5.6, -1.8, 1.8, 1.55, 34, 0.55);
    m.greeble(12, 1.4, 4.6, -0.9, 0.9, 1.2, 14, 0.4);
    m.fine(() => {
      for (const z of [1, -1]) {
        ports(m, -8.0, 2.0, 0.35, z * 3.1, 22, 0.19);
        ports(m, 4.0, 9.0, -0.2, z * 2.02, 10, 0.15);
        vents(m, -8.6, -5.0, 1.75, z * 2.3, 1.0, 7);
        collar(m, -10.8, 0, z * 1.9, 1.15);
        collar(m, -10.4, -0.1, z * 6.6, 0.55);
        for (let i = 0; i < 4; i++) m.box(-4.6 - i * 1.1, 0.2 + i * 0.02, z * (5.0 + i * 0.45), 0.55, 0.12, 0.55, 3);
      }
      scales(m, -2.6, 3.4, 1.35, 1.0, 0.55, 5);
      collar(m, -11.2, 0.9, 0, 0.8);
      ports(m, -5.6, -1.0, 2.5, 1.12, 9, 0.17);
      ports(m, -5.6, -1.0, 2.5, -1.12, 9, 0.17);
    });
  },
  dawnbringer(m) {
    m.armor([[-21, 4.6, 2.6, 2.2], [-15, 6.4, 3.6, 3.0], [-6, 4.0, 2.8, 2.2], [4, 4.6, 3.0, 2.4], [12, 2.8, 2.0, 1.6], [18, 1.4, 1.0, 0.8]], 0);
    for (const z of [1, -1]) {
      // the two jaws of the sun lance
      m.armor([[8, 1.5, 1.4, 1.1], [17, 1.1, 0.9, 0.8], [27, 0.02, 0.02, 0.02, -0.4]], 0, { cz: z * 2.9 });
      for (let i = 0; i < 5; i++) barb(m, 12 + i * 2.6, 0, z * (3.9 - i * 0.28), 2.2, 0, z * (1.1 - i * 0.12), 0.5);
      slit(m, 17, 1.1, z * 2.9, 9, 0.3);
      // flank armour, lit hangar mouths
      m.armor([[-14, 1.9, 1.7, 1.6], [-8, 2.9, 2.4, 2.0], [3, 2.2, 1.9, 1.5], [11, 0.05, 0.05, 0.05]], 0, { cz: z * 8.6, cy: -0.6 });
      m.box(-3.5, -1.1, z * 11.2, 8.4, 0.7, 0.3, 4);
      m.box(-3.5, -1.1, z * 11.0, 9.4, 1.6, 0.3, 3);
      m.box(-7, -0.4, z * 5.4, 3, 1.2, 4, 3);
      m.box(1, -0.4, z * 5.4, 2.4, 1, 4, 3);
      m.blade([[-8, z * 10], [-14, z * 13], [-24, z * 17], [-20, z * 9]], -0.5, 1.2, 0);
      m.blade([[-14, z * 12], [-23, z * 16.4], [-19.5, z * 12]], 0.0, 0.5, 1);
      m.gun(-8, -0.5, z * 13.4, 8, 0.45);
      m.fin([[-11, 2.4], [-24.5, 11], [-19, 2.4]], z * 3.6, 0.7, 0, z * 0.3);
      m.fin([[-13.5, 3.5], [-22.5, 9.2], [-19, 3.5]], z * 3.9, 0.2, 1, z * 0.3);
      for (let i = 0; i < 9; i++) m.box(-13 + i * 2.4, 0.15, z * (6.2 - Math.abs(i - 2) * 0.22), 1.2, 0.18, 0.3, 4);
      m.nozzle(-23, 0, z * 3.1, 2.0, 2.6);
      m.nozzle(-15.4, -0.6, z * 8.6, 1.2, 2.0);
    }
    m.gun(21, 1.2, 0, 15, 0.55);
    m.nozzle(-23.4, 2.4, 0, 1.4, 2.6);
    // fortress bridge
    m.armor([[-15, 2.4, 1.6, 0.05, 3.2], [-9, 2.8, 2.8, 0.05, 3.2], [-3, 1.2, 1.0, 0.05, 2.8], [3, 0.05, 0.05, 0.05, 2.4]], 0);
    m.box(-7.6, 5.55, 0, 2.6, 0.45, 2.6, 4);
    m.antenna(-12.5, 4.6, 0.9, 4.4);
    m.antenna(-12.5, 4.6, -0.9, 3.2);
    m.turret(6.6, 3.3, 3.4, 2.2);
    m.turret(-2.2, 3.4, -3.8, 2.2);
    m.turret(-12.1, 3.6, 4.6, 1.9);
    m.greeble(21, -18, -14, -4, 4, 3.0, 24, 1.1);
    m.greeble(22, -3, 9, -3, 3, 2.7, 80, 0.8);
    m.greeble(23, -11, 2, 7.2, 9.8, 1.5, 34, 0.7);
    m.greeble(24, -11, 2, -9.8, -7.2, 1.5, 34, 0.7);
    m.fine(() => {
      for (const z of [1, -1]) {
        ports(m, -19, -9, 0.9, z * 5.9, 20, 0.34);
        ports(m, -10, 8, -0.5, z * 4.5, 30, 0.3);
        ports(m, -10, 1, 0.9, z * 10.6, 22, 0.26);
        vents(m, -20, -15, 3.3, z * 2.6, 2.2, 8);
        vents(m, -12, -7, 1.6, z * 8.6, 2.4, 8);
        collar(m, -23, 0, z * 3.1, 2.0);
        collar(m, -15.4, -0.6, z * 8.6, 1.2);
        for (let i = 0; i < 6; i++) m.box(9 + i * 1.5, 1.35 - i * 0.07, z * 2.9, 0.8, 0.3, 1.2 - i * 0.08, 3);
        for (let i = 0; i < 5; i++) m.turret(-13 + i * 4.2, 1.55, z * (8.4 - i * 0.5), 0.8, 2);
      }
      scales(m, -2, 11, 2.7, 2.0, 1.0, 7);
      collar(m, -23.4, 2.4, 0, 1.4);
      ports(m, -13.5, -4.5, 4.9, 2.55, 16, 0.32);
      ports(m, -13.5, -4.5, 4.9, -2.55, 16, 0.32);
    });
  },
  warden(m) {
    m.armor([[-8.4, 2.0, 1.2, 1.0], [-4, 3.0, 2.0, 1.4], [3, 2.2, 1.5, 1.1], [8, 1.1, 0.8, 0.6], [12.4, 0.03, 0.03, 0.03, -0.2]], 0);
    // a broken halo: two armoured crescents
    for (const z of [1, -1]) {
      const arc = (r, a) => [-0.5 + Math.cos(a) * r, z * Math.sin(a) * r];
      for (let i = 0; i < 6; i++) {
        const a = 0.35 + i * 0.4, b = a + 0.4, mid = arc(8.5, a + 0.2);
        m.blade([arc(9.6, a), arc(9.6, b), arc(7.4, b), arc(7.4, a)], 0.3, 1.3, i % 3 === 1 ? 1 : 0);
        m.box(mid[0], 0.98, mid[1], 0.7, 0.1, 0.7, 4);
      }
      for (const a of [0.6, 1.57, 2.5]) {
        const [x, zz] = arc(9.4, a);
        barb(m, x, 0.3, zz, Math.cos(a) * 2.8, 0, z * Math.sin(a) * 2.8, 0.6);
      }
      for (const a of [1.0, 2.3]) {
        const [x, zz] = arc(8.2, a);
        m.spike([-1.5, 0.3, 0], [x, 0.3, zz], 0.8, 3);
      }
      m.fin([[-4.5, 1.6], [-10.6, 5.4], [-8.2, 1.4]], z * 1.4, 0.35, 0, z * 0.4);
      m.nozzle(-9.8, 0, z * 1.5, 0.95, 1.5);
      m.turret(-2.4, 2.1, z * 2.4, 1.2, 1);
    }
    m.gun(9.6, 1.0, 0, 6.0, 0.28);
    m.lathe([[2.4, 1.5], [1.9, 2.8], [0.6, 3.4]], 5, { x: -1, n: 8 });
    m.lathe([[0.3, 3.3], [0.9, 4.4], [0.1, 6.0]], 4, { x: -1, n: 6 });
    m.greeble(31, -6, 4, -1.6, 1.6, 1.5, 30, 0.5);
    m.fine(() => {
      for (const z of [1, -1]) {
        ports(m, -6.5, 3.0, 0.2, z * 2.95, 16, 0.18);
        vents(m, -7.6, -5.0, 1.5, z * 1.2, 0.8, 5);
        collar(m, -9.8, 0, z * 1.5, 0.95);
      }
      scales(m, 2.0, 7.4, 1.2, 0.8, 0.5, 4);
      m.torus(-1, 2.3, 0, 2.3, 0.14, 4, 20);
    });
  },
  // ------------------------------------------------ Hollow Dominion: chitin predators. Mandibles, sickles, spines
  needle(m) {
    m.armor([[-1.5, 0.3, 0.34, 0.2], [-0.6, 0.62, 0.52, 0.3], [0.5, 0.26, 0.28, 0.2], [1.8, 0.12, 0.12, 0.1], [3.4, 0.01, 0.01, 0.01, -0.12]], 0);
    m.blades([[-0.3, 0.35], [0.5, 1.5], [2.6, 1.9], [0.7, 2.25], [-1.0, 1.7], [-2.3, 2.05], [-1.3, 0.9], [-1.25, 0.3]], -0.05, 0.2, 0, -0.16);
    m.blades([[0.6, 1.65], [2.5, 1.9], [0.7, 2.05]], -0.02, 0.1, 1, -0.16);
    for (const z of [1, -1]) {
      m.gun(1.7, -0.15, z * 0.88, 1.5, 0.07);
      barb(m, 0.9, 0, z * 0.22, 2.0, -0.35, z * 0.12, 0.13);
      barb(m, -0.8, 0.25, z * 0.32, -1.7, 0.9, z * 0.6, 0.15, 1);
      slit(m, 0.75, 0.27, z * 0.17, 0.55, 0.07);
    }
    m.fin([[0.1, 0.3], [-2.2, 1.4], [-1.3, 0.3]], 0, 0.14, 0);
    m.nozzle(-1.85, 0.05, 0, 0.36, 0.65);
    m.fine(() => {
      for (const z of [1, -1]) for (let i = 0; i < 3; i++) barb(m, -0.9 + i * 0.35, 0.45, z * 0.14, -0.45, 0.32, z * 0.14, 0.07);
      sac(m, -0.7, 0.5, 0, 0.15);
    });
  },
  maw(m) {
    m.armor([[-2.7, 0.5, 0.45, 0.35], [-1.4, 1.35, 1.0, 0.7], [0.2, 1.15, 0.82, 0.55], [1.3, 0.45, 0.4, 0.3]], 0);
    for (const z of [1, -1]) {
      // jaws round the plasma charge
      m.blade([[0.2, z * 0.6], [2.0, z * 1.6], [4.2, z * 0.5], [2.6, z * 0.75], [1.4, z * 0.45]], -0.15, 0.55, 0);
      for (let i = 0; i < 3; i++) barb(m, 1.7 + i * 0.7, -0.15, z * (0.72 - i * 0.04), 0.25, 0, -z * 0.45, 0.11, 1);
      m.blade([[0.3, z * 0.9], [-0.6, z * 3.3], [0.9, z * 4.0], [-1.6, z * 3.6], [-2.5, z * 1.9], [-2.1, z * 0.8]], 0.05, 0.3, 0);
      m.blade([[-0.55, z * 3.3], [0.75, z * 3.9], [-1.2, z * 3.5]], 0.1, 0.16, 1);
      barb(m, -1.6, 0.6, z * 0.6, -2.3, 1.1, z * 0.9, 0.28, 1);
      slit(m, 0.5, 0.74, z * 0.42, 0.8, 0.14);
      m.nozzle(-3.05, 0, z * 0.55, 0.36, 0.6);
    }
    m.lathe([[0.12, -0.8], [0.62, -0.4], [0.12, 0]], 4, { x: 1.9, n: 6 });
    for (let i = 0; i < 4; i++) m.fin([[-1.9 + i * 0.75, 0.7], [-3.0 + i * 0.75, 2.0 - i * 0.2], [-1.3 + i * 0.75, 0.7]], 0, 0.22, i % 2 ? 1 : 3);
    m.fine(() => {
      scales(m, -2.4, 0.1, 0.78, 0.55, 0.32, 4);
      for (const z of [1, -1]) { sac(m, -1.5, 0.1, z * 1.35, 0.3); slit(m, -0.6, 0.62, z * 0.75, 1.1, 0.08); collar(m, -3.05, 0, z * 0.55, 0.36, 0); }
    });
  },
  thorn(m) {
    m.armor([[-4.4, 0.85, 0.8, 0.6], [-2.4, 2.1, 1.4, 0.95], [0, 1.2, 1.0, 0.7], [2.0, 1.75, 0.95, 0.7], [5.4, 0.03, 0.03, 0.03, -0.2]], 0);
    for (const z of [1, -1]) {
      // scythe wings swept forward
      m.blade([[-1.0, z * 1.5], [1.0, z * 3.3], [5.2, z * 3.6], [1.6, z * 4.7], [-1.8, z * 4.3], [-3.9, z * 1.4]], -0.35, 0.5, 0);
      m.blade([[1.6, z * 3.75], [5.0, z * 3.65], [1.7, z * 4.45]], -0.3, 0.26, 1);
      for (let i = 0; i < 4; i++) {
        const x = -3.0 + i * 1.3;
        barb(m, x, 0.5, z * (1.4 - Math.abs(i - 1) * 0.1), -1.3, 1.5 - i * 0.15, z * 1.1, 0.34);
      }
      barb(m, 2.2, -0.2, z * 1.2, 2.6, -0.3, -z * 0.5, 0.32, 1);
      m.gun(2.6, -0.45, z * 3.6, 2.2, 0.14);
      slit(m, 1.4, 0.92, z * 0.55, 1.3, 0.16);
      m.nozzle(-5.1, 0, z * 0.85, 0.6, 0.9);
    }
    m.turret(0.8, 1.05, 1.2, 0.9, 1);
    m.turret(-1.4, 1.35, -1.2, 0.9, 1);
    m.fin([[-0.6, 1.0], [-4.6, 3.2], [-3.0, 1.0]], 0, 0.28, 1);
    m.greeble(41, -3.4, 1.0, -0.8, 0.8, 0.95, 14, 0.35);
    m.fine(() => {
      scales(m, -3.6, 0.6, 1.15, 0.7, 0.45, 5);
      for (const z of [1, -1]) {
        sac(m, -2.6, 0.2, z * 2.0, 0.42);
        for (let i = 0; i < 4; i++) slit(m, -2.6 + i * 0.9, 0.34, z * (2.1 + i * 0.22), 0.55, 0.09);
        collar(m, -5.1, 0, z * 0.85, 0.6, 0);
      }
    });
  },
  ossuary(m) {
    m.armor([[-9.6, 1.8, 1.4, 1.1], [-6, 3.0, 2.1, 1.4], [-2, 1.6, 1.3, 0.95], [1, 2.6, 1.6, 1.15], [5, 1.1, 0.95, 0.75], [8, 0.6, 0.55, 0.45]], 0);
    for (const z of [1, -1]) {
      // great mandibles
      m.blade([[1.0, z * 1.4], [6, z * 3.6], [13.6, z * 1.0], [8, z * 2.0], [4, z * 1.0]], -0.3, 1.5, 0);
      for (let i = 0; i < 4; i++) barb(m, 5.0 + i * 1.8, -0.3, z * (2.1 - i * 0.2), 0.7, 0, -z * 1.2, 0.28, 1);
      slit(m, 6.0, 0.55, z * 2.1, 3.6, 0.22);
      // rib cage
      for (let i = 0; i < 5; i++) {
        const x = -7.4 + i * 2.2, w = 4.4 - Math.abs(i - 2) * 0.4;
        m.spike([x, 0.8, z * 1.3], [x - 1.0, 2.6, z * w], 0.45, 0);
        m.spike([x - 1.0, 2.6, z * w], [x + 1.2, -0.9, z * (w + 1.5)], 0.34, 3);
      }
      m.blade([[-3, z * 2.2], [1.0, z * 7.0], [3.0, z * 6.2], [-1.5, z * 8.2], [-6, z * 5.6], [-9, z * 2.2]], -0.9, 0.55, 0, -0.04);
      m.blade([[1.2, z * 6.9], [2.9, z * 6.3], [-0.9, z * 7.9]], -0.85, 0.3, 1, -0.04);
      m.gun(1.6, -0.7, z * 5.8, 4.2, 0.24);
      m.nozzle(-10.6, 0, z * 1.5, 1.2, 1.6);
    }
    for (let i = 0; i < 5; i++) m.fin([[-7.0 + i * 2.3, 1.4], [-10.2 + i * 2.3, 4.8 - i * 0.45], [-5.4 + i * 2.3, 1.4]], 0, 0.36, i % 2 ? 1 : 3);
    m.gun(9.4, 0.5, 0, 4.0, 0.26);
    m.box(3.4, 1.32, 0, 2.4, 0.2, 0.42, 4);
    m.turret(1.4, 1.9, 1.7, 1.1);
    m.turret(-4.4, 2.1, -1.9, 1.1);
    m.greeble(51, -8, -3, -1.4, 1.4, 1.5, 24, 0.55);
    m.fine(() => {
      scales(m, -7.6, 5.0, 1.5, 1.2, 0.75, 9);
      for (const z of [1, -1]) {
        for (let i = 0; i < 4; i++) sac(m, -7.0 + i * 2.4, 0.5, z * (2.7 - i * 0.2), 0.55);
        for (let i = 0; i < 8; i++) slit(m, -6.8 + i * 1.25, -0.55, z * (5.6 - Math.abs(i - 4) * 0.3), 0.7, 0.16);
        collar(m, -10.6, 0, z * 1.5, 1.2, 0);
      }
    });
  },
  throne(m) {
    m.armor([[-22.5, 3.4, 3.2, 2.6], [-16, 7.2, 4.8, 3.4], [-8, 4.2, 3.4, 2.6], [0, 6.6, 4.0, 3.0], [8, 3.6, 2.6, 2.0], [14, 2.0, 1.6, 1.2]], 0);
    for (const z of [1, -1]) {
      // the jaws
      m.blade([[2, z * 3.0], [12, z * 9.6], [28.5, z * 3.0], [18, z * 5.0], [9, z * 1.8]], -0.6, 3.2, 0);
      for (let i = 0; i < 6; i++) barb(m, 9 + i * 2.8, -0.6, z * (4.4 - i * 0.12), 1.4, 0, -z * 2.6, 0.62, i % 2 ? 1 : 3);
      slit(m, 13, 1.1, z * 5.6, 8, 0.5);
      // hive ribs
      for (let i = 0; i < 8; i++) {
        const x = -18 + i * 3.3, w = 11.4 - Math.abs(i - 3) * 0.95;
        m.spike([x, 1.5, z * 3.8], [x - 2.0, 6.0, z * w * 0.8], 1.05, 0);
        m.spike([x - 2.0, 6.0, z * w * 0.8], [x + 0.4, -0.4, z * (w + 2.6)], 0.8, 3);
        m.spike([x + 0.4, -0.4, z * (w + 2.6)], [x + 3.4, -3.4, z * (w - 1)], 0.45, 1);
        if (i % 2) m.lathe([[0.2, -2.2], [1.25, -1.0], [0.2, 0.2]], 4, { x: x - 1, z: z * 6.0, n: 6 });
      }
      m.blade([[-6, z * 4.5], [6, z * 15.5], [-6, z * 17.5], [-16, z * 12], [-21, z * 4.5]], -2.4, 1.3, 0, -0.03);
      m.blade([[-2, z * 10], [5.6, z * 15.3], [-4, z * 15]], -2.0, 0.5, 1, -0.03);
      m.gun(-1, -2.4, z * 14.2, 9, 0.5);
      m.nozzle(-25, 0, z * 3.4, 2.4, 3);
      m.nozzle(-24, -2.2, z * 1.2, 1.3, 2.2);
    }
    // the crown
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.4;
      m.spike([-12, 3.6, 0], [-19 - Math.cos(a) * 2.5, 13.5 - Math.abs(a) * 3.8, Math.sin(a) * 10], 1.35, i % 2 ? 1 : 3);
    }
    m.lathe([[0.5, 4], [2.2, 6.2], [0.3, 9.4]], 4, { x: -12, n: 6 });
    m.gun(21, 1.2, 0, 11, 0.6);
    m.turret(6.6, 3.0, 3.0, 2.4, 1);
    m.turret(-2.2, 3.8, -3.2, 2.4, 1);
    m.turret(-12.1, 4.6, 4.2, 2.0, 1);
    m.greeble(61, -15, 6, -3, 3, 3.2, 70, 1.1);
    m.fine(() => {
      scales(m, -18, 9, 3.3, 2.6, 1.5, 11);
      for (const z of [1, -1]) {
        for (let i = 0; i < 6; i++) sac(m, -15 + i * 4.0, 2.4 - i * 0.1, z * (5.2 - i * 0.28), 1.05);
        for (let i = 0; i < 12; i++) slit(m, -16 + i * 2.4, -1.5, z * (9.6 - Math.abs(i - 5) * 0.42), 1.4, 0.34);
        for (let i = 0; i < 9; i++) barb(m, 4 + i * 2.2, 0.9, z * (3.3 + i * 0.12), 1.0, 1.5, z * 0.5, 0.28);
        collar(m, -25, 0, z * 3.4, 2.4, 0);
        collar(m, -24, -2.2, z * 1.2, 1.3, 0);
      }
    });
  },
  cantor(m) {
    m.armor([[-9.2, 1.6, 1.3, 1.0], [-4, 3.3, 2.0, 1.4], [2, 2.1, 1.6, 1.2], [7, 1.1, 0.9, 0.7], [13, 0.03, 0.03, 0.03, -0.3]], 0);
    // a choir of hooked pipes
    for (let i = 0; i < 6; i++) {
      const x = -6 + i * 1.9, h = 8.6 - Math.abs(i - 2) * 1.6;
      for (const z of [1, -1]) {
        const zz = z * (1.1 + (i % 2) * 0.5);
        m.spike([x, 1.2, zz], [x - 1.4, h, zz * 2.0], 0.55, i % 2 ? 0 : 3);
        m.spike([x - 1.4, h, zz * 2.0], [x + 1.0, h + 1.2, zz * 1.6], 0.2, 1);
        m.lathe([[0.1, h - 0.5], [0.34, h], [0.1, h + 0.5]], 4, { x: x - 1.4, z: zz * 2.0, n: 6 });
      }
    }
    for (const z of [1, -1]) {
      m.blade([[2, z * 2], [8.6, z * 6.4], [3, z * 5.8], [-1, z * 7.0], [-7, z * 2.2]], -0.5, 0.7, 0);
      m.blade([[5, z * 4.9], [8.3, z * 6.3], [3.6, z * 5.6]], -0.4, 0.34, 1);
      barb(m, -5, 1.0, z * 2.4, -5.6, 2.6, z * 3.4, 0.6);
      m.turret(-2.4, 1.9, z * 2.4, 1.2, 1);
      slit(m, 6.0, 1.0, z * 0.6, 2.4, 0.2);
      m.nozzle(-10.4, 0, z * 1.4, 1.1, 1.5);
    }
    m.gun(9.6, 1.0, 0, 5.0, 0.26);
    m.greeble(71, -7, 1, -2.2, 2.2, 1.5, 26, 0.55);
    m.fine(() => {
      scales(m, -6.5, 6.0, 1.45, 0.9, 0.55, 8);
      for (const z of [1, -1]) {
        for (let i = 0; i < 3; i++) sac(m, -5.0 + i * 3.2, 0.3, z * (3.0 - i * 0.45), 0.55);
        collar(m, -10.4, 0, z * 1.4, 1.1, 0);
      }
    });
  },
  // ------------------------------------------------ Rustfang Corsairs: working hulls turned to war.
  // Flat welded decks, open girders, barrel engines, guns on outriggers, and tall blade towers on the big ships.
  jackal(m) {
    m.armor([[-2.2, 0.5, 0.36, 0.34], [-0.4, 0.66, 0.46, 0.36], [1.6, 0.46, 0.3, 0.26], [3.3, 0.18, 0.1, 0.1]], 0);
    m.armor([[0.1, 0.26, 0.1, 0.02, 0.44], [0.8, 0.3, 0.3, 0.02, 0.44], [1.9, 0.06, 0.03, 0.01, 0.26]], 5);
    m.box(-0.7, 0.55, 0, 1.3, 0.22, 0.62, 3);
    hazard(m, -0.7, 0.68, -0.3, 0.3, 4, 0.3);
    for (const z of [1, -1]) {
      m.blade([[0.7, z * 0.5], [-0.2, z * 2.1], [-1.4, z * 2.1], [-1.7, z * 0.5]], -0.08, 0.3, 0);
      strut(m, [0.4, 0.15, z * 0.5], [-1.0, -0.05, z * 1.6], 0.07);
      pod(m, -3.1, 0.02, z * 1.0, 0.44, 2.5);
      // gun on the wingtip, shells in a box behind it
      m.box(-0.3, -0.1, z * 2.15, 1.5, 0.36, 0.34, 3);
      m.gun(2.7, -0.1, z * 2.15, 2.4, 0.11);
      m.box(-1.0, -0.1, z * 2.4, 0.8, 0.42, 0.24, 1);
      m.fin([[-1.5, 0.3], [-3.0, 1.45], [-2.6, 0.3]], z * 1.0, 0.1, 0, z * 0.25);
    }
    m.gun(3.9, -0.22, 0, 1.6, 0.08);
    m.antenna(-1.7, 0.45, 0, 1.1);
    m.greeble(801, -2.0, 0.2, -0.5, 0.5, 0.46, 9, 0.24);
  },
  cutlass(m) {
    // a twin-boom bomb hauler with an open bay between the booms
    m.armor([[-3.6, 1.5, 0.6, 0.55], [-1.6, 1.85, 0.75, 0.65], [0.6, 1.6, 0.6, 0.55]], 0);
    for (const z of [1, -1]) {
      m.armor([[0.2, 0.55, 0.45, 0.45], [2.8, 0.52, 0.42, 0.42], [4.3, 0.3, 0.2, 0.2], [5.0, 0.06, 0.05, 0.05]], 0, { cz: z * 1.25 });
      m.box(2.0, 0.46, z * 1.25, 1.6, 0.16, 0.7, 3);
      ports(m, 1.0, 3.0, 0.06, z * 1.8, 4, 0.12);
      m.blade([[0.4, z * 1.6], [-1.2, z * 3.4], [-2.4, z * 3.4], [-2.6, z * 1.6]], 0, 0.34, 0);
      rack(m, -1.7, 0.05, z * 3.5, 0.3, 2, 2);
      m.gun(1.2, 0.3, z * 2.9, 2.2, 0.12);
      pod(m, -5.3, 0.1, z * 1.0, 0.72, 2.6);
      m.fin([[-2.6, 0.6], [-4.6, 2.5], [-3.9, 0.6]], z * 1.85, 0.16, 1, z * 0.2);
    }
    for (const x of [1.3, 3.0]) strut(m, [x, 0, -0.8], [x, 0, 0.8], 0.14);
    strut(m, [1.3, 0, -0.8], [3.0, 0, 0.8], 0.09);
    strut(m, [1.3, 0, 0.8], [3.0, 0, -0.8], 0.09);
    for (let i = 0; i < 3; i++) for (const z of [0.42, -0.42]) tank(m, -0.9 + i * 1.15, 0.05 + i * 1.15, -0.62, z, 0.3, i % 2 ? 1 : 3);
    m.armor([[-1.4, 0.55, 0.2, 0.02, 0.8], [-0.3, 0.6, 0.55, 0.02, 0.8], [0.9, 0.2, 0.1, 0.01, 0.55]], 5);
    tank(m, -3.6, -1.6, 0.95, 0, 0.45, 3);
    hazard(m, 0.95, 0.56, -0.9, 0.9, 8, 0.32);
    m.antenna(-3.2, 1.3, 0.5, 1.2);
    m.greeble(811, -3.4, -1.6, -1.4, 1.4, 0.7, 14, 0.36);
  },
  brawler(m) {
    // flat spine, outriggers bristling with guns and rockets, two great barrels aft
    m.armor([[-4.6, 1.7, 0.75, 0.8], [-1.0, 2.0, 0.85, 0.85], [2.8, 1.7, 0.7, 0.75], [4.6, 1.2, 0.5, 0.55]], 0);
    m.armor([[4.4, 1.25, 0.45, 0.45], [6.8, 0.85, 0.3, 0.3], [7.8, 0.35, 0.12, 0.12]], 0);
    m.box(5.9, 0.34, 0, 2.2, 0.2, 0.9, 3);
    ports(m, 4.8, 7.0, 0.47, 0, 4, 0.16);
    for (const z of [1, -1]) {
      ports(m, -3.6, 3.6, 0.05, z * 1.98, 11, 0.17);
      // fore and aft outriggers
      for (const [x, reach] of [[2.2, 4.4], [-2.2, 4.9]]) {
        m.blade([[x + 0.9, z * 1.6], [x + 0.1, z * reach], [x - 0.9, z * reach], [x - 1.3, z * 1.6]], -0.1, 0.42, 0);
        strut(m, [x, -0.75, z * 1.6], [x - 0.3, -0.15, z * (reach - 0.4)], 0.13);
      }
      rack(m, 1.6, 0.15, z * 4.7, 0.42, 3, 2);
      m.box(-2.6, -0.1, z * 5.1, 1.9, 0.6, 0.55, 3);
      m.gun(1.3, -0.1, z * 5.1, 3.6, 0.17);
      m.box(-3.3, -0.1, z * 5.55, 1.1, 0.7, 0.35, 1);
      // lift thrusters
      m.box(2.9, -0.5, z * 2.45, 1.5, 1.5, 1.0, 3);
      m.box(2.9, 0.34, z * 2.45, 1.2, 0.2, 0.8, 0);
      m.box(2.9, -1.32, z * 2.45, 0.9, 0.12, 0.62, 2);
      pod(m, -7.6, 0.45, z * 1.75, 1.2, 4.4);
      m.fin([[-3.4, 1.2], [-6.2, 3.4], [-5.0, 1.1]], z * 2.95, 0.2, 0, z * 0.2);
    }
    // cargo hatch and the fuel spine between the engines
    m.box(0.8, 1.02, 0, 2.6, 0.45, 1.9, 3);
    hazard(m, 2.2, 1.24, -0.95, 0.95, 7, 0.3);
    hazard(m, -0.6, 1.24, -0.95, 0.95, 7, 0.3);
    tank(m, -6.2, -1.4, 1.75, 0, 0.82, 3);
    for (const z of [0.75, -0.75]) strut(m, [-1.0, 0.9, z], [-3.4, 2.5, 0], 0.1);
    m.armor([[2.8, 0.7, 0.2, 0.02, 0.72], [3.6, 0.75, 0.62, 0.02, 0.7], [4.8, 0.2, 0.08, 0.01, 0.48]], 5);
    for (const [x, z] of [[1.24, 1.86], [-1.86, -1.86]]) {
      m.box(x, 1.7, z, 0.8, 1.6, 0.8, 3);
      m.turret(x, 2.75, z, 1.2, 2);
    }
    m.antenna(-4.2, 2.5, 0.3, 1.6);
    m.greeble(821, -4.2, 3.6, -1.6, 1.6, 0.82, 44, 0.46);
  },
  marauder(m) {
    // two armoured booms lashed with girders, a gun down the middle, a blade mast aft
    m.armor([[-12.5, 3.6, 1.7, 1.6], [-7.0, 4.4, 2.1, 1.9], [0.5, 3.8, 1.8, 1.7], [3.0, 3.0, 1.4, 1.4]], 0);
    for (const z of [1, -1]) {
      m.armor([[1.0, 1.35, 1.2, 1.15], [9.0, 1.45, 1.15, 1.1], [13.5, 1.05, 0.8, 0.8], [17.5, 0.2, 0.16, 0.16]], 0, { cz: z * 3.6 });
      m.box(8.0, 1.25, z * 3.6, 6.4, 0.45, 1.7, 3);
      m.box(8.6, 1.65, z * 3.6, 3.0, 0.45, 1.2, 0);
      hazard(m, 12.6, 1.05, z * 2.8, z * 4.4, 5, 0.55);
      ports(m, 2.0, 12.0, 0.1, z * 5.02, 14, 0.24);
      // outer pontoons of welded blocks
      m.armor([[-11.0, 0.5, 0.6, 0.6], [-9.0, 1.7, 1.2, 1.3], [0.5, 1.8, 1.15, 1.2], [5.5, 0.35, 0.3, 0.3]], 0, { cz: z * 6.8, cy: -0.4 });
      m.box(-4.0, -0.4, z * 8.55, 9.0, 1.3, 0.35, 3);
      ports(m, -8.0, 0.0, -0.4, z * 8.76, 9, 0.3);
      for (const x of [-7.5, -1.0]) strut(m, [x, 0, z * 3.8], [x, -0.3, z * 6.2], 0.4);
      ribs(m, -5.6, -0.6, 1.3, z * 6.8, 1.6, 2.2, 8);
      pod(m, -16.4, 0.2, z * 3.0, 2.0, 6.4);
      pod(m, -13.2, -0.4, z * 6.8, 1.05, 3.6);
      m.blade([[-6.0, z * 8.0], [-10.5, z * 11.6], [-12.4, z * 11.0], [-11.2, z * 7.6]], -0.3, 0.55, 1);
      m.gun(4.6, 0.6, z * 8.4, 6.4, 0.3);
    }
    for (const x of [5.0, 10.0]) {
      strut(m, [x, 0.5, -2.4], [x, 0.5, 2.4], 0.34);
      strut(m, [x - 1.6, -0.9, -2.4], [x + 1.6, 1.1, 2.4], 0.16);
      strut(m, [x - 1.6, -0.9, 2.4], [x + 1.6, 1.1, -2.4], 0.16);
    }
    m.box(4.6, -0.2, 0, 4.0, 1.4, 1.8, 3);
    m.gun(14.6, 0.6, 0, 9.0, 0.4);
    // mast blade above, keel blade below
    m.fin([[-4.5, 1.6], [-6.2, 8.8], [-8.6, 9.4], [-10.8, 1.6]], 0, 0.9, 0);
    m.fin([[-5.5, -1.4], [-8.0, -6.8], [-9.6, -6.4], [-10.0, -1.4]], 0, 0.6, 3);
    for (const z of [0.5, -0.5]) for (let i = 0; i < 5; i++) ports(m, -8.8 + i * 0.12, -6.4 - i * 0.1, 3.0 + i * 1.15, z, 3, 0.22);
    m.box(-7.3, 6.0, 0, 3.6, 0.5, 2.6, 3);
    ports(m, -8.8, -5.8, 6.0, 1.35, 5, 0.22);
    ports(m, -8.8, -5.8, 6.0, -1.35, 5, 0.22);
    m.antenna(-7.4, 9.4, 0, 3.0);
    m.armor([[-2.6, 1.3, 0.3, 0.02, 1.9], [-0.8, 1.45, 1.1, 0.02, 1.85], [1.4, 0.4, 0.2, 0.02, 1.5]], 5);
    for (const [x, z] of [[2.1, 3.0], [-6.1, -3.0]]) {
      m.box(x, 2.3, z, 1.5, 1.6, 1.5, 3);
      m.turret(x, 3.3, z, 1.5, 2);
    }
    m.greeble(831, -11, 2, -3.2, 3.2, 1.95, 80, 0.75);
    m.greeble(832, -8, 0, 5.6, 7.8, 0.75, 18, 0.55);
    m.greeble(833, -8, 0, -7.8, -5.6, 0.75, 18, 0.55);
  },
  leviathan(m) {
    // a dreadnought: slab spine, open flight trench, forked prow, command blade and gun sponsons
    m.armor([[-29, 6.2, 3.6, 3.4], [-20, 7.4, 4.6, 4.2], [-4, 6.2, 4.0, 3.6], [8, 5.6, 3.2, 3.0], [12, 4.6, 2.6, 2.6]], 0);
    const r = makeRng(111);
    for (const z of [1, -1]) {
      // the two jaws of the prow
      m.armor([[8, 2.0, 2.4, 2.4], [24, 1.8, 2.0, 2.0], [34, 1.2, 1.2, 1.3], [39, 0.15, 0.15, 0.15]], 0, { cz: z * 3.9 });
      m.box(21, 2.3, z * 3.9, 18, 0.7, 2.4, 3);
      ribs(m, 14, 28, 2.9, z * 3.9, 1.0, 1.9, 14);
      ports(m, 10, 32, 0.4, z * 5.85, 26, 0.34);
      ports(m, 10, 30, -0.8, z * 5.8, 20, 0.34);
      hazard(m, 33.5, 1.45, z * 3.0, z * 4.8, 5, 1.0);
      for (let i = 0; i < 4; i++) strut(m, [12 + i * 5.4, -1.0, z * 2.2], [14 + i * 5.4, 0.6, 0], 0.3);
      // flank bays: stacked cargo and lit decks
      m.box(-6, 0.2, z * 6.9, 26, 1.0, 1.6, 3);
      for (let i = 0; i < 8; i++) {
        const h = 1.8 + r() * 1.6;
        m.box(-17 + i * 3.2, -1.0 - r() * 0.8, z * (7.6 + r() * 0.8), 2.8, h, 1.9 + r(), r() < 0.25 ? 1 : r() < 0.55 ? 3 : 0);
      }
      m.box(-5, 1.7, z * 7.0, 24, 0.5, 2.2, 0);
      ports(m, -16, 6, 0.95, z * 7.55, 28, 0.36);
      // swept sponson wings carrying paired long guns
      m.blade([[-6, z * 7.4], [-17, z * 17.0], [-23, z * 17.0], [-24, z * 6.8]], 1.0, 1.5, 0);
      m.blade([[-8, z * 9.4], [-16.6, z * 16.6], [-18.5, z * 16.6], [-12, z * 9.4]], 1.85, 0.4, 1);
      truss(m, -23, -15, -0.2, z * 12.0, 0.7, 0.7, 4, 0.2);
      m.armor([[-27, 1.2, 1.4, 1.4], [-24, 2.1, 2.0, 2.0], [-15, 1.8, 1.7, 1.7], [-11, 0.6, 0.6, 0.6]], 0, { cz: z * 18.2, cy: 1.0 });
      ports(m, -23, -16, 1.2, z * 20.3, 9, 0.36);
      for (const dy of [2.0, 0.0]) m.gun(2, dy, z * 18.2, 15, 0.46);
      pod(m, -31, 1.0, z * 18.2, 1.5, 5);
      pod(m, -36.5, 1.0, z * 3.6, 3.1, 9);
      pod(m, -33, -2.4, z * 8.4, 1.8, 6.5);
    }
    m.box(16, -1.6, 0, 16, 1.2, 3.6, 3);
    m.gun(36, 0.4, 0, 22, 0.85);
    tank(m, 14, 24, -2.9, 0, 1.7, 3);
    // command blade: a tall raked tower with lit decks, and a shorter keel
    m.fin([[-8, 3.8], [-13, 19], [-17.5, 20], [-23, 3.8]], 0, 1.8, 0);
    m.fin([[-16, 17], [-17.4, 24.5], [-19, 24.5], [-20, 17]], 0, 0.7, 3);
    m.fin([[-11, -3.2], [-16, -14], [-19.5, -13], [-21, -3.2]], 0, 1.4, 0);
    for (const z of [0.95, -0.95]) for (let i = 0; i < 9; i++) ports(m, -19.6 + i * 0.3, -11.2 - i * 0.5, 6.0 + i * 1.4, z, 6, 0.36);
    for (const z of [0.75, -0.75]) for (let i = 0; i < 4; i++) ports(m, -18.5, -13.6 - i * 0.5, -5.2 - i * 2.0, z, 4, 0.36);
    m.box(-15.2, 13.4, 0, 6.6, 0.9, 6.0, 3);
    m.box(-15.2, 14.2, 0, 5.0, 0.8, 4.6, 0);
    for (const z of [3.05, -3.05]) ports(m, -18.2, -12.2, 13.5, z, 9, 0.38);
    for (const z of [2.0, -2.0]) m.antenna(-16.5, 14.4, z, 5.2);
    m.antenna(-18.2, 24.4, 0, 3.4);
    m.armor([[-7, 2.4, 0.4, 0.05, 4.1], [-4, 2.6, 1.9, 0.05, 4.0], [0, 0.8, 0.3, 0.05, 3.4]], 5);
    hazard(m, 9.5, 3.15, -4.2, 4.2, 11, 1.0);
    for (const [x, y, z] of [[9.24, 6.3, 6.16], [-3.08, 6.3, -6.16], [-16.94, 5.9, 7.7]]) {
      m.box(x, y - 2.2, z, 3.0, 3.0, 3.0, 3);
      m.turret(x, y, z, 2.6, 3);
    }
    m.greeble(841, -27, -12, -4.8, 4.8, 4.0, 60, 1.0);
    m.greeble(844, -12, 6, -4.4, 4.4, 3.2, 50, 0.9);
    m.greeble(842, -16, 4, 6.2, 8.0, 2.0, 30, 0.8);
    m.greeble(843, -16, 4, -8.0, -6.2, 2.0, 30, 0.8);
  },
  magpie(m) {
    // a salvage tug: deck of containers, crane girders, two great claws
    m.armor([[-12.5, 3.6, 1.6, 1.5], [-6, 4.8, 2.0, 1.8], [2.5, 4.2, 1.7, 1.6], [5.5, 2.6, 1.1, 1.1]], 0);
    const r = makeRng(121);
    for (let i = 0; i < 4; i++) for (const z of [-2.9, 2.9]) {
      const h = 1.4 + r() * 1.3;
      m.box(-10 + i * 3.1, 1.8 + h / 2, z, 2.8, h, 2.4, r() < 0.3 ? 1 : r() < 0.6 ? 3 : 0);
    }
    for (const z of [1, -1]) {
      ports(m, -10, 3, 0.1, z * 4.85, 16, 0.3);
      truss(m, 3.0, 13.0, -0.3, z * 5.4, 0.8, 0.8, 6, 0.24);
      m.box(3.0, -0.3, z * 4.8, 2.4, 2.2, 2.2, 3);
      // the claw
      m.box(13.4, -0.3, z * 5.4, 2.0, 2.2, 2.2, 0);
      m.blade([[13.0, z * 6.6], [17.4, z * 6.6], [20.8, z * 1.8], [17.0, z * 4.6], [13.8, z * 4.4]], -0.3, 1.5, 1);
      for (let i = 0; i < 3; i++) barb(m, 15.6 + i * 1.6, -0.3, z * (4.8 - i * 0.9), 0.6, 0, -z * 1.7, 0.42);
      strut(m, [3.5, 1.0, z * 4.4], [12.6, 0.8, z * 5.4], 0.26);
      // outriggers with fuel and engines
      m.blade([[-2.0, z * 4.0], [-6.0, z * 9.0], [-9.5, z * 9.0], [-9.0, z * 4.0]], -0.2, 0.9, 0);
      tank(m, -10.5, -3.0, 0.9, z * 8.0, 1.2, 3);
      pod(m, -15.6, -0.2, z * 9.0, 1.7, 7.2);
      pod(m, -17.0, 0.1, z * 2.6, 2.0, 5.2);
      m.fin([[-7.0, 1.8], [-13.0, 6.6], [-11.4, 1.6]], z * 4.2, 0.4, 1, z * 0.25);
      strut(m, [-9.5, 2.0, z * 1.4], [-4.0, 8.0, 0], 0.3);
    }
    // the crane
    strut(m, [-4.0, 8.0, 0], [8.5, 6.6, 0], 0.42);
    strut(m, [-4.0, 1.8, 0], [-4.0, 8.0, 0], 0.55);
    strut(m, [-4.0, 8.0, 0], [2.0, 2.0, 0], 0.22);
    strut(m, [8.5, 6.6, 0], [8.5, 3.0, 0], 0.1);
    m.box(8.5, 2.7, 0, 1.2, 0.6, 1.2, 1);
    m.lathe([[0.3, -3.6], [1.9, -2.6], [0.3, -1.6]], 4, { x: 2, n: 8 });
    m.armor([[1.8, 1.5, 0.3, 0.05, 1.7], [3.4, 1.6, 1.4, 0.05, 1.65], [5.2, 0.5, 0.2, 0.02, 1.1]], 5);
    hazard(m, 0.6, 1.95, -3.0, 3.0, 9, 0.8);
    m.gun(13.6, 1.0, 0, 8.0, 0.36);
    for (const z of [4.2, -4.2]) {
      m.box(-3.36, 3.3, z, 1.6, 2.4, 1.6, 3);
      m.turret(-3.36, 4.8, z, 1.5, 1);
    }
    m.antenna(-11.0, 1.8, 0, 3.2);
    m.greeble(851, -11.5, 2, -1.6, 1.6, 1.9, 40, 0.7);
  },
  // ------------------------------------------------ sub-faction specialists
  mender(m) {
    // a drone carrier: two armoured hive decks on a blade spine
    m.armor([[-9.4, 1.3, 1.0, 0.8], [-4, 1.9, 1.35, 1.0], [4, 1.5, 1.1, 0.85], [9, 0.6, 0.45, 0.4], [11.4, 0.03, 0.03, 0.03]], 0);
    for (const z of [1, -1]) {
      m.armor([[-7.6, 1.1, 1.0, 0.9], [-2, 1.6, 1.35, 1.1], [3, 1.2, 1.0, 0.85], [7.6, 0.03, 0.03, 0.03]], 0, { cz: z * 5 });
      for (const x of [-5, -1.5, 2]) {
        m.box(x, 0, z * 2.7, 0.8, 0.4, 3.0, 3);
        m.box(x, -0.1, z * 6.5, 1.6, 0.5, 0.2, 4);
        m.lathe([[0.1, 1.15], [0.55, 1.45], [0.1, 1.75]], 4, { x, z: z * 5, n: 6 });
      }
      m.blade([[1, z * 5.8], [-3, z * 9.0], [-8.6, z * 8.4], [-6, z * 5.8]], -0.2, 0.5, 1);
      m.fin([[-4.6, 1.0], [-10.4, 4.2], [-8.4, 1.0]], z * 5, 0.28, 0, z * 0.3);
      m.turret(-2.1, 1.9, z * 3.1, 1.1, 1);
      m.nozzle(-9.0, 0, z * 5, 0.8, 1.4);
    }
    m.gun(8.6, 0.4, 0, 3.6, 0.2);
    m.lathe([[1.6, 1.0], [1.2, 2.2], [0.2, 3.0]], 5, { x: -2, n: 8 });
    m.nozzle(-10.8, 0, 0, 0.9, 1.4);
    m.greeble(141, -7, 5, -1.2, 1.2, 1.1, 34, 0.45);
    m.fine(() => {
      m.greeble(981, -3.0, 2.0, -0.9, 0.9, 0.9, 14, 0.34);
    });
  },
  lancer(m) {
    // one very long gun with a ship built around it
    for (const z of [1, -1]) {
      m.armor([[-2, 0.34, 0.5, 0.42], [8, 0.28, 0.4, 0.34], [15.4, 0.02, 0.02, 0.02]], 0, { cz: z * 0.62 });
      for (let i = 0; i < 4; i++) barb(m, 1.6 + i * 3.0, 0, z * (0.92 - i * 0.08), -1.4, 0.4, z * 1.5, 0.28, i % 2 ? 1 : 3);
    }
    for (let i = 0; i < 6; i++) m.box(0.5 + i * 2.1, 0, 0, 0.35, 1.45, 1.8, i % 2 ? 3 : 1);
    for (let i = 0; i < 5; i++) m.box(1.5 + i * 2.1, 0, 0, 0.5, 0.18, 0.55, 4);
    m.armor([[-9.4, 1.2, 0.95, 0.8], [-5, 2.3, 1.45, 1.1], [-1, 1.6, 1.2, 0.95], [1.4, 0.9, 0.8, 0.65]], 0);
    m.armor([[-6, 0.8, 0.3, 0.02, 1.4], [-3.8, 0.9, 0.65, 0.02, 1.4], [-1.4, 0.15, 0.08, 0.02, 1.15]], 5);
    m.blades([[-2.6, 1.4], [-4.4, 4.0], [-2.6, 6.6], [-7.0, 7.2], [-8.8, 5.6], [-7.6, 1.4]], 0, 0.5, 0, 0.05);
    m.blades([[-3.0, 6.55], [-2.8, 6.6], [-6.6, 7.0]], 0.15, 0.2, 1, 0.05);
    for (const z of [1, -1]) {
      m.fin([[-5.6, 1.0], [-11.4, 4.4], [-9.2, 1.0]], z * 1.3, 0.28, 0, z * 0.35);
      m.nozzle(-10.4, 0, z * 1.3, 0.85, 1.4);
    }
    m.gun(15.6, 0, 0, 4.0, 0.3);
    m.greeble(151, -8, -1, -1.3, 1.3, 1.2, 22, 0.4);
    m.fine(() => {
      m.greeble(982, -3.0, 1.0, -0.7, 0.7, 0.8, 10, 0.3);
    });
  },
  rotwing(m) {
    // a bloated spore carrier on torn wings
    m.armor([[-3.9, 0.55, 0.5, 0.4], [-2.2, 1.9, 1.4, 1.0], [0, 2.1, 1.5, 1.05], [1.6, 0.9, 0.75, 0.6], [4.2, 0.03, 0.03, 0.03, -0.2]], 0);
    for (const [x, y, z, r] of [[-1.6, 1.2, 0.85, 0.75], [-0.2, 1.4, -0.75, 0.9], [-2.4, 1.0, -0.95, 0.6], [0.6, 1.05, 0.55, 0.5]]) {
      m.lathe([[r * 0.5, y - r * 0.6], [r, y], [r * 0.3, y + r * 0.8]], 4, { x, z, n: 6 });
    }
    for (const z of [1, -1]) {
      m.blade([[0.8, z * 1.3], [3.0, z * 4.9], [0.2, z * 3.7], [-0.6, z * 5.6], [-1.6, z * 3.6], [-3.4, z * 4.4], [-2.8, z * 1.1]], 0.1, 0.28, 0, -0.16);
      m.blade([[0.9, z * 2.2], [2.9, z * 4.8], [0.6, z * 3.4]], 0.14, 0.14, 1, -0.16);
      barb(m, 0.9, -0.3, z * 1.5, 3.8, -0.6, z * 0.4, 0.28, 3);
      barb(m, -1.8, 0.6, z * 1.4, -3.4, 1.8, z * 1.5, 0.3);
      slit(m, 1.7, 0.66, z * 0.45, 1.0, 0.18);
      m.nozzle(-4.5, 0, z * 0.8, 0.6, 1.0);
    }
    m.gun(3.4, 0.4, 0, 2.4, 0.14);
    m.greeble(161, -2.6, 1.2, -1.2, 1.2, 1.25, 18, 0.35);
    m.fine(() => {
      for (const z of [1, -1]) sac(m, -1.6, 0.4, z * 1.1, 0.45);
    });
  },
  eraser(m) {
    // a black wedge holding a ring emitter between two sickles
    m.blade([[1.4, 0], [-0.4, 1.7], [-4.2, 4.3], [-2.8, 1.2], [-3.8, 0], [-2.8, -1.2], [-4.2, -4.3], [-0.4, -1.7]], 0, 1.1, 0);
    m.armor([[-3.0, 0.8, 0.55, 0.4], [-0.8, 1.0, 0.7, 0.5], [1.4, 0.35, 0.3, 0.2]], 0);
    for (const z of [1, -1]) {
      m.blade([[0, z * 1.0], [2.6, z * 2.5], [5.8, z * 0.9], [3.2, z * 1.6], [1.2, z * 0.9]], 0, 0.6, 3);
      barb(m, -2.6, 0.3, z * 2.6, -2.5, 1.1, z * 0.7, 0.2, 1);
      slit(m, -1.6, 0.42, z * 1.5, 2.0, 0.12);
      m.turret(-0.84, 0.8, z * 1.26, 0.55, 1);
      m.nozzle(-4.0, 0, z * 0.6, 0.45, 0.8);
    }
    m.torus(2.9, 0, 0, 1.1, 0.14, 4, 24, 'x');
    m.torus(2.4, 0, 0, 1.2, 0.2, 3, 24, 'x');
    m.fin([[-1.2, 0.5], [-4.6, 2.2], [-3.0, 0.4]], 0, 0.18, 1);
    m.greeble(171, -2.4, 0, -0.8, 0.8, 0.6, 12, 0.28);
    m.fine(() => {
      m.greeble(983, -2.6, 1.0, -0.5, 0.5, 0.7, 10, 0.26);
    });
  },
  ripper(m) {
    // all ram: saw jaws on girders, bolted to two huge engines
    m.armor([[-5.0, 1.6, 1.0, 1.0], [-0.8, 2.2, 1.4, 1.2], [2.6, 2.2, 1.1, 1.0]], 0);
    m.blade([[2.0, -4.2], [4.6, -3.8], [7.0, -1.3], [5.0, 0], [7.0, 1.3], [4.6, 3.8], [2.0, 4.2], [3.2, 0]], -0.2, 1.8, 3);
    for (const z of [-3.4, -2.2, -1.1, 1.1, 2.2, 3.4]) barb(m, 5.8 - Math.abs(z) * 0.35, -0.2, z, 2.8 - Math.abs(z) * 0.3, -0.1, z * 0.1, 0.44, 1);
    for (const z of [1, -1]) {
      truss(m, -0.6, 3.6, -0.2, z * 3.1, 0.45, 0.45, 3, 0.13);
      m.box(-2.6, 0, z * 3.2, 4.0, 2.2, 2.2, 0);
      ports(m, -4.2, -1.0, 0.2, z * 4.36, 5, 0.24);
      pod(m, -8.4, 0, z * 3.2, 1.45, 4.6);
      m.blade([[-0.6, z * 4.2], [-3.2, z * 6.6], [-4.8, z * 6.2], [-4.6, z * 4.2]], 0.2, 0.45, 0);
      m.fin([[-2.6, 1.0], [-7.0, 4.4], [-5.4, 1.0]], z * 3.2, 0.28, 1, z * 0.3);
    }
    hazard(m, 1.9, 1.25, -1.9, 1.9, 9, 0.6);
    tank(m, -5.6, -1.6, 1.75, 0, 0.85, 3);
    m.armor([[-1.4, 0.8, 0.3, 0.02, 1.4], [0.2, 0.85, 0.75, 0.02, 1.4], [2.0, 0.2, 0.1, 0.01, 1.0]], 5);
    for (const z of [1.92, -1.92]) m.turret(-1.28, 1.9, z, 0.9, 2);
    m.gun(4.9, 0.4, 0, 3.6, 0.24);
    m.antenna(-4.4, 2.5, 0, 1.6);
    m.greeble(861, -4.6, 1, -1.8, 1.8, 1.25, 30, 0.45);
  },
  wraith(m) {
    // a stripped-down blade runner: a knife hull with a mast and keel
    m.armor([[-2.6, 0.34, 0.3, 0.26], [-0.8, 0.66, 0.44, 0.3], [1.4, 0.34, 0.26, 0.2], [5.0, 0.02, 0.02, 0.02, -0.1]], 0);
    for (const z of [1, -1]) {
      m.blade([[1.0, z * 0.45], [-1.6, z * 2.7], [-2.9, z * 2.7], [-2.3, z * 0.45]], -0.05, 0.26, 0);
      m.blade([[-0.6, z * 1.5], [-1.6, z * 2.55], [-2.1, z * 2.55], [-1.8, z * 1.5]], 0.1, 0.1, 1);
      m.gun(1.3, -0.05, z * 2.75, 2.8, 0.09);
      pod(m, -3.6, 0, z * 0.7, 0.34, 2.0);
      slit(m, -0.6, 0.36, z * 0.36, 1.6, 0.07);
    }
    m.fin([[-0.4, 0.3], [-2.0, 2.3], [-2.7, 2.2], [-2.3, 0.3]], 0, 0.16, 0);
    m.fin([[-0.8, -0.2], [-2.1, -1.7], [-2.6, -1.6], [-2.3, -0.2]], 0, 0.12, 3);
    m.box(0.5, 0.42, 0, 1.2, 0.12, 0.26, 5);
    for (let i = 0; i < 3; i++) ports(m, -2.2, -1.5, 0.75 + i * 0.4, 0.1, 2, 0.1);
    m.gun(2.52, -0.2, 0, 2.0, 0.08);
  },
};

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
// The hulls drawn by hand, each in its own units. All are brought to one scale: a hull reaches just past
// its ship's radius, as the fleet hulls do.
const BY_HAND = new Set(Object.values(MODELS)), REACH = 1.08;
function buildModel(fn, detail, radius = 4) {
  const m = builder(detail, radius * 0.16);
  fn(m);
  const data = m.done();
  let extent = 0;
  if (BY_HAND.has(fn)) for (let i=0;i<data.length;i+=7) extent = Math.max(extent, Math.hypot(data[i], data[i+2]) / REACH);
  else if (fn.draftHull) for (let i=0;i<data.length;i+=7)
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
