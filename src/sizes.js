// ============================================================================
// Ship and building sizes: everything side by side at its true scale, with a slider each.
// The percentages go into every match you start, together with the balance file.
// ============================================================================
// Slider position (0 to 1000) to percent and back. Each step changes the size by the same proportion,
// so making something half as big is as easy as making it twice as big.
const slideToSize = (at) => clamp(Math.round(SIZE_LO * (SIZE_HI / SIZE_LO) ** (at / 1000)), SIZE_LO, SIZE_HI);
const sizeToSlide = (pct) => Math.round(1000 * Math.log(pct / SIZE_LO) / Math.log(SIZE_HI / SIZE_LO));
const SIZE_GROUPS = { human: 'Human ships', alien: 'Alien ships', ships: 'All ships', humanYard: 'Human buildings', alienYard: 'Alien buildings', all: 'Everything' };
const SIZE_CLASSES = { interceptor: 'Fighters', bomber: 'Bombers', gunship: 'Corvettes', frigate: 'Frigates and cruisers', special: 'Support ships', capital: 'Capital ships', building: 'Buildings' };
const sizeView = { group: 'human', picked: null, original: false, labels: new Map(), ready: false };

function savedSizes() {
  const out = {};
  for (const [id, v] of Object.entries(store.get('sizes', null) || {})) if (sizeItem(id) && Number.isFinite(v) && v !== 100) out[id] = clamp(v, SIZE_LO, SIZE_HI);
  return out;
}
// what a new match is played with: the balance file, and these sizes
function matchBalance() {
  const file = cleanBalance(store.get('balance', null)) || { all: {}, factions: {}, units: {} }, units = { ...file.units };
  for (const [id, size] of Object.entries(savedSizes())) units[id] = { ...units[id], size };
  return cleanBalance({ ...file, units });
}
// a building has a size for each faction, as the two look nothing alike
function sizeItem(id) {
  if (Object.hasOwn(DATA.ships, id)) { const d = DATA.ships[id]; return { id, type: id, faction: d.faction, cls: d.role, name: d.name, radius: d.radius }; }
  const i = id.lastIndexOf('_'), type = id.slice(0, i), faction = id.slice(i + 1);
  if (!Object.hasOwn(DATA.structures, type) || !Object.hasOwn(DATA.factions, faction)) return null;
  const d = DATA.structures[type];
  return { id, type, faction, cls: 'building', name: d.name, radius: d.radius };
}
function sizeItems(group) {
  const ships = Object.keys(DATA.ships), yards = Object.keys(DATA.factions).flatMap((f) => Object.keys(DATA.structures).map((k) => `${k}_${f}`));
  const list = [...(/Yard/.test(group) ? [] : ships), ...(/Yard|all/.test(group) ? yards : [])].map(sizeItem);
  const side = /^(human|alien)/.exec(group)?.[0], order = Object.keys(SIZE_CLASSES);
  return list.filter((s) => !side || s.faction === side).sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls) || a.faction.localeCompare(b.faction) * -1);
}
const sizeLength = (item, pct) => Math.round(item.radius * 2 * pct / 10) / 10;

function applySizes() {
  const sim = G.sim;
  if (!sizeView.ready || !sim) return;
  const sizes = sizeView.original ? {} : savedSizes();
  sim.data.balance = cleanBalance({ units: Object.fromEntries(Object.entries(sizes).map(([id, size]) => [id, { size }])) });
  for (const p of sim.players) p.defs = {};
  const placed = sim.ships.filter((s) => s.sizeId);
  for (const s of placed) s.def = sim.def(s.p, s.type);
  // rows about as wide as the whole is deep, one class after another
  const gap = (s) => s.def.radius * 2.5 + 3, area = placed.reduce((a, s) => a + gap(s) ** 2, 0), width = Math.max(Math.sqrt(area) * 1.5, ...placed.map(gap));
  const rows = [];
  let row = null, cls = null;
  for (const s of placed) {
    const of = sizeItem(s.sizeId).cls;
    if (!row || row.w + gap(s) > width || (of !== cls && row.w > width * 0.6)) rows.push(row = { w: 0, d: 0, list: [] });
    row.list.push(s); row.w += gap(s); row.d = Math.max(row.d, gap(s)); cls = of;
  }
  const deep = rows.reduce((a, r) => a + r.d, 0);
  let z = -deep / 2;
  for (const r of rows) {
    let x = -r.w / 2;
    for (const s of r.list) {
      s.x = s.px = x + gap(s) / 2; s.z = s.pz = z + r.d / 2;
      x += gap(s);
    }
    z += r.d;
  }
  sizeView.extent = Math.max(width, deep * 1.3, 40);
  if (framed) framed.size = sizeView.extent * 2;
  for (const s of placed) {
    const b = sizeView.labels.get(s.id), item = sizeItem(s.sizeId), pct = sizes[item.id] || 100;
    if (b) b.lastChild.textContent = `${sizeLength(item, pct)} long${pct === 100 ? '' : ` · ${pct}%`}`;
  }
}

