// Draws the roster with plain WebGL, so the page works without WebGPU.
// colours: hull, accent, engine glow, dark metal, trim glow, glass
const LOOKS = {
  core: ['#8b93a0', '#4f7fb8', '#9fd8ff', '#4a5260', '#ffb347', '#1c3550'],
  line: ['#aab3c4', '#2f5596', '#9fd8ff', '#5d6880', '#ffb347', '#16263f'],
  black: ['#4a505b', '#2b2f37', '#ff9d3c', '#343944', '#ffa726', '#0f1a26'],
  militia: ['#6d7446', '#e0a81e', '#ffc36b', '#2b2a22', '#ffd24a', '#22301f'],
  engineers: ['#8a7b6c', '#c2632f', '#8fe0ff', '#3b332e', '#ffb347', '#1f3038'],
  acore: ['#5a3a96', '#8a5cd0', '#6ff3ff', '#2a1c4a', '#6ff3ff', '#9fe8ff'],
  zealots: ['#bfb18f', '#d0a23c', '#ffe29a', '#6b5630', '#ffcf5a', '#fff2c4'],
  artisans: ['#1f8a8a', '#7a6fd0', '#a8fff0', '#10403f', '#7dffd8', '#d0fff6'],
  swarm: ['#7d1f2b', '#b8432f', '#ff8a5c', '#33101a', '#ff6a4a', '#ffc0a0'],
  blades: ['#3b2668', '#1d1638', '#6ff3ff', '#18102e', '#4fe8ff', '#7fd8ff'],
};
// [faction, group, look, ships: [id, name, class, description]]
const ROSTER = [
  ['Human navy', 'Core', 'core', [['sparrow', 'Dart', 'Fighter', 'Needle nose and small clipped wings.'], ['halberd', 'Anvil', 'Bomber', 'Heavy delta with a torpedo under its belly.'], ['sentinel', 'Sawback', 'Corvette', 'Stepped armour plates down a narrow spine.'], ['resolve', 'Longbow', 'Frigate', 'Long hull wrapped round a spinal mass driver.'], ['dawnbringer', 'Sovereign', 'Capital ship', 'Split hammer bow, long waist, huge engines.']]],
  ['Human navy', 'Line Navy', 'line', [['hammerhead', 'Hammerhead', 'Frigate', 'Wide armoured prow, slim neck, heavy drive block.'], ['trident_mass', 'Trident Mass', 'Capital ship', 'Three gun hulls bolted together.'], ['orbital_hammer', 'Orbital Hammer', 'Capital ship', 'Built round one planet-cracking cannon.'], ['siege_barge', 'Siege Barge', 'Specialist', 'Locks down on anchor legs to shell bases.']]],
  ['Human navy', 'Black-ops', 'black', [['delta_sabre', 'Delta Sabre', 'Fighter', 'Flat angular delta with internal missile bays.'], ['gravedigger', 'Gravedigger', 'Bomber', 'One oversized nuke under a split nose.'], ['nightjar', 'Nightjar', 'Corvette', 'Faceted stealth hull with a hidden drive.'], ['tuning_fork', 'Tuning Fork', 'Frigate', 'Split bow that charges its gun between the prongs.']]],
  ['Human navy', 'Colonial Militia', 'militia', [['warhound', 'Warhound', 'Corvette', 'Forked bow holding a rail gun.'], ['stingray', 'Stingray', 'Bomber', 'Flying wing that drops mines.'], ['brickwork', 'Brickwork', 'Frigate', 'Slab-sided assault ship with a belly hangar.'], ['drop_carrier', 'Drop Carrier', 'Specialist', 'Clamps on to board and capture.'], ['minelayer', 'Minelayer', 'Specialist', 'Stern racks that seed a minefield.']]],
  ['Human navy', 'Fleet Engineers', 'engineers', [['field_tender', 'Field Tender', 'Specialist', 'Repair ship with welding booms.'], ['flak_barge', 'Flak Barge', 'Specialist', 'Point defence on every side.'], ['citadel', 'Citadel', 'Capital ship', 'Broad carrier with twin flight decks.'], ['warden_keel', 'Warden Keel', 'Capital ship', 'Deep keel, side hangars, bridge aft.']]],
  ['Alien fleet', 'Core', 'acore', [['glider', 'Glider', 'Fighter', 'Bulbous cockpit between two curved wings.'], ['maw', 'Maw', 'Bomber', 'Crescent mouth that spits torpedoes.'], ['talon', 'Talon', 'Corvette', 'Forward-curving pincers with beam emitters.'], ['split_crown', 'Split Crown', 'Frigate', 'Two prongs around a plasma lance.'], ['tide_sovereign', 'Tide Sovereign', 'Capital ship', 'Vast smooth flagship with a hooded bow.']]],
  ['Alien fleet', 'Zealots', 'zealots', [['stingtail', 'Stingtail', 'Fighter', 'Forward claws and a long whip tail.'], ['hookbill', 'Hookbill', 'Corvette', 'Beak bow with a single heavy beam.'], ['bellflower', 'Bellflower', 'Frigate', 'Petals open to fire a wide beam.'], ['sun_lance', 'Sun Lance', 'Capital ship', 'Three blades converge on a ship-killing beam.']]],
  ['Alien fleet', 'Artisans', 'artisans', [['mender_bloom', 'Mender Bloom', 'Specialist', 'Jellyfish healer trailing repair tendrils.'], ['spire_anchor', 'Spire Anchor', 'Specialist', 'Deploys into a shield pylon.'], ['broken_ring', 'Broken Ring', 'Frigate', 'Open ring around a floating reactor core.'], ['orchid', 'Orchid', 'Capital ship', 'Layered petals that unfurl to bombard.']]],
  ['Alien fleet', 'Vassal Swarm', 'swarm', [['trisk', 'Trisk', 'Fighter', 'Three curved blades that spin.'], ['wasp_queen', 'Wasp Queen', 'Corvette', 'Pinched waist and a swollen abdomen.'], ['bloat_ray', 'Bloat Ray', 'Bomber', 'Broad ray that lobs a burning orb.'], ['sabre_ray', 'Sabre Ray', 'Frigate', 'Manta with drone slots in the wings.']]],
  ['Alien fleet', 'Silent Blades', 'blades', [['needlefish', 'Needlefish', 'Fighter', 'Thin lance with a ring drive.'], ['shroud', 'Shroud', 'Bomber', 'Flat cloaking bomber, nearly all wing.'], ['phase_leaper', 'Phase Leaper', 'Specialist', 'Blinks to raid the back line.'], ['gravity_snare', 'Gravity Snare', 'Specialist', 'Forked puller that drags ships in.']]],
];
const SHIPS = ROSTER.flatMap(([faction, group, look, list]) => list.map(([id, name, cls, text]) => ({ id, name, cls, text, faction, group, look, alien: faction === 'Alien fleet' })));
const $ = (id) => document.getElementById(id);
const canvas = $('view');
const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, alpha: true });

