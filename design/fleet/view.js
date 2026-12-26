// The hangar page: roster, paint, thumbnails and the close-up viewer.
const { TOOLS, ...ALIENS } = ALIEN, STATIONS = stationFleet(FLEET_KIT, TOOLS), SHAPES = { ...HUMAN, ...ALIENS, ...STATIONS };
// [side, group, ships: [id, name, class, text]]
const ROSTER = [
  ['Human navy', 'Core', [['dart', 'Dart', 'Fighter', 'A dagger of swept armour leaves around a gun spine.'], ['anvil', 'Anvil', 'Bomber', 'Broad armoured delta with twin heavy turrets on its back.'], ['sawback', 'Sawback', 'Corvette', 'Stepped plates climbing to six triple batteries.'], ['longbow', 'Longbow', 'Frigate', 'A glowing coilgun cradled in an armoured collar.'], ['vengeance', 'Vengeance', 'Cruiser', 'An upright blade of a hull with four great guns, two on each arm, firing arm by arm.'], ['sovereign', 'Sovereign', 'Capital ship', 'Split prow, six engines and tiered command decks.']]],
  ['Human navy', 'Line Navy', [['hammerhead', 'Hammerhead', 'Frigate', 'A slab hammer bow bristling with guns.'], ['trident_mass', 'Trident Mass', 'Capital ship', 'Broadside battleship with three great triple turrets.'], ['orbital_hammer', 'Orbital Hammer', 'Capital ship', 'Forked stern around an exposed plasma trench.'], ['siege_barge', 'Siege Barge', 'Specialist', 'One gigantic siege gun with a hull built under it.']]],
  ['Human navy', 'Black-ops', [['delta_sabre', 'Delta Sabre', 'Fighter', 'Twin-nacelle strike delta.'], ['gravedigger', 'Gravedigger', 'Bomber', 'An enormous nuclear missile strapped to a gun hull.'], ['nightjar', 'Nightjar', 'Corvette', 'Black faceted wedge whose whole stern is one tall line drive.', 0.3], ['tuning_fork', 'Tuning Fork', 'Frigate', 'Twin rails that charge between the prongs.']]],
  ['Human navy', 'Colonial Militia', [['warhound', 'Warhound', 'Corvette', 'Fuel drum on one side, missile racks on the other.'], ['stingray', 'Stingray', 'Bomber', 'Axe-blade wings swept off the bow.'], ['brickwork', 'Brickwork', 'Frigate', 'Slab assault lander on four swivelling lift pods.'], ['drop_carrier', 'Drop Carrier', 'Specialist', 'Single-deck assault carrier with lit side hangars.'], ['minelayer', 'Minelayer', 'Specialist', 'Two banks of silo hatches and rolling stern racks.']]],
  ['Human navy', 'Fleet Engineers', [['field_tender', 'Field Tender', 'Specialist', 'Repair ship with four docking arms and cranes.'], ['flak_barge', 'Flak Barge', 'Specialist', 'Sponson batteries down both flanks.'], ['citadel', 'Citadel', 'Capital ship', 'Two runways over a burning hangar canyon.'], ['warden_keel', 'Warden Keel', 'Capital ship', 'A fortress city with a deep armed keel.']]],
  ['Alien fleet', 'Core', [['glider', 'Glider', 'Fighter', 'A gunship-sized wasp: jaws, clawed wings and a burning, broken back.'], ['maw', 'Maw', 'Bomber', 'Great jaws shut on a star that is cracking its shell.'], ['talon', 'Talon', 'Corvette', 'Two serrated scythe wings strung to the hull with fire.'], ['split_crown', 'Split Crown', 'Frigate', 'A crown broken in two, its ten horns caging a burning heart.'], ['tide_sovereign', 'Tide Sovereign', 'Capital ship', 'A lit city grown out of a cracked, molten shell.']]],
  ['Alien fleet', 'Zealots', [['stingtail', 'Stingtail', 'Fighter', 'Crescent armour lit red from within, and a brush of whip tendrils.'], ['hookbill', 'Hookbill', 'Corvette', 'Serrated silver shears around an ember-lit spine.'], ['bellflower', 'Bellflower', 'Frigate', 'Leaf armour closed over a glowing lance.'], ['sun_lance', 'Sun Lance', 'Capital ship', 'Three barbed lances around a crimson core.']]],
  ['Alien fleet', 'Artisans', [['mender_bloom', 'Mender Bloom', 'Specialist', 'A parasol of living skin, lit by its veins, trailing healing tendrils.'], ['spire_anchor', 'Spire Anchor', 'Specialist', 'A thorned reliquary around a pearl that has cracked its case.'], ['broken_ring', 'Broken Ring', 'Frigate', 'A needle inside a shattered halo, every broken end still burning.'], ['orchid', 'Orchid', 'Capital ship', 'Carnivorous petals veined with light on a dart body.']]],
  ['Alien fleet', 'Vassal Swarm', [['trisk', 'Trisk', 'Fighter', 'Barbed fins swept off an amber-lit spine.'], ['wasp_queen', 'Wasp Queen', 'Corvette', 'A torn living hive, its open cells spilling attack drones.'], ['bloat_ray', 'Bloat Ray', 'Bomber', 'A living bomb in clawed arms, its cracked shell barely holding a molten core.'], ['sabre_ray', 'Sabre Ray', 'Frigate', 'Veined skin stretched on serrated bone.']]],
  ['Alien fleet', 'Silent Blades', [['needlefish', 'Needlefish', 'Fighter', 'Twin barbed lances on a slim, lit dart.'], ['shroud', 'Shroud', 'Bomber', 'A crest of spears around a cold green fire.'], ['phase_leaper', 'Phase Leaper', 'Specialist', 'An open cage of bronze arches filled with light.'], ['gravity_snare', 'Gravity Snare', 'Specialist', 'Scythe arms around a strung gravity core.']]],
  ['Human navy', 'New: joining the roster', [['vesper', 'Vesper', 'Frigate', 'A black flying wing whose notched stern is one line of fire.', 0.3], ['umbra', 'Umbra', 'Capital ship', 'A mountain of black facets over two tiers of line drive.', 0.3]]],
  ['Alien fleet', 'New: joining the roster', [['dread_maw', 'Dread Maw', 'Capital ship', 'A lamprey the length of a city, its ring of jaws closing on a star.'], ['thorn_cathedral', 'Thorn Cathedral', 'Capital ship', 'Silver scythes and spires hung around a caged sun.'], ['ravager', 'Ravager', 'Cruiser', 'An upright predator with a pair of plasma lances in each fist.'], ['brood_ark', 'Brood Ark', 'Capital ship', 'A brooding shell with hives down both flanks.'], ['eclipse_gate', 'Eclipse Gate', 'Capital ship', 'Broken silver rings with a needle running through them.'], ['widow', 'Widow', 'Cruiser', 'Eight silver legs reaching forward from a burning abdomen.'], ['basilisk', 'Basilisk', 'Capital ship', 'A serpent the height of a city, reared up to strike with its hood spread.'], ['obelisk', 'Obelisk', 'Capital ship', 'A cathedral stood on end: a burning spindle inside four tall scythes.']]],
  ['Human navy', 'Buildings', [["nexus_human", "Command Nexus", "Building", "Your headquarters. Everything starts here."], ["shipyard_human", "Shipyard", "Building", "Builds fighters to frigates."], ["drydock_human", "Capital Drydock", "Building", "Builds capital ships; every one of them fits inside."], ["gate_human", "Acceleration Ring", "Building", "Throws your ships across the map when they fly into it."], ["extractor_human", "Alloy Extractor", "Building", "Mines an asteroid field."], ["siphon_human", "Flux Siphon", "Building", "Draws Flux from a nebula."], ["salvage_human", "Salvage Array", "Building", "Strips wrecks for Alloy."], ["reactor_human", "Reactor", "Building", "Powers the base."], ["market_human", "Trade Hub", "Building", "Trades resources."], ["lab_human", "Laboratory", "Building", "Research."], ["forge_human", "Weapon Forge", "Building", "Weapon upgrades."], ["bay_human", "Engineering Bay", "Building", "Hull and shield upgrades."], ["pdturret_human", "Point Defence", "Building", "Shoots down fighters and missiles."], ["battery_human", "Missile Battery", "Building", "Long-range missiles."], ["bastion_human", "Heavy Bastion", "Building", "Heavy guns."], ["pylon_human", "Shield Pylon", "Building", "Shields everything near it."], ["disruptor_human", "Disruptor Spire", "Building", "Jams and slows attackers."]]],
  ['Alien fleet', 'Buildings', [["nexus_alien", "Command Nexus", "Building", "Your headquarters. Everything starts here."], ["shipyard_alien", "Shipyard", "Building", "Builds fighters to frigates."], ["drydock_alien", "Capital Drydock", "Building", "Builds capital ships; every one of them fits inside."], ["gate_alien", "Acceleration Ring", "Building", "Throws your ships across the map when they fly into it."], ["extractor_alien", "Alloy Extractor", "Building", "Mines an asteroid field."], ["siphon_alien", "Flux Siphon", "Building", "Draws Flux from a nebula."], ["salvage_alien", "Salvage Array", "Building", "Strips wrecks for Alloy."], ["reactor_alien", "Reactor", "Building", "Powers the base."], ["market_alien", "Trade Hub", "Building", "Trades resources."], ["lab_alien", "Laboratory", "Building", "Research."], ["forge_alien", "Weapon Forge", "Building", "Weapon upgrades."], ["bay_alien", "Engineering Bay", "Building", "Hull and shield upgrades."], ["pdturret_alien", "Point Defence", "Building", "Shoots down fighters and missiles."], ["battery_alien", "Missile Battery", "Building", "Long-range missiles."], ["bastion_alien", "Heavy Bastion", "Building", "Heavy guns."], ["pylon_alien", "Shield Pylon", "Building", "Shields everything near it."], ["disruptor_alien", "Disruptor Spire", "Building", "Jams and slows attackers."]]],
  ['Human navy', 'New: branch buildings', [["nexus_keep", "Command Nexus: keep", "Building", "A tall armoured keep, built by the Line Navy and Fleet Engineers."]]],
  ['Alien fleet', 'New: branch buildings', [["nexus_silver", "Command Nexus: silver", "Building", "A cathedral of blades around a caged sun, built by the Zealots and Silent Blades."], ["shipyard_silver", "Shipyard: silver", "Building", "Silver ribs over a cold green light. Zealots and Silent Blades."], ["drydock_silver", "Capital Drydock: silver", "Building", "A long cage of scythes. Zealots and Silent Blades."]]],
];
// gunmetal, second armour, markings, shell, shell sheen, blade metal
const BATTLE = ['#46484c', '#42443a', '#bdbdb5', '#4a3576', '#6d3f94', '#7c766f'];
const PAINT = {
  'Line Navy': ['#8f98a8', '#22396a', '#dfe3ea'], 'Black-ops': ['#26282d', '#1c1d21', '#c06f12'], 'Colonial Militia': ['#55593b', '#6a6330', '#d9a21c'], 'Fleet Engineers': ['#675d54', '#94431d', '#cfc6b6'],
  Zealots: [0, 0, 0, '#a08f68', '#c79a3e', '#cdbf98'], Artisans: [0, 0, 0, '#125a5e', '#2f7f9a', '#4f8f8c'], 'Vassal Swarm': [0, 0, 0, '#631620', '#8d3524', '#8a4038'], 'Silent Blades': [0, 0, 0, '#1b1838', '#25407c', '#4a4c78'],
};
const SHIPS = ROSTER.flatMap(([side, group, list]) => list.map(([id, name, cls, text, tone = 1]) => ({ id, name, cls, text, tone, side, group })));
const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
let paint = 'battle';
const finish = (s) => BATTLE.flatMap((h, i) => lin((paint === 'faction' && PAINT[s.group]?.[i]) || h).map((v) => (i < 2 ? v * s.tone : v)));
const backdrop = (s) => (s.side === 'Human navy' ? [0.022, 0.036, 0.07] : [0.034, 0.024, 0.07]);
const seedOf = (id) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
const shape = (s) => {
  const k = kit(seedOf(s.id)); SHAPES[s.id](k);
  const gun = SHAPES[s.id.replace('_', '_head_')] || (/_(silver|keep)$/.test(s.id) && SHAPES[s.id.replace('_', 'ring_')]);   // turning parts are meshes of their own
  if (s.cls === 'Building' && gun) gun(k);
  SHAPES[s.id.replace('_', '_still_')]?.(k);
  const built = k.done();
  for (let i = 6; i < built.data.length; i += STRIDE) if (built.data[i] === 24) built.data[i] = 3;   // barrels are cold here
  return built;
};

