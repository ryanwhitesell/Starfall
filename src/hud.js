// ============================================================================
// In-game interface: resources, build and research panels, selection, minimap.
// ============================================================================
const BUILD_MENU = [
  ['extractor', 'KeyX'], ['siphon', 'KeyV'], ['reactor', 'KeyK'], ['salvage', 'KeyJ'],
  ['shipyard', 'KeyG'], ['drydock', 'KeyH'], ['lab', 'KeyL'], ['forge', 'KeyM'], ['bay', 'KeyP'],
  ['pdturret', 'KeyC'], ['bastion', 'KeyB'], ['battery', 'KeyN'], ['pylon', 'Comma'], ['disruptor', 'Period'], ['market', 'Equal'], ['gate', 'Backslash'],
];
const UNIT_KEYS = ['KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Semicolon'];
const MENU_TABS = [['ships', 'Ships'], ['buildings', 'Buildings'], ['defenses', 'Defenses'], ['powers', 'Powers']];
const MENU_SIZES = [0.8, 0.9, 1, 1.15, 1.3, 1.45, 1.6];
// which part of the build menu is showing; selecting a yard switches to its ships and back again
const buildMenu = { tab: 'buildings', yard: 0, before: null };

const hud = { alertAt: null, alertUntil: 0, toast: '', toastUntil: 0, timer: 0, miniTimer: 0, cache: {} };
const keyName = (code) => ({ Backslash: '\\', Equal: '=', Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']', Semicolon: ';' })[code] || code.replace('Key', '');
const costText = (c) => [c.alloy && `${c.alloy} Alloy`, c.flux && `${c.flux} Flux`, c.data && `${c.data} Data`].filter(Boolean).join(' · ') || 'Free';
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const myFaction = () => DATA.factions[G.setup.players[G.me].faction];

const setHtml = (id, html) => { if (hud.cache[id] !== html) $(id).innerHTML = hud.cache[id] = html; };
const toast = (text, seconds = 4) => { hud.toast = text; hud.toastUntil = performance.now() / 1000 + seconds; };

function selectedOwn(test) {
  for (const id of G.selected) {
    const s = G.sim.byId.get(id);
    if (s && s.p === G.me && test(s)) return s;
  }
  return null;
}
const selectedYard = () => selectedOwn((s) => s.queue);
// the buildings selected that could be sold, and what they would return
function sellList() {
  const ids = [...G.selected].filter((id) => { const s = G.sim.byId.get(id); return s && s.p === G.me && s.def.structure && s.progress >= 1 && s.def.kind !== 'nexus'; });
  return { ids, quote: G.sim.sellQuote(ids, G.me) };
}
// the first press asks, the second (within a few seconds) sells
function sellSelected() {
  const { ids, quote } = sellList();
  if (!ids.length) { toast('Select one of your buildings to sell it (the Command Nexus cannot be sold)', 2.5); return; }
  const now = performance.now() / 1000, key = ids.join();
  if (hud.sellArm && hud.sellArm.key === key && now < hud.sellArm.until) {
    issue({ kind: 'sell', ids });
    hud.sellArm = null;
    G.selected = new Set();
  } else {
    hud.sellArm = { key, until: now + 4 };
    toast(`Press again to sell ${quote.n} building${quote.n > 1 ? 's' : ''} for ${costText(quote)}`, 4);
  }
}
const sellButton = () => {
  const { ids, quote } = sellList();
  if (!ids.length) return '';
  const armed = hud.sellArm && hud.sellArm.key === ids.join() && performance.now() / 1000 < hud.sellArm.until;
  return `<button data-act="sell" class="wide ${armed ? 'active' : ''}"><b>${armed ? 'Confirm: sell' : 'Sell'} ${quote.n > 1 ? `${quote.n} buildings` : ''}</b><em>Del</em><small>${costText(quote)} back (50%)</small></button>`;
};
const selectedSite = () => selectedOwn((s) => s.def.structure && s.progress < 1);

// every unit this yard could ever build, faction units first then your own designs
function yardUnits(yard) {
  const mine = G.setup.players[G.me].faction, roster = G.sim.players[G.me].roster;
  const custom = Object.entries(G.sim.data.ships).filter(([, d]) => d.custom && d.faction === mine).map(([id]) => id);
  return [...roster, ...custom].filter((u) => G.sim.base[u].builtAt === yard.type);
}

function resetHud() {
  hud.outline = null;
  hud.hoverBuilding = null;
  Object.assign(buildMenu, { tab: 'buildings', yard: 0, before: null });
  G.placing = null; G.aiming = false; G.casting = false; G.attackArmed = false; G.warping = null; G.pinging = false;
  Object.assign(hud, { alertAt: null, alertUntil: 0, toast: '', toastUntil: 0, cache: {} });
  for (const id of ['research', 'buildingTip', 'alert', 'end']) $(id).hidden = true;
  for (const id of ['build', 'cards']) $(id).innerHTML = '';
}

// Escape closes whatever is open; true if it did something
function closePanels() {
  if (!$('research').hidden) { $('research').hidden = true; return true; }
  if (G.pinging) G.pinging = false;
  else if (G.placing) G.placing = null;
  else if (G.aiming) G.aiming = false;
  else if (G.warping) G.warping = null;
  else if (G.casting) G.casting = false;
  else return false;
  return true;
}

function startPlacing(type) {
  if (G.sim.mode !== 'war') return;
  G.placing = G.placing === type ? null : type;
  G.attackArmed = false; G.aiming = false; G.casting = false; G.warping = null; G.pinging = false;
  $('research').hidden = true;
}
function placeAt(sx, sy, keep) {
  const g = groundAt(sx, sy);
  if (!g) return;
  const at = G.sim.placement(G.me, G.placing, g.x, g.z);
  if (!at.ok) { toast(at.reason, 2); return; }
  issue({ kind: 'build', type: G.placing, x: g.x, z: g.z });
  if (!keep) G.placing = null;
}
function strikeAt(sx, sy) {
  const g = groundAt(sx, sy);
  if (!g) return;
  issue({ kind: 'strike', x: g.x, z: g.z });
  G.aiming = false;
}
function startWarp(type) {
  G.warping = G.warping === type ? null : type;
  G.placing = null; G.aiming = false; G.casting = false; G.attackArmed = false; G.pinging = false;
  $('research').hidden = true;
}
// drop a waiting ship out of light speed at a point on the battlefield
function warpAt(x, z, keep) {
  const at = G.sim.warpSpot(G.me, x, z);
  showEdge(x, z);
  if (!at.ok) { toast(at.reason, 2); return; }
  if (G.warping === 'wave') {
    issue({kind:'dropZone',x:at.x,z:at.z});
    G.warping = null;
    return;
  }
  const waiting = G.sim.players[G.me].reserve.filter((r) => r.type === G.warping).length;
  issue({ kind: 'warpin', type: G.warping, x: at.x, z: at.z });
  if (!keep || waiting <= 1) G.warping = null;
}
const myPower = () => subOf(G.sim.data, G.sim.players[G.me].faction, G.sim.players[G.me].sub).ability;
function castAt(sx, sy) {
  const g = groundAt(sx, sy);
  if (!g) return;
  issue({ kind: 'ability', x: g.x, z: g.z });
  G.casting = false;
}