const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
const program = gl.createProgram();
gl.attachShader(program, shader(gl.VERTEX_SHADER, `attribute vec3 p,n;attribute float m;uniform mat4 mvp;uniform mat3 rot;uniform vec3 col[6];varying vec3 vn,vc,vp;varying float glow;
void main(){int i=int(m+.5);vc=col[0];for(int k=1;k<6;k++)if(i==k)vc=col[k];glow=(i==2||i==4)?1.:0.;vn=rot*n;vp=p;gl_Position=mvp*vec4(p,1.);}`));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `precision mediump float;varying vec3 vn,vc,vp;varying float glow;uniform float panels;
void main(){vec3 n=normalize(vn);if(n.z<0.)n=-n;
if(glow>.5){gl_FragColor=vec4(vc*1.15+.12,1.);return;}
float key=max(dot(n,normalize(vec3(-.45,.7,.55))),0.),fill=max(dot(n,normalize(vec3(.8,-.2,.35))),0.);
vec3 cell=floor(vp*13.);float v=fract(sin(dot(cell,vec3(12.9,78.2,37.7)))*437.5);
vec3 c=vc*(1.-panels*v*.14);
vec3 lit=c*(.24+.85*key)+vec3(.25,.4,.7)*fill*.3*(c+.2)+pow(max(dot(n,normalize(vec3(-.25,.4,.9))),0.),24.)*.3+pow(1.-n.z,3.)*vec3(.16,.24,.4);
gl_FragColor=vec4(lit,1.);}`));
gl.linkProgram(program);
gl.useProgram(program);
const attr = Object.fromEntries(['p', 'n', 'm'].map((a) => [a, gl.getAttribLocation(program, a)]));
const uni = Object.fromEntries(['mvp', 'rot', 'col', 'panels'].map((u) => [u, gl.getUniformLocation(program, u)]));
gl.enable(gl.DEPTH_TEST);

