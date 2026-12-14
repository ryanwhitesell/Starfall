// ============================================================================
// Designer page: the tech tree of each faction, and a balance file editor.
// Stats come from the game's own rules (tech.js), so they match what you play.
// ============================================================================
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const option = (value, label, chosen) => `<option value="${value}" ${value === chosen ? 'selected' : ''}>${esc(label)}</option>`;
const BASE = baseDefs(DATA);
const FACTIONS = Object.keys(DATA.factions);
const ROMAN = ['I', 'II', 'III'];

let balance = { all: {}, factions: {}, units: {} };
try { balance = cleanBalance(JSON.parse(localStorage.getItem('starfall.designer'))) || balance; } catch { /* private window */ }

// a unit as one faction would field it, with or without the balance changes
function defFor(id, faction, sub, level, changed) {
  const data = changed ? { ...DATA, balance } : DATA;
  return effectiveDef(data, BASE[id], faction, { [id]: level }, {}, subKey(DATA, faction, sub));
}
const dps = (def) => def.guns.reduce((sum, g) => sum + (g.w.damage * (g.w.burst || 1)) / g.w.cooldown, 0);
const reach = (def) => def.guns.reduce((most, g) => Math.max(most, g.w.range), 0);
const resources = (def) => (def.cost ? def.cost.alloy + def.cost.flux : 0);
const costText = (cost, faction) => {
  if (!cost) return 'Free';
  const parts = [['alloy', 'Alloy'], ['flux', 'Flux'], ['data', 'Data'], ['favor', DATA.factions[faction].favor]]
    .filter(([k]) => cost[k]).map(([k, name]) => `${Math.round(cost[k])} ${name}`);
  return parts.join(', ') || 'Free';
};
// the same formula the game uses
function tierCost(type, level) {
  if (type.startsWith('doctrine_')) return { favor: DOCTRINE_COST[level], time: 0 };
  const t = TIERS[level], k = [1, 1.2, 1.5, 0.8][BASE[type].cls] * (BASE[type].role === 'capital' ? 1.4 : 1);
  return { alloy: Math.round(t.alloy * k), data: Math.round(t.data * k), time: t.time };
}

// ---------------------------------------------------------------- tech tree
const LANES = ['Command', 'Economy', 'Production', 'Research', 'Defence'];
const LANE_OF = { nexus: 'Command', resource: 'Economy', production: 'Production', research: 'Research', defence: 'Defence' };
const tree = { faction: FACTIONS[0], sub: '', picked: null, nodes: new Map() };

function buildNodes() {
  const faction = DATA.factions[tree.faction], sub = subOf(DATA, tree.faction, tree.sub);
  const nodes = new Map();
  const add = (key, node) => nodes.set(key, { key, needs: [], ...node });
  const tierWith = (type, flag) => DATA.upgrades[type].findIndex((t) => (t.flags || []).includes(flag));

  for (const [id, s] of Object.entries(DATA.structures)) {
    add(id, { lane: LANE_OF[s.kind], unit: id, name: s.name, needs: id === 'nexus' ? [] : [s.requires || 'nexus'] });
  }
  const capital = tierWith('drydock', 'unlockCapital');
  add('capitalSlip', { lane: 'Production', name: DATA.upgrades.drydock[capital].name, note: `Drydock Mk ${ROMAN[capital]}`, needs: ['drydock', 'lab'], research: ['drydock', capital] });
  for (const id of rosterOf(DATA, tree.faction, tree.sub)) {
    const u = DATA.ships[id];
    add(id, { lane: 'Production', unit: id, name: u.name, note: u.role, needs: u.role === 'capital' ? [u.builtAt, 'capitalSlip'] : [u.builtAt] });
  }
  add('upgrades', { lane: 'Research', name: 'Unit and building upgrades', note: 'See the grid below', needs: ['lab'] });
  add('weapons', { lane: 'Research', name: 'Weapon damage I–III', note: 'Works while a Forge stands', needs: ['forge', 'lab'], research: ['forge', 0] });
  add('hulls', { lane: 'Research', name: 'Ship protection I–III', note: 'Works while an Engineering Bay stands', needs: ['bay', 'lab'], research: ['bay', 0] });
  const strike = tierWith('nexus', 'strike');
  add('lance', { lane: 'Command', name: DATA.upgrades.nexus[strike].name, note: `Nexus Mk ${ROMAN[strike]}`, needs: ['nexus', 'lab'], research: ['nexus', strike] });
  add('ability', { lane: 'Command', name: sub.ability.name, note: `${sub.name} ability, from the start`, text: sub.ability.text });
  add('doctrine', { lane: 'Command', name: `${faction.favor} doctrine I–III`, note: `Paid with ${faction.favor}; no Laboratory`, research: [faction.doctrine, 0] });

  const depth = (key) => {
    const n = nodes.get(key);
    return n.depth ??= n.needs.length ? 1 + Math.max(...n.needs.map(depth)) : 0;
  };
  for (const key of nodes.keys()) depth(key);
  tree.nodes = nodes;
}
// everything before (or after) a node
function chain(key, step, seen = new Set()) {
  for (const next of step(key)) if (!seen.has(next)) { seen.add(next); chain(next, step, seen); }
  return seen;
}
const before = (key) => chain(key, (k) => tree.nodes.get(k).needs);
const after = (key) => chain(key, (k) => [...tree.nodes.values()].filter((n) => n.needs.includes(k)).map((n) => n.key));

