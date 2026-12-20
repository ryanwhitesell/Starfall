// ============================================================================
// Structure meshes, one variant per faction. Concord is round and finned,
// Dominion is hexagonal and spined. y is up; gun heads point along +X.
// ============================================================================
// Concord is round and finned, Dominion hexagonal and spined, Corsairs square and welded.
function stationKit(m, faction) {
  const round = faction === 'concord', blocky = faction === 'corsairs';
  const sides = round ? 20 : blocky ? 8 : 6;
  const lathe = m.lathe, torus = m.torus;
  const lift = (opt) => ({ n: sides, ...opt });
  return Object.assign(m, {
    lathe: (profile, mat, opt = {}) => lathe(profile, mat, lift(opt)),
    ring: (y, R, r, mat, n = round ? 48 : blocky ? 8 : 6) => torus(0, y, 0, R, r, mat, n),
    // outline is [distance from the centre, height], wound either way
    vane(c, s, pts, t, mat) {
      let area = 0, mr = 0, my = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        area += a[0] * b[1] - b[0] * a[1];
        mr += a[0] / pts.length; my += a[1] / pts.length;
      }
      const list = area < 0 ? pts.slice().reverse() : pts;
      const at = (r, y, dz) => [c * r - s * dz, y, s * r + c * dz];
      for (let i = 0; i < list.length; i++) {
        const a = list[i], b = list[(i + 1) % list.length];
        m.tri(at(mr, my, t / 2), at(a[0], a[1], 0), at(b[0], b[1], 0), mat);
        m.tri(at(mr, my, -t / 2), at(b[0], b[1], 0), at(a[0], a[1], 0), mat);
      }
    },
    // evenly spaced around the centre
    around(count, fn, turn = 0) {
      for (let i = 0; i < count; i++) {
        const a = ((i + turn) / count) * Math.PI * 2;
        fn(Math.cos(a), Math.sin(a), i);
      }
    },
    // faction flourish at a point on the rim, leaning outwards
    crest(c, s, r, y, h) {
      if (round) {
        m.lathe([[0.55, y], [0.35, y + h * 0.7], [0.05, y + h]], 0, { x: c * r, z: s * r, n: 8 });
        m.box(c * r, y + h + 0.15, s * r, 0.5, 0.3, 0.5, 4);
      } else if (blocky) {
        m.box(c * r, y + h * 0.3, s * r, h * 0.5, h * 0.6, h * 0.5, 0);
        m.box(c * r, y + h * 0.75, s * r, h * 0.2, h * 0.4, h * 0.2, 3);
        m.box(c * r, y + h, s * r, h * 0.24, h * 0.14, h * 0.24, 4);
      } else {
        m.spike([c * r, y, s * r], [c * (r + h * 0.55), y + h * 1.2, s * (r + h * 0.55)], h * 0.2, 1);
      }
    },
  });
}

// geometry below is drawn at these sizes; scaled up to the sizes in the data
const STRUCTURE_SCALE = { nexus: 1.85, nexusring: 1.85, salvage: 0.83, bastion: 1.18, bastion_head: 1.18, shipyard: 1.15, lab: 1.25, forge: 1.3, bay: 1.35, reactor: 1.25, market: 1.1 };
const TOWER_HEADS = ['pdturret', 'battery', 'bastion'];

function buildStructure(name, faction, detail) {
  const m = builder(detail, detail ? 0 : 1.4);
  const kit = stationKit(m, faction);
  STRUCTURES[name](kit, faction);
  kit.fine(() => dressStation(kit, name, faction));
  const data = m.done(), k = STRUCTURE_SCALE[name] || 1;
  for (let i = 0; i < data.length; i += 7) { data[i] *= k; data[i + 1] *= k; data[i + 2] *= k; }
  return { data, engines: [] };
}