// every ship you could build, from any yard
function allUnits() {
  const mine = G.setup.players[G.me].faction, roster = G.sim.players[G.me].roster;
  const custom = Object.entries(G.sim.data.ships).filter(([, d]) => d.custom && d.faction === mine).map(([id]) => id);
  return [...roster, ...custom];
}
// the finished yard that would get to this unit soonest
function yardFor(unit) {
  const type = G.sim.base[unit].builtAt;
  const yards = G.sim.ships.filter((s) => s.alive && s.p === G.me && s.type === type && s.progress >= 1);
  const open = yards.filter((s) => !G.sim.order(s, unit).locked && s.queue.length < 6);
  return (open.length ? open : yards).sort((a, b) => a.queue.length - b.queue.length)[0];
}

// start repairs on everything selected that is hurt, or stop them if they are under way
function toggleRepair() {
  if (!G.selected.size || G.sim.mode !== 'war') return;
  const ids = [...G.selected];
  const quote = G.sim.repairQuote(ids, G.me);
  issue({ kind: 'repair', ids, on: !quote.going });
  if (!quote.going && !quote.hurt) toast('Nothing selected needs repair', 1.5);
}

// a ping marks a spot on the map for your whole team; with nobody else in the match only you see it
const PING_SECONDS = 5;
function armPing() {
  const on = !G.pinging;
  closePanels();
  G.pinging = on; G.attackArmed = false;
  hud.timer = 0;
}
function pingAt(x, z) {
  G.pinging = false;
  if (G.net) G.net.mark(x, z); else showPing(G.me, x, z);
}
function showPing(p, x, z) {
  const lim = G.sim.size;
  if (!G.sim.players[p] || !Number.isFinite(x) || !Number.isFinite(z)) return;
  G.pings.push({ p, x: clamp(x, -lim, lim), z: clamp(z, -lim, lim), at: performance.now() });
  if (G.pings.length > 12) G.pings.shift();
  if (p !== G.me) toast(`${G.setup.players[p].name} pinged the map`, 3);
  SOUND.ping();
}
// the pings still showing, each with its age in seconds
function livePings() {
  const now = performance.now();
  G.pings = G.pings.filter((p) => now - p.at < PING_SECONDS * 1000);
  return G.pings.map((p) => ({ ...p, age: (now - p.at) / 1000 }));
}

function panelAction(act, arg) {
  if (['open', 'aim', 'cast'].includes(act)) G.pinging = false;
  const yard = selectedYard(), site = selectedSite();
  if (act === 'waveAdd' || act === 'waveClear') issue({kind:act,...(arg && {type:arg})});
  else if (act === 'build') startPlacing(arg);
  else if (act === 'produce' && yard) issue({ kind: 'produce', id: yard.id, unit: arg });
  else if (act === 'unqueue' && yard) issue({ kind: 'unqueue', id: yard.id });
  else if (act === 'cancel' && site) issue({ kind: 'cancel', id: site.id });
  else if (act === 'sell') sellSelected();
  else if (act === 'warp') startWarp(arg);
  else if (act === 'tab') { buildMenu.tab = arg; buildMenu.before = null; }
  else if (act === 'size') setMenuSize(store.get('menuSize', 1) + 0.1 * Number(arg));
  else if (act === 'produceAny') { const at = yardFor(arg); if (at) issue({ kind: 'produce', id: at.id, unit: arg }); }
  else if (act === 'open') { $('research').hidden = !$('research').hidden; G.warping = null; G.placing = null; G.aiming = false; G.casting = false; hud.timer = 0; }
  else if (act === 'close') $('research').hidden = true;
  else if (act === 'research') issue({ kind: 'research', type: arg });
  else if (act === 'unresearch') issue({ kind: 'unresearch', type: arg });
  else if (act === 'aim') { G.aiming = !G.aiming; G.placing = null; G.casting = false; G.warping = null; }
  else if (act === 'cast') { G.casting = !G.casting; G.placing = null; G.aiming = false; G.warping = null; $('research').hidden = true; }
  else if (act === 'jump' && hud.alertAt) { cam.x = hud.alertAt.x; cam.z = hud.alertAt.z; hud.alertUntil = 0; }
  else if (act === 'deselect') { G.selected = new Set(); }
  else if (act === 'repair') toggleRepair();
  hud.timer = 0;
}

// returns true if the key belonged to base building
function baseKey(code) {
  if (G.sim.mode !== 'war') return false;
  const yard = selectedYard();
  const slot = yard ? UNIT_KEYS.indexOf(code) : -1;
  if (slot >= 0) { const unit = yardUnits(yard)[slot]; if (unit) panelAction('produce', unit); return true; }
  if (code === 'Delete' || code === 'Backspace') { const y = selectedYard(); panelAction(selectedSite() ? 'cancel' : y && y.queue.length ? 'unqueue' : sellList().ids.length ? 'sell' : 'unqueue'); return true; }
  if (code === 'KeyU') { panelAction('open'); return true; }
  if (code === 'KeyR') { panelAction('cast'); return true; }
  if (code === 'Digit0') { const next = G.sim.players[G.me].reserve[0]; if (next) startWarp(G.warping || next.type); return true; }
  if (code === 'KeyY') { if (G.sim.players[G.me].has.strike) panelAction('aim'); return true; }
  const item = BUILD_MENU.find((b) => b[1] === code);
  if (item) { startPlacing(item[0]); return true; }
  return false;
}

// messages that react to what just happened
function notice(events) {
  const sim = G.sim, me = G.me;
  for (const e of events) {
    if (e.t === 'alert' && e.p === me) { hud.alertAt = { x: e.x, z: e.z }; hud.alertUntil = sim.time + 5; }
    else if (e.t === 'research' && e.p === me) toast(`Research complete: ${DATA.upgrades[e.type][e.level - 1].name}`);
    else if (e.t === 'strikeWarn' && sim.players[e.p].side !== sim.players[me].side) { toast('Enemy Orbital Lance incoming!', 3); hud.alertAt = { x: e.x, z: e.z }; }
    else if (e.t === 'reserve' && e.p === me) toast(`${sim.def(me, e.type).name} ready: ${G.touch ? 'press Warp in' : 'press 0'} to drop it in`, 4);
    else if (e.t === 'warpWarn' && sim.players[e.p].side !== sim.players[me].side) { toast('Enemy ship dropping out of light speed!', 3); hud.alertAt = { x: e.x, z: e.z }; }
    else if (e.t === 'eliminated') toast(`${G.setup.players[e.p].name} has been eliminated`);
    else if (e.t === 'dodge') dodges.set(e.ship, performance.now() / 1000);
  }
}