function drawTree() {
  const picked = tree.nodes.has(tree.picked) ? tree.picked : null;
  const needs = picked ? before(picked) : new Set(), opens = picked ? after(picked) : new Set();
  let html = '<div></div>' + ['At the start', 'Then', 'After that', 'Later', 'Last'].map((t) => `<div class="head">${t}</div>`).join('');
  for (const lane of LANES) {
    html += `<div class="lane">${lane}</div>`;
    for (let d = 0; d < 5; d++) {
      const list = [...tree.nodes.values()].filter((n) => n.lane === lane && n.depth === d);
      html += '<div class="cell">' + list.map((n) => {
        const state = !picked ? '' : n.key === picked ? 'sel' : needs.has(n.key) ? 'need' : opens.has(n.key) ? 'opens' : 'off';
        const cost = n.unit && n.unit !== 'nexus' ? costText(defFor(n.unit, tree.faction, tree.sub, 0, true).cost, tree.faction) : n.note || '';
        return `<button class="node ${state}" data-node="${n.key}">${esc(n.name)}<small>${esc(cost)}</small></button>`;
      }).join('') + '</div>';
    }
  }
  $('tree').innerHTML = html;
  drawWires(picked, needs, opens);
  drawDetail(picked);
}
function drawWires(picked, needs, opens) {
  const grid = $('tree'), box = grid.getBoundingClientRect();
  const at = (key) => grid.querySelector(`[data-node="${key}"]`).getBoundingClientRect();
  let paths = '';
  for (const n of tree.nodes.values()) {
    for (const from of n.needs) {
      const on = picked && (n.key === picked || needs.has(n.key)) && needs.has(from);
      const onward = picked && (from === picked || opens.has(from)) && opens.has(n.key);
      // nearly everything needs the Nexus: only draw those lines when they are part of the chain
      if (!on && !onward && (picked || from === 'nexus' || from === 'lab')) continue;
      const a = at(from), b = at(n.key);
      const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top, x2 = b.left - box.left, y2 = b.top + b.height / 2 - box.top;
      const color = on ? 'var(--need)' : onward ? 'var(--open)' : '#4a4f58';
      paths += `<path d="M${x1} ${y1} C${x1 + 20} ${y1} ${x2 - 20} ${y2} ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${on || onward ? 2 : 1}"/>`;
    }
  }
  const svg = $('wires');
  svg.setAttribute('width', grid.scrollWidth);
  svg.setAttribute('height', grid.scrollHeight);
  svg.innerHTML = paths;
}

const tierRows = (type) => '<table><tr><th>Tier</th><th>Effect</th><th>Research cost</th></tr>' + DATA.upgrades[type].map((t, i) => {
  const c = tierCost(type, i);
  return `<tr><td>${ROMAN[i]}</td><td><b>${esc(t.name)}</b><br><span class="dim">${esc(t.text)}</span></td><td>${costText(c, tree.faction)}${c.time ? `<br><span class="dim">${c.time}s</span>` : ''}</td></tr>`;
}).join('') + '</table>';