// Close-up trim: [rim radius, deck height, how many stations round it]
const TRIM = {
  nexus: [11.4, 0.4, 16], extractor: [5.2, 0.5, 8], siphon: [3.4, 0.9, 8], salvage: [4.0, 0.3, 8], reactor: [5.2, -0.4, 12],
  lab: [6.0, 0, 12], forge: [6.2, 0.6, 10], battery: [4.2, 0.6, 8], pylon: [3.2, 0.4, 8], disruptor: [3.6, 0.5, 8],
  pdturret: [3.4, 0.6, 8], bastion: [5.4, 1.2, 12], market: [5.6, 0.2, 8],
};
function dressStation(m, name, faction) {
  const trim = TRIM[name];
  if (!trim) return;
  const [R, y, n] = trim, s = Math.max(0.6, R * 0.11);
  if (faction === 'concord') {
    // a catwalk ring hung with landing lights
    m.ring(y + s * 1.3, R * 0.86, s * 0.16, 3);
    m.around(n, (c, sn, i) => {
      m.box(c * R * 0.86, y + s * 0.6, sn * R * 0.86, s * 0.22, s * 1.4, s * 0.22, 3);
      m.box(c * R * 0.86, y + s * 1.55, sn * R * 0.86, s * 0.45, s * 0.3, s * 0.45, i % 2 ? 4 : 0);
      m.box(c * R * 1.02, y - s * 0.9, sn * R * 1.02, s * 0.3, s * 0.3, s * 0.3, 4);
    });
  } else if (faction === 'dominion') {
    // bone hooks and glowing nodules
    m.around(n, (c, sn, i) => {
      m.spike([c * R * 0.82, y, sn * R * 0.82], [c * R * 1.18, y + s * (i % 2 ? 1.6 : 3), sn * R * 1.18], s * 0.34, i % 2 ? 3 : 0);
      if (i % 2) m.lathe([[s * 0.1, y - s * 0.5], [s * 0.6, y + s * 0.1], [s * 0.1, y + s * 0.8]], 4, { x: c * R * 0.62, z: sn * R * 0.62, n: 6 });
      m.box(c * R * 0.98, y - s * 1.1, sn * R * 0.98, s * 0.28, s * 0.5, s * 0.28, 4);
    });
  } else {
    // stacked crates, fuel drums, hazard stripes and work lamps
    m.around(n, (c, sn, i) => {
      const x = c * R * 0.84, z = sn * R * 0.84;
      if (i % 3 === 0) { m.box(x, y + s * 0.5, z, s * 1.5, s, s * 1.2, 0); m.box(x, y + s * 1.35, z, s * 0.9, s * 0.7, s * 0.9, i % 2 ? 1 : 3); }
      else if (i % 3 === 1) { m.lathe([[s * 0.5, y], [s * 0.55, y + s * 1.4], [s * 0.35, y + s * 1.7]], 3, { x, z, n: 8 }); m.box(x, y + s * 1.8, z, s * 0.3, s * 0.2, s * 0.3, 1); }
      else { m.box(x, y + s * 1.1, z, s * 0.2, s * 2.2, s * 0.2, 3); m.box(x, y + s * 2.3, z, s * 0.55, s * 0.3, s * 0.55, 4); }
      m.box(c * R * 1.02, y - s * 0.6, sn * R * 1.02, s * 0.9, s * 0.35, s * 0.9, i % 2 ? 1 : 3);
    });
  }
  m.greeble(400 + name.length * 7, -R * 0.55, R * 0.55, -R * 0.55, R * 0.55, y, Math.round(R * 4), s * 0.8);
}

