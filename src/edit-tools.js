// What every editor shares: undo and redo, the bar that stays in view, camera views,
// typed numbers and the firing test.
const EDIT_STEPS = 80;
const histories = {};
const EDITORS = {
  ships: { get: () => shipSpec, id: () => shipId, set: (v, id) => { shipSpec = v; shipId = id; }, show: () => showShip(), saved: 'ship' },
  weapons: { get: () => weaponDraft, id: () => weaponId, set: (v, id) => { weaponDraft = v; weaponId = id; }, show: () => firingRange(), saved: 'weapon' },
  maps: { get: () => mapDraft, id: () => mapDraft?.id, set: (v) => { mapDraft = v; }, show: () => {}, saved: 'map' },
  galaxy: { get: () => galaxyDraft, id: () => galaxyDraft?.id, set: (v) => { galaxyDraft = v; galaxyPick = Math.min(galaxyPick, v.systems.length - 1); }, show: () => {}, saved: 'galaxy' },
};
// Compares the draft with the last one seen, so every way of changing it can be undone:
// controls, random shapes, presets, loading and importing. One slider drag is one step.
function noteEdit(kind, key = '') {
  const h = histories[kind] ||= { undo: [], redo: [], now: null, saved: null, start: null, id: null, key: '', at: 0 };
  const s = JSON.stringify(EDITORS[kind].get()), id = EDITORS[kind].id(), t = performance.now();
  if (s !== h.now) {
    const same = key && key === h.key && t - h.at < 900;
    if (h.now !== null && !same) {
      h.undo.push([h.now, h.id]);
      if (h.undo.length > EDIT_STEPS) h.undo.shift();
    }
    h.redo = [];
    h.now = s;
    h.key = key;
    h.at = t;
  }
  if (h.start === null || id !== h.id) h.start = s;
  h.id = id;
  return h;
}
function markSaved(kind) {
  const before = histories[kind]?.id, h = noteEdit(kind);
  // earlier steps of a new item belong to the copy that was just saved
  if (before === null) for (let i = h.undo.length - 1; i >= 0 && h.undo[i][1] === null; i--) h.undo[i][1] = h.id;
  h.saved = h.start = h.now;
}
function stepEdit(kind, back) {
  const h = histories[kind], from = back ? h?.undo : h?.redo;
  if (!from?.length) return;
  (back ? h.redo : h.undo).push([h.now, h.id]);
  const [s, id] = from.pop();
  Object.assign(h, { now: s, id, key: '' });
  EDITORS[kind].set(JSON.parse(s), id);
  showScreen(kind);
  EDITORS[kind].show();
}
addEventListener('keydown', (e) => {
  if (!EDITORS[currentScreen] || $('menu').hidden || !(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.target.matches?.('textarea, input[type=text], input[type=number]')) return;
  const back = e.code === 'KeyZ' && !e.shiftKey, forward = e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey);
  if (!back && !forward) return;
  e.preventDefault();
  stepEdit(currentScreen, back);
});

const editBar = (kind, info = '', extra = '') => `<div class="editBar">${info}<div class="row"><button id="save">Save ${EDITORS[kind].saved}</button><button id="saveCopy" title="Keep the saved one and store this as another">Save as new</button>${extra}
  <button data-step="undo" title="Undo (Ctrl+Z)" aria-label="Undo">↶</button><button data-step="redo" title="Redo (Ctrl+Y)" aria-label="Redo">↷</button><button data-go="editors">Back</button></div></div>`;