function drawDetail(key) {
  const panel = $('detail'), faction = DATA.factions[tree.faction], sub = subOf(DATA, tree.faction, tree.sub);
  if (!key) {
    panel.innerHTML = `<h2 style="margin-top:0">${esc(faction.name)}</h2><p>${esc(faction.blurb)}</p><p><b>${esc(sub.name)}</b><br>${esc(sub.passive)}</p><p class="dim">Pick a building, ship or technology to see what it needs and what it opens up.</p>`;
    return;
  }
  const n = tree.nodes.get(key);
  const names = (keys) => [...keys].map((k) => tree.nodes.get(k).name).join(', ') || 'nothing';
  let html = `<h2 style="margin-top:0">${esc(n.name)}</h2>`;
  if (n.unit) {
    const def = defFor(n.unit, tree.faction, tree.sub, 0, true), s = BASE[n.unit];
    if (s.info) html += `<p>${esc(s.info)}</p>`;
    const rows = [['Cost', costText(def.cost, tree.faction)], ['Build time', `${+def.buildTime.toFixed(1)}s`], ['Hull / armour / shield', [def.hull, def.armor, def.shield].map(Math.round).join(' / ')]];
    if (!def.structure) rows.push(['Ships per order', def.squad], ['Speed', Math.round(def.speed)]);
    if (def.power) rows.push(['Power', def.power > 0 ? `+${def.power}` : def.power]);
    if (def.guns.length) rows.push(['Damage per second', dps(def).toFixed(1)], ['Range', Math.round(reach(def))], ['Weapons', [...new Set(def.guns.map((g) => g.w.name))].join(', ')]);
    html += '<table>' + rows.map(([a, b]) => `<tr><th>${a}</th><td>${esc(b)}</td></tr>`).join('') + '</table>';
  }
  if (n.text) html += `<p>${esc(n.text)}</p><p class="dim">${sub.ability.flux} Flux, ${sub.ability.cooldown}s cooldown</p>`;
  html += `<p><b style="color:var(--need)">Needs:</b> ${esc(names(before(key)))}</p><p><b style="color:var(--open)">Leads to:</b> ${esc(names(after(key)))}</p>`;
  if (n.research) html += `<h2>Tiers</h2>${tierRows(n.research[0])}`;
  else if (n.unit) html += `<h2>Upgrades</h2><p class="dim">Needs a Laboratory.</p>${tierRows(n.unit)}`;
  panel.innerHTML = html;
}

function drawResearch() {
  const faction = DATA.factions[tree.faction];
  const rows = [faction.doctrine, ...rosterOf(DATA, tree.faction, tree.sub), ...Object.keys(DATA.structures)];
  $('research').innerHTML = '<tr><th>Item</th><th>Tier I</th><th>Tier II</th><th>Tier III</th></tr>' + rows.map((type) => {
    const name = type.startsWith('doctrine_') ? `${faction.favor} doctrine` : BASE[type].name;
    return `<tr><td>${esc(name)}</td>` + DATA.upgrades[type].map((t, i) => {
      const c = tierCost(type, i);
      return `<td class="cellbtn" data-type="${type}" data-tier="${i}">${esc(t.name)}<small>${costText(c, tree.faction)}${c.time ? ` · ${c.time}s` : ''}</small></td>`;
    }).join('') + '</tr>';
  }).join('');
}
function pickTier(cell) {
  const { type } = cell.dataset, i = +cell.dataset.tier, t = DATA.upgrades[type][i], c = tierCost(type, i);
  for (const td of $('research').querySelectorAll('td.on')) td.classList.remove('on');
  // the tiers that have to be bought first light up with the chosen one
  for (let k = 0; k <= i; k++) $('research').querySelector(`[data-type="${type}"][data-tier="${k}"]`).classList.add('on');
  const doctrine = type.startsWith('doctrine_');
  let total = { alloy: 0, data: 0, favor: 0, time: 0 };
  for (let k = 0; k <= i; k++) { const x = tierCost(type, k); for (const key in total) total[key] += x[key] || 0; }
  const needs = doctrine ? [] : ['Laboratory', ...(type === 'forge' ? ['Weapon Forge (for it to work)'] : type === 'bay' ? ['Engineering Bay (for it to work)'] : [])];
  if (i) needs.push(`Tier ${ROMAN[i - 1]}`);
  $('detail').innerHTML = `<h2 style="margin-top:0">${esc(t.name)}</h2><p>${esc(t.text)}</p>
    <p><b style="color:var(--need)">Needs:</b> ${esc(needs.join(', ') || 'nothing')}</p>
    <table><tr><th>This tier</th><td>${costText(c, tree.faction)}${c.time ? `, ${c.time}s` : ''}</td></tr>
    <tr><th>Total from nothing</th><td>${costText(total, tree.faction)}${total.time ? `, ${total.time}s` : ''}</td></tr></table>`;
}