// ---------------------------------------------------------------- panels
function updateBuildPanel() {
  const sim = G.sim;
  const out = sim.mode !== 'war' || !sim.players[G.me].alive;
  $('side').hidden = out;
  if (out) return;
  const me = sim.players[G.me], yard = selectedYard(), site = selectedSite();
  const poor = (c) => me.alloy < (c.alloy || 0) || me.flux < (c.flux || 0);
  const button = (act, arg, name, key, sub, off, title, active) =>
    `<button data-act="${act}" data-arg="${arg}" class="${off ? 'poor' : ''} ${active ? 'active' : ''}" title="${esc(title || '')}"><b>${esc(name)}</b><em>${key}</em><small>${sub}</small></button>`;
  // Only production yards temporarily switch the active tab.
  const yardId = yard && yard.progress >= 1 ? yard.id : 0;
  if (yardId !== buildMenu.yard) {
    if (yardId) {
      if (!buildMenu.yard && buildMenu.tab !== 'ships') buildMenu.before = buildMenu.tab;
      buildMenu.tab = 'ships';
    } else if (buildMenu.before) {
      buildMenu.tab = buildMenu.before;
      buildMenu.before = null;
    }
    buildMenu.yard = yardId;
  }
  let html = sellButton();
  const waiting = new Map();
  for (const r of me.reserve) waiting.set(r.type, (waiting.get(r.type) || 0) + 1);
  if (G.warping && G.warping !== 'wave' && !waiting.has(G.warping)) G.warping = null;
  let first = true;
  for (const [type, count] of waiting) {
    html += button('warp', type, `Warp in ${sim.def(G.me, type).name}${count > 1 ? ` ×${count}` : ''}`, first ? '0' : '', sim.wave ? 'Choose location for next wave' : 'Ready in hyperspace', false, 'Choose where it drops out of light speed', G.warping === type).replace('class="', 'class="wide ');
    first = false;
  }
  if (site) html += `<h3 class="wide">${site.def.name}: building</h3><button data-act="cancel" class="wide"><b>Cancel</b><em>Del</em><small>75% refund</small></button>`;
  const head = '<div class="head">' +
    MENU_TABS.map(([id, label]) => `<button data-act="tab" data-arg="${id}" class="tab ${buildMenu.tab === id ? 'active' : ''}">${label}</button>`).join('') +
    '<button data-act="open" class="tool" title="Research and upgrades (U)">Research</button>' +
    '<button data-act="size" data-arg="-1" class="size" aria-label="Smaller command bar">−</button><button data-act="size" data-arg="1" class="size" aria-label="Larger command bar">+</button></div>';

  const shipButton = (u, o, key, act) => {
    const def = sim.def(G.me, u);
    const cost = o.locked ? def.cost : o.cost;
    return button(act, u, `${def.name}${o.n > 1 ? ` ×${o.n}` : ''}`, key, o.locked || costText(cost), o.locked || poor(cost), `${def.label || def.role} · ${[...new Set(def.guns.map((g) => g.w.name))].join(', ')}`);
  };
  const structures = (defence) => '<div class="grid">' + BUILD_MENU.filter(([type]) => (sim.def(G.me, type).kind === 'defence') === defence).map(([type, key]) => {
    const def = sim.def(G.me, type);
    return button('build', type, def.name, keyName(key), costText(def.cost), poor(def.cost), def.info, G.placing === type);
  }).join('') + '</div>';

  if (buildMenu.tab === 'buildings') html += structures(false);
  else if (buildMenu.tab === 'defenses') html += structures(true);
  else if (buildMenu.tab === 'powers') {
    const power = myPower(), rest = Math.max(0, Math.ceil(me.abilityReady - sim.time));
    html += `<button data-act="cast" class="wide ${rest || me.flux < power.flux ? 'poor' : ''} ${G.casting ? 'active' : ''}" title="${esc(power.text)}"><b>${power.name}</b><em>R</em><small>${rest ? `Ready in ${rest}s` : `${power.flux} Flux`}</small></button>`;
    if (me.has.strike) {
      const wait = Math.max(0, Math.ceil(me.strikeReady - sim.time));
      html += `<button data-act="aim" class="wide ${wait || me.flux < STRIKE.flux ? 'poor' : ''} ${G.aiming ? 'active' : ''}"><b>Orbital Lance</b><em>Y</em><small>${wait ? `Ready in ${wait}s` : `${STRIKE.flux} Flux`}</small></button>`;
    } else html += '<small class="hint">The Orbital Lance appears here once your Command Nexus has it (third upgrade).</small>';
  } else if (yardId) {
    html += `<h3>${yard.def.name}</h3><div class="grid">${yardUnits(yard).map((u, i) => shipButton(u, sim.order(yard, u), keyName(UNIT_KEYS[i] || ''), 'produce')).join('')}</div>`;
    if (yard.queue.length) {
      html += `<div class="queue">${yard.queue.map((q) => sim.def(G.me, q.type).name).join(' → ')}<i><u id="progress"></u></i></div>` +
        '<button data-act="unqueue" class="wide"><b>Remove last</b><em>Del</em></button>';
    }
    html += `<small class="hint">${G.touch ? 'Tap the ground' : 'Right click'} to set the rally point.</small>` +
      '<button data-act="deselect" class="wide"><b>Deselect yard</b><em>Esc</em></button>';
  } else {
    html += `<div class="grid">${allUnits().map((u) => {
      const at = yardFor(u);
      return shipButton(u, at ? sim.order(at, u) : { locked: `Needs a ${sim.def(G.me, sim.base[u].builtAt).name}`, n: 0 }, '', 'produceAny');
    }).join('')}</div>`;
    for (const s of sim.ships) {
      if (s.alive && s.p === G.me && s.queue?.length) html += `<div class="queue">${s.def.name}: ${s.queue.map((q) => sim.def(G.me, q.type).name).join(' → ')}</div>`;
    }
  }
  // keep the list where it was scrolled to while its numbers change
  const scrolled = $('build').querySelector('.body')?.scrollTop;
  setHtml('build', `${head}<div class="body">${html}</div>`);
  if (scrolled) $('build').querySelector('.body').scrollTop = scrolled;
  const bar = $('progress');
  if (bar && yard && yard.queue.length) bar.style.width = `${(100 * yard.work) / sim.def(G.me, yard.queue[0].type).buildTime}%`;
}