function refreshBar(root, kind) {
  const h = histories[kind], save = root.querySelector('#save');
  root.querySelector('[data-step=undo]').disabled = !h.undo.length;
  root.querySelector('[data-step=redo]').disabled = !h.redo.length;
  const kept = h.saved === h.now;
  save.textContent = kept ? 'Saved ✓' : `Save ${EDITORS[kind].saved}`;
  save.classList.toggle('active', !kept);
}
// the value a slider returns to when it is double-clicked
function editDefault(kind, key) {
  const [group, field] = key.includes('.') ? key.split('.') : ['', key];
  if (kind === 'ships') {
    if (group === 't') return 1;
    if (field === 'hardpoints') return 0;
    return (shipSpec.design.blueprint ? cleanDesign(stockDesign(shipSpec.design.blueprint)) : cleanDesign({ detail: 1 }))[field];
  }
  const start = JSON.parse(histories[kind].start);
  return group === 'v' ? start.visual?.[field] : start[key];
}
function wireEditor(root, kind) {
  noteEdit(kind);
  refreshBar(root, kind);
  for (const b of root.querySelectorAll('[data-step]')) b.onclick = () => stepEdit(kind, b.dataset.step === 'undo');
  // runs after the editor's own handler, so the draft already holds the change
  root.querySelector('.box').addEventListener('input', (e) => {
    if (!e.target.dataset.key) return;
    noteEdit(kind, e.target.dataset.key);
    refreshBar(root, kind);
  });
  const save = root.querySelector('#save'), store = save.onclick;
  save.onclick = () => { store(); markSaved(kind); refreshBar($('menu'), kind); };
  root.querySelector('#saveCopy').onclick = () => {
    const v = EDITORS[kind].get();
    if (histories[kind].id !== null) v.name = word(`${v.name.slice(0, 19)} copy`, v.name);
    if ('id' in v) v.id = newId(EDITORS[kind].saved); else EDITORS[kind].set(v, null);
    save.onclick();
  };
  for (const range of root.querySelectorAll('.slider input[type=range]')) {
    const out = range.nextElementSibling;
    const put = (v) => { range.value = v; range.dispatchEvent(new Event('input', { bubbles: true })); };
    range.title = 'Double-click to reset';
    range.ondblclick = () => { const v = editDefault(kind, range.dataset.key); if (v !== undefined) put(v); };
    out.title = 'Click to type a number';
    out.onclick = (e) => {
      e.preventDefault();   // the label would hand the focus to the slider
      const box = document.createElement('input');
      Object.assign(box, { type: 'number', min: range.min, max: range.max, step: range.step, value: range.value, className: 'typed' });
      let done = false;
      const finish = (keep) => {
        if (done) return;
        done = true;
        const v = parseFloat(box.value);
        box.replaceWith(out);
        if (keep && Number.isFinite(v)) put(v);
      };
      box.onclick = (e) => e.preventDefault();
      box.onblur = () => finish(true);
      box.onkeydown = (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); e.stopPropagation(); };
      out.replaceWith(box);
      box.focus();
      box.select();
    };
  }
  if (screens[kind].side) wireViews(root, kind);
}

// ---------------------------------------------------------------- looking at it
const VIEWS = { Angle: [-2.3, 0.55], Top: [-Math.PI / 2, 1.5], Side: [-Math.PI / 2, 0.05], Front: [Math.PI, 0.1], Rear: [0, 0.2] };
let fireTest = false;
function wireViews(root, kind) {
  const bar = document.createElement('div');
  bar.className = 'viewBar panel';
  bar.innerHTML = Object.keys(VIEWS).map((v) => `<button data-view="${v}">${v}</button>`).join('')
    + (kind === 'ships' ? `<button data-turn class="${editorCam.spin ? 'active' : ''}">Turntable</button><button data-fire class="${fireTest ? 'active' : ''}">Fire guns</button>${fireTest ? '<span id="dps" class="dim">Measuring…</span>' : ''}` : '');
  root.append(bar);
  const turn = bar.querySelector('[data-turn]');
  for (const b of bar.querySelectorAll('[data-view]')) b.onclick = () => {
    const [yaw, pitch] = VIEWS[b.dataset.view];
    Object.assign(cam, { yaw, pitch, x: kind === 'ships' ? fireOffset() : 0, z: 0 });
    if (framed?.home) cam.wantDist = framed.home;
    editorCam.spin = false;
    turn?.classList.remove('active');
  };
  if (!turn) return;
  turn.onclick = () => { editorCam.spin = !editorCam.spin; turn.classList.toggle('active', editorCam.spin); };
  bar.querySelector('[data-fire]').onclick = () => { fireTest = !fireTest; editorCam.spin = !fireTest; showScreen('ships'); showShip(); };
}
// Halfway to the target while the guns are being tested, otherwise on the ship
let fireGap = 0;
const fireOffset = () => (fireTest ? fireGap / 2 : 0);

// ---------------------------------------------------------------- the ship's numbers
function shipBar(ship) {
  const stock = makeShip({ ...freshShip(), faction: ship.faction, role: ship.role, design: ship.design.blueprint ? stockDesign(ship.design.blueprint) : cleanDesign({ detail: 1 }) }, {});
  const known = { ...DATA.weapons, ...customContent().weapons };
  const fire = (s) => s.weapons.reduce((a, g) => a + weaponPoints(known[g.weapon] || DATA.weapons[`${g.weapon}_${s.faction}`]), 0);
  const cell = (label, v, base) => {
    const change = base ? Math.round((v / base - 1) * 100) : 0;
    return `<div><small>${label}</small><b>${Math.round(v)}</b><i class="${change > 0 ? 'up' : change < 0 ? 'down' : ''}">${change ? (change > 0 ? '+' : '') + change + '%' : 'stock'}</i></div>`;
  };
  return `<div class="stats">${cell('Firepower', fire(ship), fire(stock))}${['hull', 'armor', 'shield', 'speed'].map((k) => cell({ hull: 'Hull', armor: 'Armour', shield: 'Shield', speed: 'Speed' }[k], ship[k], stock[k])).join('')}</div>
    <p><b>${ship.cost.alloy} Alloy${ship.cost.flux ? ` · ${ship.cost.flux} Flux` : ''}</b> <span class="dim">· ${ship.buildTime}s · squad of ${ship.squad} · ${DATA.structures[ship.builtAt].name}</span></p>`;
}