function refreshTree() { buildNodes(); drawResearch(); drawTree(); }
function fillTreeSelects() {
  $('faction').innerHTML = FACTIONS.map((f) => option(f, DATA.factions[f].name, tree.faction)).join('');
  tree.sub = subKey(DATA, tree.faction, tree.sub);
  $('sub').innerHTML = Object.entries(DATA.factions[tree.faction].subs).map(([k, s]) => option(k, s.name, tree.sub)).join('');
}

// ---------------------------------------------------------------- balance
const STATS = { hull: 'Hull', armor: 'Armour', shield: 'Shield', damage: 'Damage', range: 'Range', speed: 'Speed', cost: 'Cost', buildTime: 'Build time' };
// value(def, ships in the row)
const METRICS = {
  toughness: ['Durability', (d, n) => (d.hull + d.armor + d.shield) * n, 'Hull + armour + shield.'],
  dps: ['Damage per second', (d, n) => dps(d) * n, 'Nominal: before misses, armour types and special effects.'],
  cost: ['Cost', (d, n) => (resources(d) * n) / d.squad, 'Alloy + Flux.'],
  toughPerCost: ['Durability per 100 resources', (d) => ((d.hull + d.armor + d.shield) * d.squad * 100) / resources(d), 'Higher is better value.'],
  dpsPerCost: ['Damage per 100 resources', (d) => (dps(d) * d.squad * 100) / resources(d), 'Higher is better value.'],
  speed: ['Speed', (d) => d.speed, ''],
  range: ['Weapon range', (d) => reach(d), 'Longest of its weapons.'],
  buildTime: ['Build time (seconds)', (d) => d.buildTime, 'For one build order.'],
};
const view = { faction: 'all', kind: 'ships', metric: 'toughness', per: 'squad', level: 0, table: false, scope: 'all' };
let rows = [];

function chartRows() {
  const out = [];
  for (const faction of view.faction === 'all' ? FACTIONS : [view.faction]) {
    const subs = Object.keys(DATA.factions[faction].subs);
    // ships: the five every player of the faction has, then each sub-faction's own ship and the other specials
    const ids = view.kind === 'structures' ? Object.keys(DATA.structures)
      : Object.keys(DATA.ships).filter((id) => DATA.ships[id].faction === faction);
    for (const id of ids) {
      const owner = subs.find((s) => DATA.factions[faction].subs[s].unit === id) || (view.faction === 'all' ? '' : tree.faction === faction ? tree.sub : '');
      // without a chosen sub-faction, leave its passive out: compare the plain unit
      const sub = owner || subs[0];
      const make = (changed) => {
        const data = { ...DATA, balance: changed ? balance : null };
        return effectiveDef(data, BASE[id], faction, { [id]: view.level }, {}, owner ? sub : '');
      };
      const now = make(true), was = make(false);
      const n = view.per === 'ship' ? 1 : now.squad;
      const value = METRICS[view.metric][1](now, n), base = METRICS[view.metric][1](was, n);
      if (!Number.isFinite(value) || (!value && !base)) continue;
      out.push({ id, faction, name: BASE[id].name + (view.kind === 'structures' && view.faction === 'all' ? ` (${DATA.factions[faction].name.split(' ').pop()})` : ''), value, base, now, n });
    }
  }
  return out.sort((a, b) => b.value - a.value);
}
const round = (v) => (v >= 100 ? Math.round(v).toLocaleString('en') : +v.toFixed(1));
const delta = (r) => (r.base && Math.abs(r.value / r.base - 1) > 0.001 ? `${r.value > r.base ? '▲' : '▼'} ${Math.abs(Math.round((r.value / r.base - 1) * 100))}%` : '');