function updateResearch() {
  const panel = $('research'), sim = G.sim;
  if (panel.hidden || sim.mode !== 'war') { hud.cache.researchRows = ''; return; }
  const me = sim.players[G.me], faction = myFaction();
  const rows = [...me.roster, ...Object.keys(DATA.structures)];
  const slots = sim.slots(G.me);
  let html = `<small>${slots ? `${me.projects.length} of ${slots} laboratory slots in use. Choose a running project to cancel it.` : 'Build a Laboratory to research.'}</small>`;
  for (const type of rows) {
    html += `<div class="track"><b>${sim.def(G.me, type).name}</b>`;
    const next = sim.nextResearch(G.me, type);
    DATA.upgrades[type].forEach((tier, i) => {
      const text = `${tier.name}<small>${tier.text}</small>`;
      const running = me.projects.find((q) => q.type === type && q.level === i);
      if (i < next.level) html += `<div class="tier done">${text}</div>`;
      else if (running) html += `<button class="tier" data-act="unresearch" data-arg="${type}">${text}<u data-project="${type}"></u></button>`;
      else if (i === next.level) html += `<button class="tier ${next.reason ? 'poor' : ''}" data-act="research" data-arg="${type}" title="${next.reason}">${text}<small>${costText(next.cost)}${next.cost.time ? ` · ${next.cost.time}s` : ''}</small></button>`;
      else html += `<div class="tier">${text}</div>`;
    });
    html += '</div>';
  }
  setHtml('researchRows', html);
  for (const q of me.projects) {
    const bar = panel.querySelector(`[data-project="${q.type}"]`);
    if (bar) bar.style.width = `${(100 * q.work) / q.time}%`;
  }
}

function updateCards() {
  const sim = G.sim, types = new Map();
  for (const id of G.selected) {
    const s = sim.byId.get(id);
    if (!s) { G.selected.delete(id); continue; }
    let t = types.get(s.type);
    if (!t) types.set(s.type, (t = { def: s.def, n: 0, hp: 0, max: 0 }));
    t.n++; t.hp += s.hull + s.armor + s.shield; t.max += s.def.hull + s.def.armor + s.def.shield;
  }
  // repairs: one button for whatever is selected
  const quote = G.selected.size ? sim.repairQuote([...G.selected], G.me) : { hurt: 0, going: 0, alloy: 0 };
  const repairButton = quote.hurt || quote.going
    ? `<button data-act="repair" class="repair ${quote.going ? 'active' : ''}" title="Repair what is selected (')"><b>${quote.going ? 'Stop repairs' : 'Repair'}</b><em>'</em><small>${quote.hurt} damaged · ${quote.alloy} Alloy</small></button>`
    : '';
  // an enemy that was clicked on: what it is and how hurt
  let foeCard = '';
  const foe = G.inspect && sim.byId.get(G.inspect);
  if (foe && foe.alive && !unseen(foe)) {
    const d = foe.def, owner = G.setup.players[foe.p];
    const row = (label, value, most, color) => `<small>${label} ${Math.round(value)} / ${Math.round(most)}</small><i><u style="width:${Math.round(100 * clamp(value / (most || 1), 0, 1))}%;background:${color}"></u></i>`;
    foeCard = `<div class="card foe"><b>${esc(d.name)}</b> <span style="color:${lookOf(foe.p).css}">${esc(owner.name)}</span>
      ${d.shield ? row('Shield', foe.shield, d.shield, '#6fd8ff') : ''}${row('Armour', foe.armor, d.armor, '#f0a83a')}${row('Hull', foe.hull, d.hull, foe.hull / d.hull > 0.5 ? '#58f0a0' : foe.hull / d.hull > 0.25 ? '#ffd35a' : '#ff5d4f')}
      <small>${esc(d.info || [...new Set(d.guns.map((g) => g.w.name))].join(' · '))}</small></div>`;
  } else G.inspect = 0;
  setHtml('cards', foeCard + [...types.values()].slice(0, 8).map((t) => {
    const def = t.def;
    const weapons = [...new Set(def.guns.map((g) => g.w.name))].join(' · ') || def.info || '';
    return `<div class="card"><b>${esc(def.name)}${def.level ? ` Mk ${'I'.repeat(def.level)}` : ''}</b> <span>${def.structure ? '' : `×${t.n}`}</span><i><u style="width:${Math.round((100 * t.hp) / t.max)}%"></u></i><small>${esc(weapons)}</small></div>`;
  }).join('') + repairButton);
}