const STRUCTURES = {
  nexus(m, f) {
    m.lathe([[1.5, -13], [6, -9], [4.5, -5], [12, -3.4], [13.4, -1.6], [9, -0.4], [7.6, 1.6]], 0);
    m.lathe([[7.6, 1.6], [6.6, 3], [4.2, 4.4], [3.4, 8], [1.6, 11], [0.15, 19]], 3);
    m.lathe([[3.6, 5.4], [3.7, 6.2]], 4);
    m.ring(-2.4, 13.7, 0.22, 4);
    // four great vanes rising round the spire
    m.around(4, (c, s) => {
      m.vane(c, s, [[5, -3], [15.5, -2], [13, 2], [9.5, 12], [7.5, 4], [4, 3]], 1.5, 0);
      m.vane(c, s, [[9.6, 6], [9.5, 12], [8.6, 6.5]], 1.7, 1);
      // docking arms ending in armoured talons
      for (let d = 14; d <= 19; d += 2.4) m.box(c * d, -2.6, s * d, 2.0, 0.9, 2.0, 3);
      m.lathe([[0.4, -5], [2.2, -3], [2.0, -1.6], [0.2, -0.6]], 0, { x: c * 21, z: s * 21, n: 6 });
      m.vane(c, s, [[20, -2], [26, -3], [22.5, -0.6], [21.5, 3.6], [20.4, -0.8]], 0.8, 1);
      m.box(c * 21, -0.5, s * 21, 0.7, 0.3, 0.7, 4);
    }, 0.5);
    m.around(8, (c, s) => {
      m.spike([c * 11, -1, s * 11], [c * 17, 2.4, s * 17], 1.0, 3);
      m.box(c * 10.6, -0.4, s * 10.6, 1.8, 1.4, 1.8, 0);
      m.antenna(c * 6, 3, s * 6, 3.4);
    }, 0.5);
    m.around(6, (c, s) => m.crest(c, s, 10.5, -0.8, 4.4));
    m.greeble(201, -9, 9, -9, 9, -0.6, 110, 1.1);
    m.ring(-6, 6.4, 0.6, 3);
    m.ring(9.4, 3.1, 0.14, 4);
  },
  // spins slowly above the nexus
  nexusring(m, f) {
    m.ring(0, 11, 0.45, 3);
    m.ring(0.55, 11, 0.07, 4);
    m.around(3, (c, s) => {
      m.vane(c, s, [[9.6, -1.4], [13.8, 0], [9.6, 1.4], [10.6, 0]], 1.8, 0);
      m.spike([c * 12, 0, s * 12], [c * 16.5, -1.6, s * 16.5], 0.5, 1);
    });
  },
  extractor(m, f) {
    m.lathe([[2, -6], [5.6, -2.4], [6.2, -0.4], [4.2, 1]], 0);
    m.lathe([[2.8, 1], [2.0, 3.6], [0.4, 6.4]], 3);
    m.lathe([[0.15, -14], [1.1, -9], [1.8, -5]], 3, { n: 6 });
    m.ring(-0.2, 6.3, 0.16, 4);
    m.around(3, (c, s) => {
      // drilling claws biting down into the rock
      m.vane(c, s, [[3.5, 0.6], [8.6, 2.2], [10.4, -2], [9.6, -8], [8.4, -2.4], [4, -1.6]], 1.2, 0);
      m.vane(c, s, [[9.4, -3], [9.6, -8], [8.6, -3.2]], 1.4, 1);
      m.box(c * 8.2, 1.6, s * 8.2, 0.6, 0.4, 0.6, 4);
      m.crest(c, s, 4.6, 0.6, 2.8);
    }, 0.5);
  },
  siphon(m, f) {
    m.lathe([[0.8, -10], [2.4, -5], [1.6, -1], [3.6, 0.4], [1.8, 2.2]], 0);
    m.lathe([[1.3, 2.2], [0.8, 5.4], [0.1, 8]], 3);
    m.lathe([[1.15, 3.2], [1.2, 3.9]], 4);
    m.ring(1, 6.4, 0.45, 0);
    m.ring(-4, 4.2, 0.14, 4);
    m.around(4, (c, s) => {
      m.lathe([[0.4, -0.4], [1.0, 2.2], [1.7, 3.4]], 3, { x: c * 6.4, z: s * 6.4, n: 6 });
      m.box(c * 6.4, 3.5, s * 6.4, 1.3, 0.14, 1.3, 4);
      m.vane(c, s, [[1.4, 0.6], [6, 1.4], [8.8, 6], [6, 3.4], [2, 2.4]], 0.6, 0);
    }, 0.5);
  },
  shipyard(m, f) {
    // two armoured jaws with the slipway between them
    for (const z of [-8, 8]) {
      const out = Math.sign(z);
      m.armor([[-13, 2.4, 2.0, 2.2], [-8, 3.0, 2.6, 2.4], [6, 2.6, 2.2, 2.0], [16, 0.05, 0.05, 0.05, -0.6]], 0, { cz: z, cy: -1.2 });
      m.box(-1, 1.3, z, 15, 0.14, 0.3, 4);
      m.fin([[-5, 0.6], [-13, 7.5], [-10.5, 0.6]], z + out * 1.6, 0.6, 0, out * 0.2);
      m.fin([[1, 0.8], [-4, 4.6], [-2.6, 0.8]], z + out * 1.6, 0.4, 1, out * 0.2);
      for (let x = -7; x <= 9; x += 4) {
        // fangs over the slip
        m.spike([x, 0.4, z * 0.82], [x + 1.2, -0.8, z * 0.34], 0.7, 3);
        m.box(x, 0.5, z * 0.76, 0.9, 0.3, 0.6, 4);
      }
      for (let x = -9; x <= 7; x += 4) m.spike([x, -0.6, z + out * 2.2], [x - 1.6, 0.6, z + out * 5.4], 0.7, 3);
      m.greeble(210 + z, -9, 7, z - 1.4, z + 1.4, 1.0, 30, 0.7);
    }
    m.armor([[-14, 7.6, 2.6, 2.0], [-11, 8.6, 3.4, 2.4], [-8.6, 6, 1.6, 1.6]], 0, { cy: -2 });
    m.box(-11.4, 1.7, 0, 2.4, 1.2, 6, 3);
    m.box(-8.7, -1.2, 0, 0.3, 0.6, 9, 4);
    m.box(-1, -3.2, 0, 18, 0.3, 1.0, 3);
    for (const x of [-4, 2, 8]) m.box(x, -3.2, 0, 0.8, 0.3, 13, 3);
    m.antenna(-12, 2.4, 3.4, 4);
    m.antenna(-12, 2.4, -3.4, 3);
  },
  salvage(m, f) {
    m.lathe([[1.5, -6.4], [4.6, -2.4], [4.8, -0.2], [2, 1.4]], 0);
    m.ring(-0.1, 4.9, 0.14, 4);
    m.around(4, (c, s) => {
      // grappling talons
      m.vane(c, s, [[3, -0.6], [8, 3], [11.6, 1.6], [13, -4.6], [10.4, 0], [8, 1.2], [4, -1.4]], 1.0, 0);
      m.vane(c, s, [[11.8, -0.8], [13, -4.6], [10.8, -0.6]], 1.2, 1);
      m.box(c * 8.2, 3.2, s * 8.2, 0.8, 0.6, 0.8, 4);
    }, 0.5);
    m.lathe([[1.8, 1.4], [1.0, 3.4], [0.1, 5.4]], 3);
  },
  market(m, f) {
    // a trading platform: a broad deck, docking arms with cargo, and a beacon on a mast
    m.lathe([[1.4, -5.4], [5, -2.6], [6, -0.6], [3.4, 0.8]], 0);
    m.ring(-0.3, 6.1, 0.2, 4);
    m.lathe([[2.4, 0.8], [1.5, 3], [0.6, 6.2]], 3);
    m.lathe([[0.5, 5.8], [1.2, 6.8], [0.05, 8.8]], 4);
    m.around(4, (c, s) => {
      m.vane(c, s, [[3.4, -0.8], [8.2, -0.5], [8.8, 1.3], [4, 2.6]], 0.8, 0);
      m.box(c * 7.8, 0.3, s * 7.8, 2.6, 0.7, 1.7, 3);
      m.box(c * 7.8, 1.5, s * 7.8, 1.4, 1.3, 1.4, 1);
      m.box(c * 8.8, 0.8, s * 8.8, 0.35, 0.35, 0.35, 4);
    }, 0.5);
    m.antenna(-3, 0.8, 2.2, 3);
  },
  reactor(m, f) {
    m.lathe([[1.6, -9], [5.6, -3.4], [6.2, -1], [2.8, 0]], 0);
    m.lathe([[1.8, 0], [2.7, 2], [2.7, 5], [1.8, 7]], 4);
    for (const y of [1, 3.5, 6]) m.ring(y, 3.3, 0.55, 3);
    m.lathe([[2.4, 7], [3.2, 8.2], [0.3, 11.4]], 0);
    m.around(4, (c, s) => {
      // containment blades caging the core
      m.vane(c, s, [[3.6, -1], [7.6, -0.6], [5.6, 4], [5.2, 9], [3.4, 11.4], [4.2, 7], [4.2, 1]], 1.3, 0);
      m.box(c * 6.4, -0.1, s * 6.4, 0.8, 0.3, 0.8, 4);
    }, 0.5);
  },
  lab(m, f) {
    m.lathe([[2, -9.4], [6.2, -3.2], [7.2, -1], [5.4, 0.2]], 0);
    m.lathe([[4.4, 0.2], [3.8, 2], [2.4, 3.6], [0.8, 4.4]], 5);
    m.ring(0.3, 4.9, 0.18, 4);
    m.lathe([[0.5, 4.2], [0.2, 11]], 3, { n: 6 });
    m.lathe([[0.1, 10.4], [0.7, 11.2], [0.05, 12.8]], 4, { n: 6 });
    m.around(3, (c, s) => {
      m.lathe([[0.4, -2], [1.8, -0.6], [1.6, 1.6], [0.2, 3.4]], 0, { x: c * 8.4, z: s * 8.4, n: 6 });
      m.box(c * 6.6, -0.4, s * 6.6, 2.4, 0.7, 0.9, 3);
      m.box(c * 8.4, 3.0, s * 8.4, 0.4, 0.4, 0.4, 4);
      // curved horns focusing on the mast
      m.vane(c, s, [[9, 0], [10.6, 4], [8, 9], [2.6, 10.2], [7, 7.6], [8.6, 3.6], [7.6, 0.6]], 0.55, 3);
    }, 0.5);
  },
  forge(m, f) {
    m.lathe([[2.4, -8.6], [7.2, -2.4], [7.4, 0], [5.2, 0.8]], 0);
    m.lathe([[3.8, 0.8], [3.2, 1.5]], 2);
    m.ring(1.5, 4.2, 0.7, 3);
    m.around(3, (c, s) => {
      // hammer arms hunched over the furnace
      m.vane(c, s, [[4.8, 0.4], [8.4, 0.4], [9.4, 7], [5.4, 9.4], [1.4, 7], [2.4, 6], [5.4, 7], [6.4, 5]], 1.5, 0);
      m.box(c * 2.0, 6.0, s * 2.0, 1.2, 1.4, 1.2, 3);
      m.box(c * 2.0, 5.2, s * 2.0, 0.7, 0.2, 0.7, 4);
      m.spike([c * 8.6, 6, s * 8.6], [c * 12, 9.6, s * 12], 0.8, 1);
      m.crest(c, s, 7.2, 0, 3);
    }, 0.25);
    m.greeble(230, -4, 4, -4, 4, 0.6, 18, 0.7);
  },
  bay(m, f) {
    m.armor([[-7, 4.6, 0.8, 1.6], [-3, 6, 1.0, 2.0], [5, 5, 0.9, 1.8], [8, 2, 0.4, 0.6]], 0, { cy: -1.4 });
    m.box(0, -3.8, 0, 7, 2.4, 5, 3);
    for (const x of [-4.5, 4.5]) {
      for (const z of [-4.4, 4.4]) {
        m.box(x, 2, z, 1.1, 5.6, 1.1, 3);
        m.spike([x, 4.6, z], [x, 9.6, z * 1.5], 0.7, 0);
      }
      m.box(x, 4.9, 0, 1.5, 1.1, 9.6, 0);
      m.box(x, 4.15, 0, 0.5, 0.2, 3.4, 4);
      m.spike([x, 4.9, 0], [x, 2.2, 0], 0.5, 1);
    }
    m.box(0, 5.9, 0, 9, 0.6, 0.9, 3);
    m.box(0, -0.35, 0, 9, 0.16, 0.34, 4);
    m.fin([[3, 0], [8.6, 4.2], [6.4, -0.4]], 0, 0.5, 1);
    m.fin([[-3, 0], [-8.6, 4.2], [-6.4, -0.4]], 0, 0.5, 1);
    m.greeble(220, -5, 5, -4, 4, -0.5, 36, 0.8);
  },
  battery(m, f) {
    m.lathe([[2, -7.4], [4.8, -2.2], [5.2, -0.2], [3, 1.6], [2.2, 5]], 0);
    m.ring(-0.5, 5.3, 0.14, 4);
    m.around(4, (c, s) => m.vane(c, s, [[2.6, -1], [7.4, -1.6], [5.6, 0.8], [3.2, 4.2]], 1.0, 0), 0.5);
  },
  battery_head(m, f) {
    m.box(0, 6, 0, 2.2, 2.0, 1.8, 3);
    for (const z of [-2.7, 2.7]) {
      // slanted missile racks
      m.armor([[-2.8, 1.3, 1.5, 1.2], [0.4, 1.5, 1.6, 1.3], [2.3, 1.3, 1.3, 1.2]], 0, { cy: 7.4, cz: z });
      for (const dy of [-0.55, 0.55]) for (const dz of [-0.55, 0.55]) m.box(2.45, 7.4 + dy, z + dz, 0.2, 0.6, 0.6, 4);
      m.fin([[-0.6, 8.6], [-4.4, 11], [-2.8, 8.4]], z, 0.3, 1, z * 0.04);
      m.box(0, 6.4, z * 0.5, 1.0, 0.6, 1.6, 3);
    }
  },
  pylon(m, f) {
    m.lathe([[1.5, -8.4], [4.2, -2.2], [3.8, 0], [1.6, 1.2]], 0);
    m.lathe([[1.1, 1.2], [0.5, 10], [0.15, 12]], 3);
    m.lathe([[0.1, 11.2], [1.5, 13], [0.1, 15.4]], 4, { n: 6 });
    for (const [y, r] of [[3.4, 2.4], [6.4, 1.8], [9, 1.3]]) m.ring(y, r, 0.12, 4);
    m.around(3, (c, s) => m.vane(c, s, [[1.2, 0], [5.6, 0.4], [4.4, 5], [4.6, 11], [2.6, 15], [3, 8], [1.4, 3]], 0.7, 0), 0.5);
  },
  disruptor(m, f) {
    m.lathe([[1.5, -8.4], [4.6, -2.2], [4.2, 0], [2, 1.2]], 0);
    m.around(4, (c, s) => {
      m.vane(c, s, [[2, 0], [5.8, 1], [6.4, 7], [2.4, 12.6], [4, 7], [3.4, 3]], 0.9, 0);
      m.spike([c * 5.4, 6, s * 5.4], [c * 9, 8.6, s * 9], 0.6, 1);
    }, 0.5);
    m.lathe([[0.15, 3.2], [1.9, 6], [0.15, 8.8]], 4, { n: 6 });
  },
  drydock(m, f) {
    for (const z of [-17, 17]) {
      const out = Math.sign(z);
      m.armor([[-25, 3.6, 3.4, 4.0], [-20, 5, 4.4, 4.4], [14, 4.2, 3.6, 3.8], [31, 0.05, 0.05, 0.05, -1.4]], 0, { cz: z, cy: -3 });
      m.box(-2, 1.55, z, 33, 0.2, 0.5, 4);
      m.fin([[-12, 0], [-27, 15], [-22, 0]], z + out * 2.6, 1.1, 0, out * 0.22);
      m.fin([[2, 0], [-9, 9], [-6, 0]], z + out * 3, 0.8, 1, out * 0.22);
      for (let x = -16; x <= 14; x += 6) m.spike([x, -2.4, z + out * 3.6], [x - 3, -1, z + out * 10], 1.3, 3);
      m.greeble(240 + z, -19, 14, z - 2.2, z + 2.2, 0.4, 60, 1.3);
      m.antenna(-23, 1.6, z, 7);
    }
    // ribbed claws closing over the slip
    for (let i = 0; i < 5; i++) {
      const x = -17 + i * 8.4;
      for (const z of [-1, 1]) {
        m.spike([x, 1, z * 14], [x + 0.6, 11.4, z * 9], 1.6, 0);
        m.spike([x + 0.6, 11.4, z * 9], [x + 2.2, 7.6, z * 2.2], 1.0, 3);
        m.box(x + 1.7, 8.6, z * 4, 0.7, 0.5, 1.4, 4);
        m.box(x, 0.4, z * 13.4, 2.2, 3, 2.4, 3);
      }
    }
    m.armor([[-28, 13, 4, 4], [-24, 15, 6, 5], [-20, 11, 2.4, 3]], 0, { cy: -2 });
    m.box(-27, -1, 0, 0.5, 1.4, 20, 4);
    m.armor([[-27, 4, 2.0, 0.1], [-23, 4.6, 4.0, 0.1], [-19, 1, 0.4, 0.1]], 0, { cy: 4 });
    m.box(-23, 8.2, 0, 2.4, 0.5, 5, 4);
    m.box(-2, -6.6, 0, 40, 0.6, 2.4, 3);
    for (let i = 0; i < 6; i++) m.box(-18 + i * 7.5, -6.6, 0, 1.6, 0.5, 32, 3);
  },

  pdturret(m, f) {
    m.lathe([[1.5, -6.4], [4, -2.2], [4.4, -0.2], [2.4, 1.2], [1.6, 3.6]], 0);
    m.ring(-0.5, 4.5, 0.12, 4);
    m.around(4, (c, s) => m.vane(c, s, [[2.2, -0.8], [6.2, -1.2], [4.4, 0.6], [2.4, 3.2]], 0.8, 0), 0.5);
  },
  pdturret_head(m, f) {
    m.armor([[-2.4, 1.6, 1.0, 0.7], [-0.4, 2.0, 1.5, 0.9], [2.0, 0.9, 0.6, 0.5]], 0, { cy: 4.7 });
    for (const z of [-1, 1]) {
      m.gun(6.0, 4.6, z * 0.75, 4.6, 0.26);
      m.gun(5.2, 4.6, z * 1.55, 3.8, 0.2);
      m.fin([[-0.4, 5.4], [-3.6, 7.6], [-2.2, 5.2]], z * 1.2, 0.24, 1, z * 0.04);
    }
    m.box(1.3, 5.6, 0, 1.1, 0.12, 0.7, 4);
  },
  bastion(m, f) {
    m.lathe([[2, -8.4], [5.2, -3.2], [6.4, -1], [5.6, 1], [3.4, 2.2], [2.6, 4]], 0);
    m.ring(-0.3, 6.5, 0.15, 4);
    m.around(4, (c, s) => {
      m.vane(c, s, [[3.6, -1.6], [10.6, -2.2], [8, 1.4], [6.8, 5], [5.4, 2], [3.2, 3]], 1.7, 0);
      m.vane(c, s, [[7.1, 2.4], [6.8, 5], [6.2, 2.6]], 1.9, 1);
      m.spike([c * 8, -1.6, s * 8], [c * 13.4, -0.4, s * 13.4], 1.0, 3);
    }, 0.5);
  },
  bastion_head(m, f) {
    m.armor([[-5, 2.4, 1.4, 1.0], [-2, 3.4, 2.2, 1.4], [1.6, 2.4, 1.7, 1.2], [3.8, 1.2, 0.8, 0.7]], 0, { cy: 5.8 });
    for (const z of [-0.95, 0.95]) {
      m.gun(11.4, 5.8, z, 9.4, 0.46);
      m.box(5.4, 6.45, z, 5.0, 0.12, 0.18, 4);
      m.fin([[-2, 7.2], [-7.4, 10.6], [-4.8, 7]], z * 2.2, 0.5, 0, z * 0.1);
    }
    for (let x = 4.4; x <= 8; x += 1.8) m.box(x, 5.8, 0, 0.45, 1.2, 2.9, 3);
    m.armor([[-3.6, 1.0, 0.2, 0.1], [-2, 1.1, 0.9, 0.1], [-0.4, 0.3, 0.1, 0.1]], 5, { cy: 7.9 });
  },
};