function drawChart() {
  rows = chartRows();
  const max = Math.max(1, ...rows.map((r) => Math.max(r.value, r.base)));
  const factions = [...new Set(rows.map((r) => r.faction))];
  $('legend').innerHTML = factions.map((f) => `<span><i class="swatch" style="background:var(--${f})"></i>${esc(DATA.factions[f].name)}</span>`).join('') + '<span>| = standard value</span>';
  $('metricNote').textContent = `${METRICS[view.metric][2]} Click a bar to change that unit.`;
  $('chart').innerHTML = !rows.length ? '<p class="dim">Nothing here has this measure.</p>'
    : view.table
      ? `<table><tr><th>Unit</th><th>Faction</th><th>Standard</th><th>Now</th><th>Change</th></tr>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(DATA.factions[r.faction].name)}</td><td>${round(r.base)}</td><td>${round(r.value)}</td><td>${delta(r) || '–'}</td></tr>`).join('')}</table>`
      : rows.map((r, i) => `<div class="bar ${view.scope === `unit:${r.id}` ? 'sel' : ''}" data-row="${i}">
          <span class="name">${esc(r.name)}</span>
          <span class="track"><span class="fill" style="width:${(100 * r.value) / max}%;background:var(--${r.faction})"></span><span class="base" style="left:calc(${(100 * r.base) / max}% - 1px)"></span></span>
          <span class="val">${round(r.value)}<em>${delta(r)}</em></span></div>`).join('');
}

// the settings block the sliders are editing
function scopeBlock(create) {
  const [kind, id] = view.scope.split(':');
  if (kind === 'all') return balance.all;
  const group = kind === 'faction' ? balance.factions : balance.units;
  if (create) group[id] ||= {};
  return group[id] || {};
}
function drawScope() {
  const marked = (group, id) => (group[id] && Object.keys(group[id]).length ? ' •' : '');
  const units = (list) => Object.entries(list).map(([id, u]) => option(`unit:${id}`, `${u.name}${u.faction ? ` (${DATA.factions[u.faction].name.split(' ').pop()})` : ''}${marked(balance.units, id)}`, view.scope)).join('');
  $('scope').innerHTML = option('all', `Everything${Object.keys(balance.all).length ? ' •' : ''}`, view.scope) +
    `<optgroup label="One faction">${FACTIONS.map((f) => option(`faction:${f}`, DATA.factions[f].name + marked(balance.factions, f), view.scope)).join('')}</optgroup>` +
    `<optgroup label="One ship">${units(DATA.ships)}</optgroup><optgroup label="One structure">${units(DATA.structures)}</optgroup>`;
  const block = scopeBlock(false);
  $('sliders').innerHTML = Object.entries(STATS).map(([k, label]) => {
    const v = block[k] ?? 100;
    return `<div class="stat ${v === 100 ? '' : 'changed'}"><span>${label}</span><input type="range" min="10" max="300" step="5" value="${v}" data-stat="${k}" aria-label="${label} percent"><input type="number" min="10" max="1000" value="${v}" data-stat="${k}" aria-label="${label} percent"></div>`;
  }).join('');
}
const fileText = () => JSON.stringify({ format: 'starfall-balance', version: 1, ...(cleanBalance(balance) || { all: {}, factions: {}, units: {} }) }, null, 2);
function changedBalance() {
  $('json').value = fileText();
  try { localStorage.setItem('starfall.designer', $('json').value); } catch { /* private window */ }
  drawChart();
}
function setStat(input) {
  const stat = input.dataset.stat, v = Math.max(10, Math.min(1000, Math.round(+input.value)));
  if (!Number.isFinite(v)) return;
  const block = scopeBlock(true);
  if (v === 100) delete block[stat]; else block[stat] = v;
  const row = input.parentElement;
  row.classList.toggle('changed', v !== 100);
  for (const other of row.querySelectorAll('input')) if (other !== input) other.value = v;
  changedBalance();
}

// ---------------------------------------------------------------- wiring
function show(page) {
  $('pageTree').hidden = page !== 'tree';
  $('pageBalance').hidden = page !== 'balance';
  $('tabTree').classList.toggle('on', page === 'tree');
  $('tabBalance').classList.toggle('on', page === 'balance');
  if (page === 'tree') refreshTree(); else { drawScope(); changedBalance(); }
}
$('tabTree').onclick = () => show('tree');
$('tabBalance').onclick = () => show('balance');
$('faction').onchange = (e) => { tree.faction = e.target.value; tree.sub = ''; tree.picked = null; fillTreeSelects(); refreshTree(); };
$('sub').onchange = (e) => { tree.sub = e.target.value; refreshTree(); };
$('tree').onclick = (e) => {
  const node = e.target.closest('[data-node]');
  if (!node) return;
  tree.picked = tree.picked === node.dataset.node ? null : node.dataset.node;
  for (const td of $('research').querySelectorAll('td.on')) td.classList.remove('on');
  drawTree();
};
$('research').onclick = (e) => { const cell = e.target.closest('td.cellbtn'); if (cell) pickTier(cell); };
addEventListener('resize', () => { if (!$('pageTree').hidden) drawTree(); });

$('fFaction').innerHTML = option('all', 'All factions') + FACTIONS.map((f) => option(f, DATA.factions[f].name)).join('');
$('fMetric').innerHTML = Object.entries(METRICS).map(([k, m]) => option(k, m[0], view.metric)).join('');
for (const [id, key] of [['fFaction', 'faction'], ['fKind', 'kind'], ['fMetric', 'metric'], ['fPer', 'per'], ['fLevel', 'level']]) {
  $(id).onchange = (e) => { view[key] = key === 'level' ? +e.target.value : e.target.value; drawChart(); };
}
$('asTable').onclick = () => { view.table = !view.table; $('asTable').classList.toggle('on', view.table); drawChart(); };
$('scope').onchange = (e) => { view.scope = e.target.value; drawScope(); drawChart(); };
$('sliders').oninput = (e) => { if (e.target.type === 'range') setStat(e.target); };
$('sliders').onchange = (e) => { if (e.target.type === 'number') { setStat(e.target); drawScope(); } else drawScope(); };
$('chart').onclick = (e) => {
  const bar = e.target.closest('[data-row]');
  if (!bar) return;
  view.scope = `unit:${rows[+bar.dataset.row].id}`;
  drawScope();
  drawChart();
};
$('chart').onmousemove = (e) => {
  const bar = e.target.closest('[data-row]'), tip = $('tip');
  if (!bar) { tip.style.display = 'none'; return; }
  const r = rows[+bar.dataset.row], d = r.now;
  tip.textContent = `${r.name}\nStandard ${round(r.base)} → now ${round(r.value)}\nHull ${Math.round(d.hull)}  Armour ${Math.round(d.armor)}  Shield ${Math.round(d.shield)}\n` +
    `Damage/s ${dps(d).toFixed(1)}  Range ${Math.round(reach(d))}  Speed ${Math.round(d.speed)}\n${costText(d.cost, r.faction)}  ·  ${+d.buildTime.toFixed(1)}s  ·  ${d.squad} per order`;
  tip.style.display = 'block';
  tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8)}px`;
};
$('chart').onmouseleave = () => { $('tip').style.display = 'none'; };
$('resetScope').onclick = () => {
  const [kind, id] = view.scope.split(':');
  if (kind === 'all') balance.all = {}; else delete balance[kind === 'faction' ? 'factions' : 'units'][id];
  drawScope();
  changedBalance();
};
$('resetAll').onclick = () => { balance = { all: {}, factions: {}, units: {} }; drawScope(); changedBalance(); };
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([fileText()], { type: 'application/json' }));
  a.download = 'balance.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('open').onchange = async (e) => {
  let loaded = null;
  try { loaded = cleanBalance(JSON.parse(await e.target.files[0].text())); } catch { /* reported below */ }
  e.target.value = '';
  if (!loaded) { $('status').textContent = 'That file could not be used: it is not a balance file, or it changes nothing.'; return; }
  balance = loaded;
  drawScope();
  changedBalance();
  $('status').textContent = 'File opened.';
};

fillTreeSelects();
refreshTree();