// ---------------------------------------------------------------- the command windows
// minimap, selection and build menu: docked along the bottom, or (unlocked) dragged anywhere
const hudLayout = { alpha: 0.94, lineBrightness: 1, gridSize: 50, locked: true, floating: false, pos: [null, null, null], topPos: null, topScale: 1, ...store.get('hudLayout', {}) };
const BAR_PANELS = ['mini', 'cards', 'side'], BAR_TITLES = ['Map', 'Selection', 'Build'];
const saveLayout = () => store.set('hudLayout', hudLayout);
function setMenuSize(v) { store.set('menuSize', Math.round(clamp(v, 0.6, 1.8) * 100) / 100); hud.timer = 0; }
let layoutWired = false;
function applyLayout() {
  if (!layoutWired) { layoutWired = true; wireLayout(); }
  const bar = $('bar'), z = store.get('menuSize', 1);
  $('hud').style.setProperty('--barAlpha', hudLayout.alpha);
  bar.classList.toggle('floating', hudLayout.floating);
  document.body.classList.toggle('unlocked', !hudLayout.locked);
  BAR_PANELS.forEach((id, i) => {
    const el = $(id), p = hudLayout.pos[i];
    if (hudLayout.floating && p) {
      // kept where it can still be reached
      el.style.left = `${clamp(p.x, 40 - el.getBoundingClientRect().width, innerWidth - 40) / z}px`;
      el.style.top = `${clamp(p.y, 40, innerHeight - 24) / z}px`;
    } else el.style.left = el.style.top = '';
  });
  // the resource bar along the top: drag it anywhere, make it bigger or smaller, see through it like the rest
  const top = $('top'), tz = hudLayout.topScale || 1, tp = hudLayout.topPos;
  top.style.zoom = tz;
  top.classList.toggle('floating', !!tp);
  if (tp) {
    top.style.left = `${clamp(tp.x, 0, Math.max(0, innerWidth - top.getBoundingClientRect().width)) / tz}px`;
    top.style.top = `${clamp(tp.y, 0, innerHeight - 24) / tz}px`;
  } else top.style.left = top.style.top = '';
  const topGrip = document.querySelector('.grip[data-i="3"]'), tr = top.getBoundingClientRect();
  topGrip.style.left = `${tr.right - 32}px`; topGrip.style.top = `${tr.bottom + 2}px`;
  const tools = $('barTools');
  tools.querySelector('#topScale').value = tz;
  tools.querySelector('#lockBar').textContent = hudLayout.locked ? 'Unlock' : 'Lock';
  tools.querySelector('#dockBar').hidden = !hudLayout.floating && !hudLayout.topPos;
  tools.querySelector('#barAlpha').value = Math.round((1 - hudLayout.alpha) * 100) / 100;
  tools.querySelector('#lineBrightness').value = hudLayout.lineBrightness;
  tools.querySelector('#gridSize').value = hudLayout.gridSize;
  tools.querySelector('#gridSizeValue').textContent = hudLayout.gridSize;
  // the sliders sit under the resource bar, or at the top edge when that bar has been dragged away;
  // everything else along the top moves down to make room
  const toolsHigh = tools.offsetHeight, toolsTop = !tp || tr.top < toolsHigh ? tr.bottom : 0;
  tools.style.top = toolsTop ? `${toolsTop}px` : 'env(safe-area-inset-top)';
  $('hud').style.setProperty('--under', `${Math.max(0, Math.round(tools.getBoundingClientRect().bottom - 38))}px`);
  // the handle that resizes the command windows stays beside them
  $('growBar').style.top = `${(hudLayout.floating ? innerHeight : bar.getBoundingClientRect().top) - 26}px`;
  BAR_PANELS.forEach((id, i) => {
    const grip = document.querySelector(`.grip[data-i="${i}"]`), r = $(id).getBoundingClientRect();
    grip.style.left = `${r.left + 4}px`; grip.style.top = `${r.top + 4}px`;
  });
}
function wireLayout() {
  const tools = $('barTools');
  tools.querySelector('#lockBar').onclick = () => { hudLayout.locked = !hudLayout.locked; saveLayout(); };
  tools.querySelector('#dockBar').onclick = () => { hudLayout.floating = false; hudLayout.pos = [null, null, null]; hudLayout.topPos = null; saveLayout(); };
  tools.querySelector('#topScale').oninput = (e) => { hudLayout.topScale = +e.target.value; saveLayout(); };
  tools.querySelector('#barAlpha').oninput = (e) => {
    hudLayout.alpha = Math.round((1 - +e.target.value) * 100) / 100;
    $('hud').style.setProperty('--barAlpha', hudLayout.alpha);
    saveLayout();
  };
  tools.querySelector('#gridSize').oninput = (e) => { hudLayout.gridSize = +e.target.value; saveLayout(); };
  tools.querySelector('#lineBrightness').oninput = (e) => { hudLayout.lineBrightness = +e.target.value; saveLayout(); };
  // dragging the corner up or down makes every window larger or smaller
  const grow = $('growBar');
  grow.onpointerdown = (e) => {
    if (hudLayout.locked) return;
    e.preventDefault(); grow.setPointerCapture(e.pointerId);
    let y = e.clientY;
    grow.onpointermove = (m) => { setMenuSize(store.get('menuSize', 1) - (m.clientY - y) / 220); y = m.clientY; };
    grow.onpointerup = () => { grow.onpointermove = grow.onpointerup = null; };
  };
  document.querySelectorAll('.grip').forEach((grip) => {
    grip.onpointerdown = (e) => {
      if (hudLayout.locked) return;
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const i = +grip.dataset.i;
      if (i === 3) {
        // the resource bar leaves the top edge on its first drag
        if (!hudLayout.topPos) { const r = $('top').getBoundingClientRect(); hudLayout.topPos = { x: r.left, y: r.top }; applyLayout(); }
        let from = { x: e.clientX, y: e.clientY };
        grip.onpointermove = (m) => {
          hudLayout.topPos.x += m.clientX - from.x; hudLayout.topPos.y += m.clientY - from.y; from = { x: m.clientX, y: m.clientY };
          applyLayout();
        };
        grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; saveLayout(); };
        return;
      }
      // the first drag lifts every window off the bar, each from where it stood
      if (!hudLayout.floating) {
        hudLayout.pos = BAR_PANELS.map((id) => { const r = $(id).getBoundingClientRect(); return { x: r.left, y: r.top }; });
        hudLayout.floating = true;
        applyLayout();
      }
      let at = { x: e.clientX, y: e.clientY };
      grip.onpointermove = (m) => {
        const p = hudLayout.pos[i];
        p.x += m.clientX - at.x; p.y += m.clientY - at.y; at = { x: m.clientX, y: m.clientY };
        applyLayout();
      };
      grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; saveLayout(); };
    };
  });
}

function applyMenuSize() {
  const size = store.get('menuSize', 1);
  if ($('bar').style.zoom === String(size)) return;
  $('bar').style.zoom = size;
  $('hud').style.setProperty('--ui', size);
}

function updateTopBar(fps) {
  applyMenuSize();
  applyLayout();
  const sim = G.sim, me = sim.players[G.me], war = sim.mode === 'war';
  const chip = (label, value, cls) => `<span class="${cls}">${label} <b>${value}</b></span>`;
  const rate = (v, d = 0) => `<small>+${v.toFixed(d)}</small>`;
  let html = '';
  if (war) {
    html += chip('Alloy', `${Math.floor(me.alloy)} ${rate(me.alloyRate)}`, 'alloy') + chip('Flux', `${Math.floor(me.flux)} ${rate(me.fluxRate, 1)}`, 'flux') +
      chip('Data', `${Math.floor(me.data)} ${rate(me.dataRate, 1)}`, 'data') +
      chip('Power', `${Math.round(me.draw)}/${Math.round(me.supply)}`, me.draw > me.supply ? 'low' : 'power');
  }
  if (war && me.draw > me.supply && sim.time - (hud.lowToast ?? -99) > 30) { hud.lowToast = sim.time; toast('Low power: buildings and research slow down. Build a Reactor.', 4); }
  html += chip('Units', war ? `${me.units}/${sim.cap}` : me.units, 'units') + chip('', `${Math.floor(sim.time / 60)}:${String(Math.floor(sim.time % 60)).padStart(2, '0')}`, 'clock');
  setHtml('stats', html);
  $('fps').textContent = store.get('fps', true) ? `${fps.toFixed(0)} fps · ${sim.ships.length} units${G.net ? ` · ${G.net.ping} ms` : ''}` : '';
}

