// Writes src/sockets.js: where every gun of the fleet ships sits, read off the hulls themselves,
// so that shots leave the barrels you can see.  Run after changing a hull:  node tools/sockets.cjs
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

// Muzzles that are not turrets, in hull space (100 units long, +x forward): one list per weapon.
// null leaves that weapon to the turrets.
const both = (...p) => p.flatMap(([x, y, z]) => [[x, y, -z], [x, y, z]]);
const FIXED = {
  longbow: [[[51, 2.6, 0]]],
  // staggered between the arms: top, then the other arm's lower gun, and back
  vengeance: [[[49, 8.6, -41], [49, -9.4, 41], [49, -9.4, -41], [49, 8.6, 41]]],
  sovereign: [[[47, 1.4, 0]], both([-24, 8, 27.6], [-33, 8, 27.6])],
  delta_sabre: [both([-11, 1.6, 18.6], [-11, 1.6, 21.6])],
  gravedigger: [[[42, -0.4, 19]]],
  tuning_fork: [both([47, 0.4, 7.4], [44, 2, 12.6])],
  trident_mass: [both([-30, 4.4, 17], [-24, 4.4, 17]), both([-8, 1.8, 16], [-2, 1.8, 16])],
  orbital_hammer: [[[53, -0.6, 0]], both([-20, 8.4, 14], [-28, 8, 20])],
  siege_barge: ['house'],
  warhound: [[[5, 6.6, -6.6], [5, 9.6, -6.6], [5, 6.6, -9.4], [5, 9.6, -9.4], [5, 6.6, -12.2], [5, 9.6, -12.2]]],
  stingray: [both([-10, -6.6, 9], [-5.6, -6.6, 9], [-1.2, -6.6, 9], [3.2, -6.6, 9])],
  citadel: [null, both([-10, -5.4, 30], [7, -5.4, 30], [24, -5.4, 30])],
  warden_keel: [null, both([-8, 10.4, 9], [2, 12.4, 10], [-27, 15.4, 11])],
  glider: [[[53, -2.6, 0], ...both([39, -6, 8])]],
  talon: [both([52, 0.6, 22]), [[41, -1.7, 0]]],
  hookbill: [[[47, 0, 0]], both([52, 0.4, 11])],
  alien_maw: [[[18, 0, 0]]],
  split_crown: [[[54, -4.4, 0]], both([-23, 28.5, 11.1], [-4, 32.2, 11]), both([15, 29.1, 11.1], [32, 21.7, 11.3])],
  tide_sovereign: [[[54, -5, 0]], [[8, 19.6, 0]], both([15, 13, 3], [8, 16, 2.6]), both([-26, 20, 4], [-17, 20, 4])],
  mender_bloom: [[[48, -4, 0]], both([22, -2, 24]), both([0, -2, 31], [-20, 0, 30])],
  spire_anchor: [[[4, 7.6, 0]], both([4, 18, 24.6]), both([43, 13, 12])],
  broken_ring: [[[54, 0, 0]], both([31, 1.8, 12.4]), both([-15, 2.6, 21.5])],
  orchid: [[[45, -5.4, 4.4]], [[45, -5.4, -4.4]], both([8, 8, 27]), both([-36, 12, 39])],
  trisk: [[[53, 0, 0], ...both([37, 2, 17])]],
  wasp_queen: [[[37, -0.4, 0.4]], [[-6, 7, 17], [10, 5, 15], [2, 9, 12]]],
  bloat_ray: [[[52, -1, 0]]],
  sabre_ray: [[[53, -2.8, 0]], both([12, 4.4, 22]), both([-38, 4.6, 41])],
  stingtail: [[[53, 0, 0], ...both([48, 0, 3.6])]],
  bellflower: [[[54, 0, 0]], both([47, 0.4, 3.6]), both([20, 3, 15])],
  sun_lance: [[[53, 0, 0]], [[51, 0.4, 12]], both([24, 4.4, 14.8]), both([-8, 3, 24])],
  needlefish: [both([54, 0, 5])],
  shroud: [both([46, 0.6, 4.5], [51, 0.6, 13], [38, 0.6, 21.5])],
  phase_leaper: [[[54, 0, 0]], both([38, 3.4, 14.5]), both([-14, 8.6, 22])],
  gravity_snare: [[[54, 0, 0]], both([54, 0.4, 9]), both([14, 4, 21])],
  dread_maw: [[[40, -1.4, 0]], both([18, 7, 11.6]), both([5, 3, 14]), both([-24, 22, 9])],
  thorn_cathedral: [[[50, 0.2, 0]], both([53, 0, 11]), both([55, 0, 4]), both([34, -4, 9])],
  // staggered between the fists, as on the vengeance
  ravager: [[[47, 7, -36], [47, -7, 36], [47, -7, -36], [47, 7, 36]], both([8, 31, 4]), both([12, -30, 5])],
  brood_ark: [[[47, -4, 4]], [[47, -4, -4]], both([-17, 28, 11]), both([-27, -4, 27])],
  eclipse_gate: [[[55, 0, 0]], [[-6, 1, 0]], both([57, 0, 3]), both([-4, 1, 30])],
  basilisk: [[[47, 33, 0]], both([52, 0.6, 15.4]), both([45, -29.4, 12.4]), both([-8, 56, 27])],
  obelisk: [[[50, 0, 0]], both([54, -1, 5.4]), both([46, 9.2, 3.4]), both([46, -8.2, 3.4])],
  umbra: [null, both([-38, 6.8, 4.6], [-34.6, 7.9, 4.6])],
  widow: [[[54, 2, -13], [46, 0, 29], [46, 0, -29], [54, 2, 13]], both([31, 1.4, 2.4]), both([16, -8, 46])],
};