// average normals where faces meet gently, so curved hulls shade smoothly
function smoothNormals(d, limit) {
  const at = new Map(), key = (i) => `${Math.round(d[i] * 200)},${Math.round(d[i + 1] * 200)},${Math.round(d[i + 2] * 200)}`;
  for (let i = 0; i < d.length; i += 7) { const k = key(i); (at.get(k) || at.set(k, []).get(k)).push(i); }
  const out = d.slice();
  for (const list of at.values()) for (const i of list) {
    let x = 0, y = 0, z = 0;
    for (const j of list) {
      const dot = d[i + 3] * d[j + 3] + d[i + 4] * d[j + 4] + d[i + 5] * d[j + 5];
      const s = Math.abs(dot) > limit ? Math.sign(dot) : 0;
      x += s * d[j + 3]; y += s * d[j + 4]; z += s * d[j + 5];
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i + 3] = x / l; out[i + 4] = y / l; out[i + 5] = z / l;
  }
  return out;
}
const built = {};
function mesh(ship) {
  if (built[ship.id]) return built[ship.id];
  const m = builder(true, 0);
  (MODELS[ship.id] || DRAFTS[ship.id])(m);
  const data = m.done(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < data.length; i += 7) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], data[i + k]); hi[k] = Math.max(hi[k], data[i + k]); }
  // centre it and fit it in a sphere of radius 1
  const mid = lo.map((v, k) => (v + hi[k]) / 2);
  let r = 0;
  for (let i = 0; i < data.length; i += 7) r = Math.max(r, Math.hypot(data[i] - mid[0], data[i + 1] - mid[1], data[i + 2] - mid[2]));
  for (let i = 0; i < data.length; i += 7) for (let k = 0; k < 3; k++) data[i + k] = (data[i + k] - mid[k]) / r;
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, smoothNormals(data, ship.alien ? 0.6 : 0.95), gl.STATIC_DRAW);
  return (built[ship.id] = { buffer, count: data.length / 7 });
}
function draw(ship, yaw, pitch, zoom, w, h) {
  const { buffer, count } = mesh(ship);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // turn about the vertical axis, then tip towards the eye
  const r = [[cy, 0, sy], [sp * sy, cp, -sp * cy], [-cp * sy, sp, cp * cy]];
  const D = 4.2, f = 3.3 * zoom, asp = w / h, fx = f / Math.max(asp, 1), fy = f * asp / Math.max(asp, 1);
  const near = 0.5, far = 9, a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
  const mvp = new Float32Array(16);
  for (let c = 0; c < 3; c++) mvp.set([fx * r[0][c], fy * r[1][c], a * r[2][c], -r[2][c]], c * 4);
  mvp.set([0, 0, -a * D + b, D], 12);
  gl.uniformMatrix4fv(uni.mvp, false, mvp);
  gl.uniformMatrix3fv(uni.rot, false, new Float32Array([r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]]));
  gl.uniform3fv(uni.col, LOOKS[ship.look].flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)));
  gl.uniform1f(uni.panels, ship.alien ? 0.25 : 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [['p', 3, 0], ['n', 3, 12], ['m', 1, 24]]) { gl.enableVertexAttribArray(attr[name]); gl.vertexAttribPointer(attr[name], size, gl.FLOAT, false, 28, offset); }
  gl.drawArrays(gl.TRIANGLES, 0, count);
}