function updateHud(dt, fps) {
  const sim = G.sim;
  hud.timer -= dt;
  const now = performance.now() / 1000;
  let status = G.net?.waiting ? 'Waiting for players…' : G.paused ? 'PAUSED' : G.speed !== 1 ? `${G.speed}× speed` : '';
  $('pingButton').classList.toggle('active', G.pinging);
  if (G.pinging) status = `Ping: ${G.touch ? 'tap' : 'click'} the spot to mark (map or minimap)`;
  else if (G.aiming) status = 'Orbital Lance: choose a target';
  else if (G.warping === 'wave') status = 'Choose a drop zone on the map or minimap';
  else if (G.warping) status = `Warp in ${sim.def(G.me, G.warping).name}: ${G.touch ? 'tap' : 'click'} where it should arrive (map or minimap)`;
  else if (G.casting) status = `${myPower().name}: ${G.touch ? 'tap' : 'click'} where to use it`;
  else if (G.placing) {
    const def = sim.def(G.me,G.placing);
    const hint = def.extracts ? 'Cyan marks available fields' : 'Cyan boundary, red exclusions';
    status = `${def.name} | ${hint} | ${G.touch ? 'Tap to place' : 'Shift for more, right click to cancel'}`;
    if (mouse.inside && !G.touch && hud.placementReason) status = `${def.name} | ${hint} | ${hud.placementReason}`;
  }
  else if (G.attackArmed) status = 'Attack-move: choose a destination';
  if (now < hud.toastUntil) status = hud.toast;
  if ($('status').textContent !== status) $('status').textContent = status;
  if (hud.timer > 0) return;
  hud.timer = 0.2;
  updateBuildingTip(sim);
  updateWaves(sim);
  updateTopBar(fps);
  updateCards();
  updateBuildPanel();
  updateResearch();
  // only worth showing when the fight is off screen
  const p = hud.alertAt && project(hud.alertAt.x, 0, hud.alertAt.z);
  $('alert').hidden = !(sim.mode === 'war' && sim.time < hud.alertUntil && !onScreen(p, 0));
  const me = sim.players[G.me];
  const lost = sim.mode === 'war' && !me.alive;
  if ((sim.winner !== -1 || lost) && !hud.ended) {
    hud.ended = true;
    $('research').hidden = true;
    G.placing = null; G.aiming = false; G.casting = false; G.warping = null; G.pinging = false;
    // knocked out while others fight on: offer to stay and watch
    $('watch').hidden = sim.winner !== -1;
    const won = sim.winner === me.side;
    $('result').textContent = won ? 'Victory' : sim.winner === -2 ? 'Draw' : 'Defeat';
    $('summary').innerHTML = sim.players.map((q, i) => (G.setup.players[i].control === 'closed' ? '' :
      `<tr style="color:${lookOf(i).css}"><td>${esc(G.setup.players[i].name)}</td><td>${DATA.factions[q.faction].name}</td><td>${q.kills} destroyed</td><td>${q.lost} lost</td></tr>`)).join('');
    $('again').hidden = !!G.net;
    G.onResult?.(won);
    SOUND.result(won);
    $('end').hidden = false;
  }
}

// ---------------------------------------------------------------- overlay and minimap
// Split at circle intersections and map edges. The midpoint of each arc
// tells us whether it borders open ground or is buried inside another zone.
function buildOutline({supply,blocked,fields}, size) {
  const outer = [], holes = [], circles = [...supply,...blocked];
  const sources = new Set(supply);
  const inside = (c,x,z) => (x-c.x)**2 + (z-c.z)**2 < c.r*c.r;
  const arcs = (c,isHole) => {
    const cuts = [0,TAU];
    const add = a => cuts.push((a+TAU)%TAU);
    const nearby = [];
    for (const other of circles) {
      if (c === other) continue;
      const dx = other.x-c.x, dz = other.z-c.z, d = Math.hypot(dx,dz);
      if (d >= c.r+other.r) continue;
      nearby.push(other);
      if (d <= Math.abs(c.r-other.r)) continue;
      const a = Math.atan2(dz,dx), span = Math.acos(clamp((d*d+c.r*c.r-other.r*other.r)/(2*d*c.r),-1,1));
      add(a-span); add(a+span);
    }
    for (const edge of [-size,size]) {
      const x = (edge-c.x)/c.r, z = (edge-c.z)/c.r;
      if (Math.abs(x)<1) { add(Math.acos(x)); add(-Math.acos(x)); }
      if (Math.abs(z)<1) { add(Math.asin(z)); add(Math.PI-Math.asin(z)); }
    }
    const localSupply = nearby.filter(o=>sources.has(o));
    const localBlocks = nearby.filter(o=>!sources.has(o));
    cuts.sort((a,b)=>a-b);
    for (let i=1;i<cuts.length;i++) {
      const from=cuts[i-1], to=cuts[i], mid=(from+to)/2;
      const x=c.x+c.r*Math.cos(mid), z=c.z+c.r*Math.sin(mid);
      if (to-from<1e-6 || Math.max(Math.abs(x),Math.abs(z))>size) continue;
      if (localBlocks.some(o=>inside(o,x,z))) continue;
      if (localSupply.some(o=>inside(o,x,z)) !== isHole) continue;
      (isHole ? holes : outer).push({c,from,to});
    }
  };
  for (const c of supply) arcs(c,false);
  for (const c of blocked) if (supply.some(o=>Math.hypot(o.x-c.x,o.z-c.z)<o.r+c.r)) arcs(c,true);
  for (const c of fields) outer.push({c,from:0,to:TAU});

  // Close the outline where the build area runs up against a map boundary.
  for (const edge of [-size,size]) for (const vertical of [true,false]) {
    const cuts=[-size,size];
    for (const c of circles) {
      const d=edge-(vertical?c.x:c.z), center=vertical?c.z:c.x;
      if (Math.abs(d)>=c.r) continue;
      const span=Math.sqrt(c.r*c.r-d*d);
      cuts.push(clamp(center-span,-size,size),clamp(center+span,-size,size));
    }
    cuts.sort((a,b)=>a-b);
    const point=t=>vertical?[edge,t]:[t,edge];
    for (let i=1;i<cuts.length;i++) {
      const a=cuts[i-1], b=cuts[i], [x,z]=point((a+b)/2);
      if (b>a && supply.some(o=>inside(o,x,z)) && !blocked.some(o=>inside(o,x,z)))
        outer.push({line:[point(a),point(b)]});
    }
  }
  return {outer,holes};
}