function sockets(DATA, hulls) {
  const out = {}, tidy = (v) => Math.round(v * 100) / 100;
  for (const ship of Object.values(DATA.ships)) {
    const id = Object.keys(DATA.ships).find((k) => DATA.ships[k] === ship);
    if (!hulls.has(id)) continue;
    const fixed = FIXED[id] || [], { mounts } = hulls.shape(id, 0);
    const guns = mounts.map((m, i) => ({ m, i, row: [m.p[0], m.p[1] + (m.down ? -1.9 : 1.9) * m.k, m.p[2], (2.6 + m.len) * m.k, Array.from({ length: m.guns }, (_, b) => tidy((b - (m.guns - 1) / 2) * (m.guns > 2 ? 0.95 : 1.25) * m.k)), i].map((v) => (Array.isArray(v) ? v : tidy(v))) }));
    // twins on either side go together, the largest first
    const groups = [];
    for (const g of guns.sort((a, b) => b.m.k - a.m.k || a.i - b.i)) {
      const twin = groups.find((q) => q.length === 1 && Math.abs(q[0].m.p[0] - g.m.p[0]) < 0.1 && Math.abs(q[0].m.p[2] + g.m.p[2]) < 0.1 && Math.abs(q[0].m.p[1] - g.m.p[1]) < 0.1);
      if (twin) twin.push(g); else groups.push([g]);
    }
    const slots = ship.weapons.map((_, i) => i).filter((i) => !fixed[i]), rows = ship.weapons.map((_, i) => (fixed[i] ? (fixed[i] === 'house' ? [[-4, 13.6, 0, 55, [0], -1]] : fixed[i].map((p) => p.map(tidy))) : []));
    // every turret fires: a ship whose only gun is fixed also shoots from its turrets when the target is off the bow
    if (id === 'gravedigger') slots.push(0);
    if (slots.length > groups.length && groups.length) groups.splice(0, 1, ...(groups[0].length > 1 ? groups[0].map((g) => [g]) : [groups[0]]));
    groups.forEach((g, n) => { const slot = slots[Math.floor(n * slots.length / Math.max(groups.length, slots.length))]; if (slot !== undefined) for (const q of g) rows[slot].push(q.row); });
    rows.forEach((r, i) => { if (!r.length) throw Error(`${id}: weapon ${i + 1} (${ship.weapons[i].weapon}) has no muzzle`); });
    out[id] = rows;
  }
  return out;
}
const loadHulls = () => new Function(`${['kit', 'human', 'alien', 'stations', 'hull'].map((f) => read(`src/fleet/${f}.js`)).join('\n')};return fleetHulls()`)();
module.exports = { sockets, loadHulls };

if (require.main === module) {
  const { DATA } = require('../dist/rules.cjs');
  const table = sockets(DATA, loadHulls());
  writeFileSync(path.join(root, 'src/sockets.js'), `// Written by tools/sockets.cjs from the hulls. Do not edit by hand.
// For each weapon its muzzles in hull space: [x, y, z] is fixed, [x, y, z, reach, barrels, turret] turns.
const SOCKETS = {\n${Object.entries(table).map(([id, rows]) => `  ${id}: ${JSON.stringify(rows)},`).join('\n')}\n};\n`);
  console.log(Object.keys(table).length, 'ships');
}