// the list, with a picture of each ship drawn once
canvas.width = 480; canvas.height = 360;
let faction = '';
const failed = [];
for (const [fac, group, , list] of ROSTER) {
  if (fac !== faction) {
    faction = fac;
    const title = document.createElement('h2'); title.textContent = fac; title.style.fontSize = '20px'; $('list').append(title);
    const jump = document.createElement('button'); jump.textContent = `Go to ${fac.toLowerCase()}`; jump.onclick = () => title.scrollIntoView({ behavior: 'smooth' }); $('jump').append(jump);
  }
  const head = document.createElement('h2'); head.textContent = group; $('list').append(head);
  const grid = document.createElement('div'); grid.className = 'grid'; $('list').append(grid);
  for (const [id] of list) {
    const ship = SHIPS.find((s) => s.id === id);
    const card = document.createElement('button'); card.className = 'card';
    const img = new Image(); img.alt = ship.name;
    try { draw(ship, -0.75, 0.55, 1.45, 480, 360); img.src = canvas.toDataURL(); } catch (error) { failed.push(`${id}: ${error.message}`); }
    const b = document.createElement('b'); b.textContent = ship.name;
    const small = document.createElement('small'); small.textContent = ship.cls;
    card.append(img, b, small); card.onclick = () => open(SHIPS.indexOf(ship)); grid.append(card);
  }
}
window.hangar = { ships: SHIPS.length, failed };

const VIEWS = { '3q': [-0.75, 0.5], top: [Math.PI / 2, Math.PI / 2], side: [0, 0], front: [-Math.PI / 2, 0], rear: [Math.PI / 2, 0] };
let index = -1, yaw = 0, pitch = 0, zoom = 1, spinning = true, last = 0;
const setSpin = (on) => { spinning = on; $('spin').classList.toggle('on', on); };
function show(i) {
  index = (i + SHIPS.length) % SHIPS.length;
  const s = SHIPS[index];
  $('name').textContent = s.name;
  $('info').textContent = `${s.faction} · ${s.group} · ${s.cls}. ${s.text} (${index + 1} of ${SHIPS.length})`;
  zoom = 1;
}
function open(i) { show(i); [yaw, pitch] = VIEWS['3q']; setSpin(true); $('stage').style.display = 'flex'; $('stage').insertBefore(canvas, $('info')); document.body.style.overflow = 'hidden'; requestAnimationFrame(frame); }
function close() { index = -1; $('stage').style.display = 'none'; document.body.style.overflow = ''; }
function frame(now) {
  if (index < 0) return;
  if (spinning) yaw += Math.min(0.05, (now - last) / 1000) * 0.5;
  last = now;
  const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  draw(SHIPS[index], yaw, pitch, zoom, w, h);
  requestAnimationFrame(frame);
}
const touches = new Map();
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); setSpin(false); };
canvas.onpointerup = canvas.onpointercancel = (e) => touches.delete(e.pointerId);
canvas.onpointermove = (e) => {
  const was = touches.get(e.pointerId);
  if (!was) return;
  const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const before = touches.size === 2 ? gap() : 0;
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (before) zoom = Math.max(0.6, Math.min(4, zoom * gap() / before));
  else { yaw += (e.clientX - was[0]) * 0.01; pitch = Math.max(-1.57, Math.min(1.57, pitch + (e.clientY - was[1]) * 0.01)); }
};
canvas.onwheel = (e) => { e.preventDefault(); zoom = Math.max(0.6, Math.min(4, zoom * Math.exp(-e.deltaY * 0.001))); };
for (const b of document.querySelectorAll('[data-v]')) b.onclick = () => { [yaw, pitch] = VIEWS[b.dataset.v]; setSpin(false); };
$('spin').onclick = () => setSpin(!spinning);
$('prev').onclick = () => show(index - 1);
$('next').onclick = () => show(index + 1);
$('close').onclick = close;
addEventListener('keydown', (e) => {
  if (index < 0) return;
  if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(index + 1); else if (e.key === 'ArrowLeft') show(index - 1);
});