function drawBuildOutline(ctx,sim) {
  if (!G.placing) { hud.outline=null; return; }
  const cached=hud.outline;
  if (!cached || cached.type!==G.placing || cached.sim!==sim || sim.tick-cached.tick>=6) {
    hud.outline={type:G.placing,sim,tick:sim.tick,...buildOutline(sim.buildZones(G.me,G.placing),sim.size)};
  }
  ctx.save();
  ctx.lineJoin='round';
  ctx.lineCap='round';
  const stroke=(parts,color,dash)=>{
    ctx.beginPath();
    for (const {c,from,to,line} of parts) {
      let drawing=false;
      const vertex=(x,z)=>{
        const p=project(x,0,z);
        if (!p) { drawing=false; return; }
        if (drawing) ctx.lineTo(p.x,p.y);
        else ctx.moveTo(p.x,p.y);
        drawing=true;
      };
      if (line) { vertex(...line[0]); vertex(...line[1]); continue; }
      const count=Math.ceil((to-from)*24);
      for (let i=0;i<=count;i++) {
        const a=from+(to-from)*i/count;
        vertex(c.x+c.r*Math.cos(a),c.z+c.r*Math.sin(a));
      }
    }
    ctx.setLineDash(dash);
    ctx.strokeStyle='rgba(3,10,20,.8)'; ctx.lineWidth=4; ctx.stroke();
    ctx.strokeStyle=color; ctx.lineWidth=2; ctx.stroke();
  };
  stroke(hud.outline.outer,'#54edff',[]);
  stroke(hud.outline.holes,'#ff8066',[6,5]);
  ctx.restore();
}

function drawOverlay(ov, overlay) {
  const dpr = Math.min(devicePixelRatio || 1, G.renderer.quality.lite ? 1 : 2);
  if (overlay.width !== Math.round(innerWidth * dpr) || overlay.height !== Math.round(view.screenH * dpr)) {
    overlay.width = Math.round(innerWidth * dpr); overlay.height = Math.round(view.screenH * dpr);
  }
  ov.setTransform(dpr, 0, 0, dpr, 0, 0);
  ov.clearRect(0, 0, innerWidth, view.screenH);
  const sim = G.sim;
  drawBuildOutline(ov,sim);
  let drawn = 0;
  for (const s of sim.ships) {
    if (s.px_ === HIDDEN || s.px_ === undefined) continue;
    const def = s.def;
    const sel = G.selected.has(s.id);
    if (s.id === G.inspect) continue;
    const max = def.hull + def.armor, hp = s.hull + s.armor;
    // bars for the selection, and for anything big or hurt enough to matter
    if (!sel && s.progress >= 1 && !s.repairing && !(hp < max * 0.98 && (def.cls >= 1 || s.px_ > 9))) continue;
    if (++drawn > 220) break;
    const p = project(s.rx, s.ry, s.rz);
    if (!p) continue;
    const w = clamp(def.radius * p.scale * 1.7, 14, def.fighter ? 30 : 110);
    const x = p.x - w / 2, y = p.y - Math.max(9, def.radius * p.scale * 0.85) - 6;
    if (s.progress < 1) { ov.fillStyle = '#7dffb0'; ov.fillRect(x, y - 5, w * s.progress, 3); }
    ov.fillStyle = 'rgba(0,0,0,.55)';
    ov.fillRect(x - 1, y - 1, w + 2, 6);
    ov.fillStyle = lookOf(s.p).css;
    ov.fillRect(x, y, w * clamp(hp / max, 0, 1), 3);
    ov.fillStyle = '#cfe0ff';
    if (def.shield) ov.fillRect(x, y + 3, w * clamp(s.shield / def.shield, 0, 1), 1);
    // how much of the hull and armour is back while a repair is under way
    if (s.repairing && s.progress >= 1) {
      const waiting = sim.time - s.lastHit <= REPAIR.quiet;
      ov.font = '600 10px system-ui, sans-serif'; ov.textAlign = 'center';
      ov.fillStyle = 'rgba(0,0,0,.7)'; ov.fillText(`${Math.floor(100 * clamp(hp / max, 0, 1))}%`, x + w / 2 + 1, y - 3);
      ov.fillStyle = waiting ? '#ffd27a' : '#7dffb0'; ov.fillText(`${Math.floor(100 * clamp(hp / max, 0, 1))}%`, x + w / 2, y - 4);
      ov.textAlign = 'left';
    }
  }
  // whatever was clicked on gets a full readout: shield, armour and hull, with numbers
  const foe = G.inspect && sim.byId.get(G.inspect);
  if (foe && foe.alive && foe.px_ !== HIDDEN && foe.px_ !== undefined) {
    const def = foe.def, p = project(foe.rx, foe.ry, foe.rz);
    if (p) {
      const w = clamp(def.radius * p.scale * 2, 90, 170), x = p.x - w / 2, y = p.y - Math.max(14, def.radius * p.scale * 0.9) - 34;
      const bar = (row, value, most, color) => {
        ov.fillStyle = 'rgba(0,0,0,.7)'; ov.fillRect(x - 1, y + row * 7 - 1, w + 2, 7);
        ov.fillStyle = color; ov.fillRect(x, y + row * 7, w * clamp(value / (most || 1), 0, 1), 5);
      };
      ov.fillStyle = 'rgba(8,11,18,.82)'; ov.fillRect(x - 6, y - 22, w + 12, 60);
      ov.strokeStyle = lookOf(foe.p).css; ov.lineWidth = 1; ov.strokeRect(x - 5.5, y - 21.5, w + 11, 59);
      ov.font = '600 11px "Segoe UI", sans-serif'; ov.textBaseline = 'alphabetic';
      ov.fillStyle = '#e6edf7'; ov.fillText(def.name, x, y - 8);
      ov.fillStyle = '#8794ab'; ov.textAlign = 'right'; ov.fillText(`${Math.round(foe.hull + foe.armor + foe.shield)} / ${Math.round(def.hull + def.armor + def.shield)}`, x + w, y - 8); ov.textAlign = 'left';
      const hullK = clamp(foe.hull / def.hull, 0, 1);
      bar(0, foe.shield, def.shield, '#6fd8ff');
      bar(1, foe.armor, def.armor, '#f0a83a');
      bar(2, foe.hull, def.hull, hullK > 0.5 ? '#58f0a0' : hullK > 0.25 ? '#ffd35a' : '#ff5d4f');
      ov.fillStyle = '#8794ab'; ov.font = '10px "Segoe UI", sans-serif';
      ov.fillText(`${DATA.factions[G.setup.players[foe.p].faction].name} · ${G.setup.players[foe.p].name}`, x, y + 34);
    }
  }
  if (mouse.box) {
    const x = Math.min(mouse.box.x, mouse.x), y = Math.min(mouse.box.y, mouse.y), w = Math.abs(mouse.x - mouse.box.x), h = Math.abs(mouse.y - mouse.box.y);
    ov.fillStyle = 'rgba(90,255,160,.08)'; ov.strokeStyle = 'rgba(120,255,180,.8)';
    ov.fillRect(x, y, w, h); ov.strokeRect(x + 0.5, y + 0.5, w, h);
  }
  overlay.style.cursor = G.attackArmed || G.placing || G.aiming || G.casting || G.warping || G.pinging ? 'crosshair' : 'default';
}