const $ = (id) => document.getElementById(id), canvas = $('view');
let R = null, why = '';
try { R = renderer(canvas); } catch (e) { why = e.message; }
const failed = [], cards = [];
if (!R) $('note').textContent = `The 3D view needs WebGL2 with float textures, which this browser is not providing. Try Chrome or Edge with hardware acceleration on. ${why}`;

const list = $('list');
let filter = 'All';
for (const f of ['All', 'Human navy', 'Alien fleet', 'Buildings', 'New']) { const b = document.createElement('button'); b.textContent = f; b.setAttribute('aria-pressed', f === filter); b.onclick = () => { filter = f; for (const x of $('filters').children) x.setAttribute('aria-pressed', x === b); for (const s of list.children) s.hidden = f !== 'All' && s.dataset.side !== f && !(f === 'Buildings' ? /buildings/i.test(s.dataset.group) : f === 'New' && s.dataset.group.startsWith('New')); }; $('filters').append(b); }
for (const [side, group, ships] of ROSTER) {
  const sec = document.createElement('section'); sec.dataset.side = side; sec.dataset.group = group;
  const h = document.createElement('h2'); h.innerHTML = `${group} <span>${side}</span>`;
  const grid = document.createElement('div'); grid.className = 'grid'; sec.append(h, grid); list.append(sec);
  for (const [id] of ships) {
    const s = SHIPS.find((q) => q.id === id), b = document.createElement('button'); b.className = 'card';
    const c = document.createElement('canvas'); c.width = 640; c.height = 400; c.setAttribute('aria-hidden', 'true');
    const t = document.createElement('span'); t.innerHTML = `<b>${s.name}</b><small>${s.cls}</small>`; b.append(c, t); b.onclick = () => open(SHIPS.indexOf(s)); grid.append(b); cards.push({ s, c, done: false });
  }
}
// thumbnails, one per frame, resting while a ship is open
let index = -1, busy = false;
const TALL = new Set(['basilisk', 'obelisk']);   // taller than they are long: stand further back
const thumbs = () => {
  if (!R || index >= 0) { busy = false; return; }
  const next = cards.find((c) => !c.done); if (!next) { busy = false; return; }
  busy = true; next.done = true;
  try { const m = R.upload(shape(next.s)); R.draw(m, { yaw: 0.66, pitch: 0.56, zoom: next.s.cls.startsWith('Building') ? 1 : TALL.has(next.s.id) ? 0.92 : 1.32, w: 640, h: 400, ss: 2, fin: finish(next.s), back: backdrop(next.s), power: 1 }); next.c.getContext('2d').drawImage(canvas, 0, 0); R.free(m); } catch (e) { failed.push(`${next.s.id}: ${e.message}`); }
  requestAnimationFrame(thumbs);
};
const redo = () => { cards.forEach((c) => { c.done = false; }); if (!busy) thumbs(); };
$('paint').onchange = (e) => { paint = e.target.value; $('paint2').value = paint; redo(); };
$('paint2').onchange = (e) => { paint = e.target.value; $('paint').value = paint; cards.forEach((c) => { c.done = false; }); };