async function sizeLineup() {
  sizeView.ready = false;
  const group = sizeView.group;
  G.preview = true;
  G.me = 0;
  const players = Object.keys(DATA.factions).map((faction, i) => ({ faction, team: 0, color: DATA.factions[faction].color, control: 'none', name: '' }));
  await prepare({ mode: 'range', map: { ...DATA.maps.duel, size: 4000, env: 'void', nodes: [], starts: [{ x: 0, z: 0 }, { x: 60, z: 0 }] }, seed: 7, cap: 2000, custom: { ships: {}, weapons: {} }, players });
  if (currentScreen !== 'sizes' || group !== sizeView.group) return;
  G.paused = true;   // a display, not a battle: nothing flies off or lays mines
  const sim = G.sim, box = sizeLabelBox();
  box.replaceChildren();
  sizeView.labels.clear();
  let far = 0;
  for (const item of sizeItems(group)) {
    // one of each, however many fly in a squad
    const from = sim.ships.length;
    sim.spawn(players.findIndex((p) => p.faction === item.faction), item.type, far += 40, 0, 0, 1);
    const s = sim.ships[from];
    s.progress = 1; s.sizeId = item.id; s.heading = s.ph = Math.PI * 0.25;
    const b = document.createElement('button');
    b.append(item.name, document.createElement('small'));
    b.onclick = () => pickSize(item.id, true);
    box.append(b);
    sizeView.labels.set(s.id, b);
  }
  sizeView.ready = true;
  applySizes();
  const dist = sizeView.extent * 1.15 + 30;
  view.shift = -0.3;
  framed = null;
  frameCamera('sizes', sizeView.extent * 2, { x: 0, z: 0, yaw: -Math.PI / 2, pitch: 0.95, dist, wantDist: dist });
  pickSize(sizeView.picked);
}
function sizeLabelBox() {
  let box = $('sizeLabels');
  if (!box) { box = document.createElement('div'); box.id = 'sizeLabels'; document.body.insertBefore(box, $('menu')); }
  return box;
}
function pickSize(id, scroll) {
  const s = G.sim?.ships.find((q) => q.sizeId === id);
  sizeView.picked = s ? id : null;
  G.selected = new Set(s ? [s.id] : []);
  for (const [n, b] of sizeView.labels) b.classList.toggle('active', n === s?.id);
  document.querySelectorAll('#menu [data-size]').forEach((row) => {
    row.classList.toggle('active', row.dataset.size === sizeView.picked);
    if (scroll && row.dataset.size === sizeView.picked) row.scrollIntoView({ block: 'center' });
  });
}
// called every frame while an editor is open
function updateSizes() {
  if (currentScreen !== 'sizes' || !sizeView.ready) return;
  // the one you picked first, then the largest; a name that would cover another waits until you zoom in
  const taken = [], weight = (s) => (s.sizeId === sizeView.picked ? 1e6 : s.def.radius);
  for (const s of G.sim.ships.filter((q) => sizeView.labels.has(q.id)).sort((a, b) => weight(b) - weight(a))) {
    const b = sizeView.labels.get(s.id), p = project(s.x, s.y, s.z);
    b.wide ||= b.firstChild.length * 6.4 + 16;
    const top = p && p.y + Math.min(s.def.radius * p.scale * 0.8, 160) + 4;
    b.hidden = !p || taken.some((t) => Math.abs(t.x - p.x) < (t.wide + b.wide) / 2 && Math.abs(t.top - top) < 32);
    if (b.hidden) continue;
    taken.push({ x: p.x, top, wide: b.wide });
    b.style.left = `${p.x}px`; b.style.top = `${top}px`;
  }
}

function sizeReport() {
  const rows = Object.entries(savedSizes()).map(([id, pct]) => { const s = sizeItem(id); return `${s.name}, ${s.cls === 'building' ? `${s.faction} building` : s.faction} (${id}): ${pct}%, ${sizeLength(s, 100)} -> ${sizeLength(s, pct)} long`; });
  const notes = String(store.get('sizeNotes', '')).trim();
  return ['Starfall Reach sizes', ...(rows.length ? rows : ['No sizes changed']), ...(notes ? ['', 'Notes:', notes] : [])].join('\n');
}