// the minimap is turned so that your own base is at the bottom, as the camera starts out
function miniTurn() {
  const a = G.sim.facing(G.me);
  return { c: Math.cos(a), s: Math.sin(a) };
}
function drawMini(mini, mc) {
  const sim = G.sim, size = sim.size, w = mini.width, { c, s } = miniTurn();
  const to = (x, z) => [((-x * s + z * c) / size + 1) * 0.5 * w, (1 - (x * c + z * s) / size) * 0.5 * w];
  mc.clearRect(0, 0, w, w);
  if (sim.wave && !(sim.wave.done && sim.wave.variant === 'assembly')) {
    const at = sim.players[G.me].drop;
    mc.strokeStyle = '#66ffde'; mc.lineWidth = 3;
    mc.beginPath(); mc.arc(...to(at.x,at.z),13,0,TAU); mc.stroke();
  }
  for (const n of sim.nodes) {
    mc.fillStyle = n.kind === 'alloy' ? 'rgba(255,170,70,.65)' : 'rgba(180,110,255,.65)';
    { const [x, y] = to(n.x, n.z); mc.beginPath(); mc.arc(x, y, 6, 0, TAU); mc.fill(); }
  }
  for (const s of sim.ships) {
    if (unseen(s)) continue;
    mc.fillStyle = G.selected.has(s.id) ? '#ffffff' : lookOf(s.p).css;
    const d = s.def.structure ? 8 : s.def.cls === 2 ? 6 : s.def.cls === 1 ? 3.5 : 2.5;
    const [x, y] = to(s.x, s.z);
    mc.fillRect(x - d / 2, y - d / 2, d, d);
  }
  for (const p of livePings()) {
    const [x, y] = to(p.x, p.z), wave = (p.age * 1.2) % 1;
    mc.strokeStyle = mc.fillStyle = lookOf(p.p).css; mc.lineWidth = 3;
    mc.beginPath(); mc.arc(x, y, 5, 0, TAU); mc.fill();
    mc.globalAlpha = 1 - wave;
    mc.beginPath(); mc.arc(x, y, 6 + wave * 26, 0, TAU); mc.stroke();
    mc.globalAlpha = 1;
  }
  // camera footprint
  mc.strokeStyle = 'rgba(255,255,255,.55)';
  mc.lineWidth = 1.5;
  mc.beginPath();
  [[0, 0], [innerWidth, 0], [innerWidth, view.screenH], [0, view.screenH]].forEach(([x, y], i) => {
    const g = groundAt(x, y) || { x: cam.x + view.f[0] * 900, z: cam.z + view.f[2] * 900 };
    mc[i ? 'lineTo' : 'moveTo'](...to(g.x, g.z));
  });
  mc.closePath();
  mc.stroke();
}

function updateWaves(sim) {
  const box = $('waves'), w = sim.wave, me = sim.players[G.me];
  box.hidden = !w || !me.alive;
  if (box.hidden) return;
  if (w.done && w.variant === 'assembly') {
    if (G.warping === 'wave') G.warping = null;
    box.textContent = 'Final wave deployed';
    return;
  }
  if (box.player !== me || !box.querySelector('strong')) {
    box.player = me;
    box.innerHTML = '<strong></strong> <button data-act="warp" data-arg="wave">Set drop zone</button><div></div>' +
      (w.variant === 'assembly' ? '<details open><summary>Assemble fleet</summary>' +
        me.roster.map(type => '<button data-act="waveAdd" data-arg="'+type+'">'+esc(sim.def(G.me,type).name)+' ('+squadPoints(sim.base[type],me.sub)+')</button>').join('') +
        '<button data-act="waveClear">Clear</button></details>' : '');
  }
  const seconds = Math.ceil((w.period - sim.tick % w.period)*DT);
  box.querySelector('strong').textContent = (w.done ? 'Last attack | Reinforcements' : 'Wave '+(w.index+1)+(w.variant === 'production' ? '' : '/'+w.count))+' in '+seconds+'s';
  const counts = new Map();
  for (const item of me.batch) counts.set(item.type,(counts.get(item.type)||0)+item.n);
  box.querySelector('div').textContent = (w.variant === 'assembly' ? (me.points-me.spent)+' pts left | ' : '') +
    ([...counts].map(([type,n]) => n+' '+sim.def(G.me,type).name).join(', ') ||
     (w.variant === 'assembly' ? 'Auto fleet' : 'No ships ready'));
}

// Reuse selection hit testing, including visibility and zoom. Only scan at HUD refresh rate.
function updateBuildingTip(sim) {
  hud.hoverBuilding = null;
  const tip = $('buildingTip');
  const button = $('build').querySelector('[data-act="build"]:hover');
  const field = mouse.inside && !mouse.box && !mouse.rotating && !G.placing && !G.warping;
  const s = !button && field && shipAt(mouse.x,mouse.y,o => o.alive && o.def.structure && !unseen(o));
  if ((!s && !button) || !$('research').hidden || G.touch || hud.ended) { tip.hidden = true; return; }
  hud.hoverBuilding = s || null;
  const def = s ? s.def : sim.def(G.me,button.dataset.arg);
  const lines = [def.info];
  if (s) {
    lines.push(G.setup.players[s.p].name + (s.progress < 1 ? ' | Building ' + Math.floor(s.progress*100) + '%' : ''));
    lines.push('Hull ' + Math.ceil(s.hull) + '/' + Math.ceil(def.hull) + ' | Shields ' + Math.ceil(s.shield) + '/' + Math.ceil(def.shield));
  } else {
    lines.push(costText(def) + ' | ' + def.buildTime + 's');
    if (def.requires) lines.push('Requires ' + sim.base[def.requires].name);
  }
  if (def.power) lines.push('Power ' + (def.power > 0 ? '+' : '') + def.power);
  const reach = defenseRange(def);
  if (reach) lines.push((def.guns[0]?.w.name || 'Coverage') + ' | Range ' + Math.round(reach));
  const html = '<b>' + esc(def.name) + '</b>' + esc(lines.join('\n'));
  if (hud.cache.tip !== html) tip.innerHTML = hud.cache.tip = html;
  tip.hidden = false;
  const rect = button?.getBoundingClientRect();
  const x = rect ? rect.left : mouse.x + 18, y = rect ? rect.top : mouse.y;
  const h = tip.offsetHeight;
  tip.style.left = Math.max(6,Math.min(x,innerWidth-tip.offsetWidth-8)) + 'px';
  tip.style.top = Math.max(6,rect || y+h+24>innerHeight ? y-h-10 : y+14) + 'px';
}