const VIEWS = { Angle: [0.66, 0.5], Top: [0, 1.5707], Side: [0, 0.02], Front: [1.5707, 0.12], Rear: [-1.5707, 0.2], Below: [0.5, -0.7] };
let mesh = null, yaw = 0, pitch = 0, zoom = 1, goal = null, spin = true, power = 1, thrust = 1, last = 0, ss = 2, slow = 0, pan = [0, 0], from = null;
const setSpin = (v) => { spin = v; $('spin').setAttribute('aria-pressed', v); };
for (const v of Object.keys(VIEWS)) { const b = document.createElement('button'); b.textContent = v; b.onclick = () => { goal = VIEWS[v]; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); setSpin(false); pan = [0, 0]; }; $('views').append(b); }
const show = (i) => {
  ss = 2; slow = 0; index = (i + SHIPS.length) % SHIPS.length; const s = SHIPS[index];
  if (mesh) R.free(mesh); mesh = R.upload(shape(s)); zoom = TALL.has(s.id) ? 0.85 : 1.12; pan = [0, 0];
  $('name').textContent = s.name; $('role').textContent = `${s.cls} · ${s.group} · ${s.side}`; $('text').textContent = s.text; $('count').textContent = `${index + 1} / ${SHIPS.length} · ${Math.round(mesh.count / 3000)}k triangles`;
};
const open = (i) => { if (!R) return; from = document.activeElement; const run = index < 0; show(i); [yaw, pitch] = VIEWS.Angle; goal = null; setSpin(!matchMedia('(prefers-reduced-motion: reduce)').matches); $('stage').hidden = false; document.body.style.overflow = 'hidden'; $('close').focus(); if (run) requestAnimationFrame(frame); };
const close = () => { index = -1; R.free(mesh); mesh = null; $('stage').hidden = true; document.body.style.overflow = ''; from?.focus(); if (!busy) thumbs(); };
const frame = (now) => {
  if (index < 0) return;
  const dt = Math.min(0.05, (now - last) / 1000), gap = now - last; last = now;
  if (goal) { const k = 1 - Math.exp(-dt * 7); yaw += (goal[0] - yaw) * k; pitch += (goal[1] - pitch) * k; if (Math.abs(goal[0] - yaw) + Math.abs(goal[1] - pitch) < 0.002) goal = null; } else if (spin) yaw += dt * 0.28;
  power += (thrust - power) * Math.min(1, dt * 3);
  const box = $('stage').getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
  slow = slow * 0.9 + (gap > 34 && gap < 400 ? 1 : 0) * 0.1; if (slow > 0.8 && ss > 1) { ss -= 0.5; slow = 0; }
  const s = SHIPS[index];
  R.draw(mesh, { yaw, pitch, zoom, w, h, ss: Math.max(0.75, Math.min(ss, Math.sqrt(7e6 / (w * h)))), fin: finish(s), back: backdrop(s), power: power < 0.01 ? 0 : power, time: now / 1000, pan });
  requestAnimationFrame(frame);
};
const touch = new Map();
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); setSpin(false); goal = null; };
canvas.onpointerup = canvas.onpointercancel = (e) => touch.delete(e.pointerId);
canvas.oncontextmenu = (e) => e.preventDefault();
const setZoom = (z) => { zoom = Math.max(0.6, Math.min(9, z)); };
canvas.onpointermove = (e) => {
  const was = touch.get(e.pointerId); if (!was) return;
  const gap = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; }, before = touch.size === 2 ? gap() : 0, dx = e.clientX - was[0], dy = e.clientY - was[1];
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (before) setZoom(zoom * gap() / before);
  else if (e.buttons & 2 || e.shiftKey) { const k = mesh.rad * 2 / zoom / Math.min(canvas.clientHeight, canvas.clientWidth); pan = [pan[0] - dx * k, pan[1] + dy * k]; }
  else { yaw -= dx * 0.008; pitch = Math.max(-1.5707, Math.min(1.5707, pitch + dy * 0.008)); }
};
canvas.onwheel = (e) => { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0012)); };
$('spin').onclick = () => setSpin(!spin);
$('engines').onclick = () => { thrust = thrust ? 0 : 1; $('engines').setAttribute('aria-pressed', !!thrust); };
$('prev').onclick = () => show(index - 1); $('next').onclick = () => show(index + 1); $('close').onclick = close;
addEventListener('keydown', (e) => { if (index < 0 || e.target.tagName === 'SELECT') return; if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(index + 1); else if (e.key === 'ArrowLeft') show(index - 1); });
window.hangar = { ships: SHIPS.length, failed, left: () => cards.filter((c) => !c.done).length, look: (y, p, z) => { yaw = y; pitch = p; zoom = z; goal = null; setSpin(false); }, open };
thumbs();