screens.sizes = {
  side: true,
  html() {
    const sizes = savedSizes(), items = sizeItems(sizeView.group);
    const row = (key, name, value, extra = '') => `<div class="sizeRow ${extra}" ${key}><span>${esc(name)}</span><input type="range" min="0" max="1000" step="1" value="${sizeToSlide(value)}" aria-valuetext="${value}%" aria-label="${esc(name)} size"><input type="number" min="${SIZE_LO}" max="${SIZE_HI}" value="${value}" aria-label="${esc(name)} size in percent"></div>`;
    return `<h2>Ship and building sizes</h2>
      <p class="dim">Everything is shown at its true size beside the rest. Drag a slider, or type a percentage from ${SIZE_LO} to ${SIZE_HI} (100 is the original size). Double-click a slider to reset it. Click a name in the view to find its slider. Camera: WASD, Q and E or right-drag, scroll.</p>
      ${pick('sizeGroup', 'Show', sizeView.group, Object.entries(SIZE_GROUPS))}
      <label class="slider"><span>Grid size</span><input type="range" id="sizeGrid" min="10" max="200" step="5" value="${hudLayout.gridSize}"><output>${hudLayout.gridSize}</output></label>
      <label><input type="checkbox" id="sizeOriginal" ${sizeView.original ? 'checked' : ''}> Show the original sizes</label>
      ${Object.entries(SIZE_CLASSES).map(([cls, title]) => {
        const list = items.filter((s) => s.cls === cls);
        return list.length ? `<h3>${title}</h3>${row(`data-class="${cls}"`, 'All of these', 100, 'whole')}${list.map((s) => row(`data-size="${s.id}"`, s.name + (/ships|all/.test(sizeView.group) && s.cls === 'building' ? ` (${s.faction})` : ''), sizes[s.id] || 100, sizes[s.id] ? 'changed' : '')).join('')}` : '';
      }).join('')}
      <h3>Notes for Claude</h3>
      <textarea id="sizeNotes" rows="4" style="width:100%" placeholder="Anything a slider cannot say, such as: the Drydock should dwarf a frigate">${esc(store.get('sizeNotes', ''))}</textarea>
      <div class="row"><button id="sizeCopy">Copy sizes and notes</button><button id="sizeReset">Reset all</button><button data-go="editors">Back</button></div>
      <textarea id="sizeText" readonly rows="4" style="width:100%" hidden></textarea>
      <p class="dim">Saved as you go, and used in every new match you start. Online, the host's sizes are used. A bigger ship is also easier to hit and needs more room; its hull, guns and range stay the same.</p>`;
  },
  wire(root) {
    if (!sizeView.ready || !G.preview || !G.sim?.ships.some((s) => s.sizeId)) sizeLineup();
    root.querySelector('[data-key=sizeGroup]').onchange = (e) => { sizeView.group = e.target.value; sizeView.picked = null; sizeView.ready = false; showScreen('sizes'); };
    root.querySelector('#sizeGrid').oninput = (e) => { hudLayout.gridSize = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; store.set('hudLayout', hudLayout); };
    const original = root.querySelector('#sizeOriginal');
    original.onchange = () => { sizeView.original = original.checked; applySizes(); };
    // the slider under the pointer already sits where it was dragged
    const show = (row, v) => {
      const [range, number] = row.querySelectorAll('input');
      if (slideToSize(+range.value) !== v) range.value = sizeToSlide(v);
      range.setAttribute('aria-valuetext', `${v}%`);
      number.value = v;
    };
    const set = (ids, value) => {
      const sizes = savedSizes(), v = clamp(Math.round(value) || 100, SIZE_LO, SIZE_HI);
      for (const id of ids) {
        if (v === 100) delete sizes[id]; else sizes[id] = v;
        const row = root.querySelector(`[data-size="${id}"]`);
        row.classList.toggle('changed', v !== 100);
        show(row, v);
      }
      store.set('sizes', sizes);
      if (sizeView.original) sizeView.original = original.checked = false;
      applySizes();
    };
    root.querySelectorAll('.sizeRow').forEach((row) => {
      const [range, number] = row.querySelectorAll('input'), id = row.dataset.size;
      const ids = id ? [id] : sizeItems(sizeView.group).filter((s) => s.cls === row.dataset.class).map((s) => s.id);
      const put = (v) => { set(ids, v); if (!id) show(row, v); };
      range.oninput = () => { if (id) pickSize(id); put(slideToSize(+range.value)); };
      range.ondblclick = () => put(100);
      number.onchange = () => { put(clamp(Math.round(+number.value) || 100, SIZE_LO, SIZE_HI)); };
      if (id) row.onpointerdown = () => pickSize(id);
    });
    root.querySelector('#sizeNotes').oninput = (e) => store.set('sizeNotes', e.target.value.slice(0, 4000));
    root.querySelector('#sizeCopy').onclick = async (e) => {
      const out = root.querySelector('#sizeText');
      out.hidden = false; out.value = sizeReport(); out.select();
      try { await navigator.clipboard.writeText(out.value); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Press Ctrl+C to copy'; }
    };
    root.querySelector('#sizeReset').onclick = () => { store.set('sizes', {}); sizeView.original = false; applySizes(); showScreen('sizes'); };
    pickSize(sizeView.picked);
  },
};
