// ============================================================================
// Menus: main, match setup, settings, pause.
// ============================================================================
const screens = {};   // name -> () => html, plus optional wire()
let currentScreen = null;

function showScreen(name) {
  activeShipPicker?.close();
  if (name !== currentScreen) crashlog.note('screen: ' + (name || 'battle'));
  currentScreen = name;
  const root = $('menu');
  root.hidden = !name;
  if (!name && $('sizeLabels')) $('sizeLabels').hidden = true;
  if (!name) return;
  const screen = screens[name];
  const kept = root.dataset.screen === name ? root.firstElementChild?.scrollTop : 0;
  // redrawing a screen (someone joined, say) must not wipe what is being typed
  const typed = root.dataset.screen === name ? [...root.querySelectorAll('textarea[id]:not([readonly]), input[type=text][id], input:not([type])[id]')].map((el) => [el.id, el.value, el === document.activeElement]) : [];
  root.dataset.screen = name;
  if ($('sizeLabels')) $('sizeLabels').hidden = name !== 'sizes';
  // editor panels sit to one side so the live preview stays visible
  root.classList.toggle('side', !!screen.side);
  root.innerHTML = `<div class="box panel ${screen.wide ? 'wide' : ''}">${screen.html()}</div>`;
  screen.wire?.(root);
  // every sort menu works the same way: remember the choice and draw the screen again
  root.querySelectorAll('[data-sort]').forEach((el) => {
    el.onchange = () => { const all = store.get('sort', {}); all[el.dataset.sort] = el.value; store.set('sort', all); showScreen(name); };
  });
  for (const [id, value, focused] of typed) {
    const el = root.querySelector(`#${id}`);
    if (!el || el.readOnly) continue;
    el.value = value;
    if (focused) el.focus();
  }
  root.firstElementChild.scrollTop = kept || 0;
  if (!screen.side && G.preview) closePreview();
}
// every [data-go] button switches screen
function wireMenu() {
  $('menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) showScreen(b.dataset.go);
  });
}

const option = (value, label, chosen) => `<option value="${value}" ${String(value) === String(chosen) ? 'selected' : ''}>${label}</option>`;

// The browser offers to install the game once it has checked it can; the main menu passes that on.
let installOffer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installOffer = e; if ($('install')) $('install').hidden = false; });
addEventListener('appinstalled', () => { installOffer = null; if ($('install')) $('install').hidden = true; });

screens.main = {
  html: () => `
    <h1>Starfall <span>Reach</span></h1>
    <p class="dim">Command a fleet, build a base and control the resource fields.</p>
    <div class="stack">
      <button id="learn">Tutorial<small>${store.get('tutorialDone', false) ? 'Play it again' : 'Start here'}</small></button>
      <button data-go="waves">Waves<small>Timed reinforcements or co-op defense</small></button>
      <button data-go="skirmish">Skirmish<small>Build a base against the computer</small></button>
      <button data-go="fleet">Fleet battle<small>Two fleets, no building</small></button>
      <button data-go="online">Multiplayer<small>Up to eight players</small></button>
      <button data-go="conquest">Galaxy conquest<small>Take the sector system by system</small></button>
      <button data-go="editors">Editors<small>Ships, weapons, maps and galaxies</small></button>
      <button data-go="settings">Settings<small>Graphics, sound and balance</small></button>
      <button data-go="admin">Server admin<small>Network settings, updates and restart</small></button>
      <button id="install" ${installOffer ? '' : 'hidden'}>Install app<small>Its own icon and the whole screen</small></button>
    </div>
    <p class="dim">Solo games run locally after loading.</p>`,
  wire(root) {
    root.querySelector('#learn').onclick = () => startMatch(tutorialSetup());
    root.querySelector('#install').onclick = async () => {
      const offer = installOffer;
      installOffer = null;   // the browser lets each offer be used once
      root.querySelector('#install').hidden = true;
      await offer?.prompt();
    };
  },
};

// ---------------------------------------------------------------- match setup
const POINT_CHOICES = [1000, 2000, 3000, 4000, 6000, 8000, 12000, 20000];
const CAPS = [[100, '100 (standard)'], [200, '200'], [300, '300'], [500, '500 (maximum)']];
const FACTION_IDS = () => Object.keys(DATA.factions);
const allMaps = () => ({ ...DATA.maps, ...store.get('maps', {}) });
const customContent = () => store.get('custom', { ships: {}, weapons: {} });

function defaultSlots(map, old) {
  const slots = map.starts.map((_, i) => old?.[i] || { control: i === 0 ? 'human' : 'ai', level: 'normal', faction: FACTION_IDS()[i % 2], team: i, color: i });
  // every player has their own start spot and colour; anything that does not fit the map goes back to the default
  const n = slots.length;
  // a setup saved before a faction was retired
  slots.forEach((s, i) => { if (!DATA.factions[s.faction]) { s.faction = FACTION_IDS()[i % 2]; s.sub = undefined; s.fleet = undefined; } });
  if (new Set(slots.map((s) => s.place)).size !== n || slots.some((s) => !(s.place >= 0 && s.place < n))) slots.forEach((s, i) => { s.place = i; });
  if (new Set(slots.map((s) => s.color)).size !== n || slots.some((s) => !PLAYER_COLORS[s.color])) slots.forEach((s, i) => { s.color = i; });
  return slots;
}

// a small chart of where each player starts
function startChart(d, map = allMaps()[d.map]) {
  if (!map) return '';
  const size = map.size || 1000;
  const dots = d.slots.map((s, i) => {
    const at = map.starts[s.place ?? i];
    if (!at || s.control === 'closed') return '';
    const x = 50 + (at.x / size) * 44, y = 50 + (at.z / size) * 44;
    return `<circle cx="${x}" cy="${y}" r="5.5" fill="${PLAYER_COLORS[s.color].css}" stroke="#0b1020" stroke-width="1"/><text x="${x}" y="${y + 2.2}" font-size="6.5" text-anchor="middle" fill="#0b1020" font-weight="700">${i + 1}</text>`;
  }).join('');
  return `<svg class="startChart" viewBox="0 0 100 100" width="150" height="150"><rect x="1" y="1" width="98" height="98" rx="6" fill="#0d1424" stroke="#273247"/>${dots}</svg>`;
}
// the match rules offered on the setup screen: [setting, label, choices, what follows the number]
const RULE_ROWS = [
  ['alloy', 'Starting Alloy', [0, 300, 600, 1000, 2000, 5000, 10000], ''], ['flux', 'Starting Flux', [0, 150, 500, 1000, 2500, 5000], ''], ['data', 'Starting Data', [0, 100, 500, 1000, 2500], ''],
  ['income', 'Income', [50, 75, 100, 150, 200, 300, 400], '%'], ['richness', 'Resource fields hold', [50, 100, 150, 200, 300, 400], '%'],
  ['build', 'Build speed', [50, 100, 150, 200, 300, 400], '%'], ['research', 'Research speed', [50, 100, 150, 200, 300, 400], '%'],
  ['squads', 'Starting squads', [1, 2, 3, 4, 5, 6], ''], ['tier', 'Starting upgrades', [0, 1, 2, 3], 'tier'], ['allies', 'Build off allies', [1, 0], 'toggle'], ['short', 'Short game: destroying the headquarters wins', [0, 1], 'toggle'],
];
// ways to order the lists: [mode, label]; the first is the one used until a player chooses
const SORT_MODES = {
  ships: [['name', 'Name'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['class', 'Class'], ['faction', 'Faction'], ['cost', 'Cost, high first']],
  weapons: [['name', 'Name'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['power', 'Power, high first']],
  maps: [['name', 'Name'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['size', 'Size, large first'], ['players', 'Players, most first']],
  galaxies: [['name', 'Name'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['systems', 'Systems, most first']],
  pickmaps: [['name', 'Name'], ['players', 'Players, fewest first'], ['size', 'Size, small first']],
  mounts: [['name', 'Name'], ['power', 'Power, high first']],
  fleet: [['role', 'Class'], ['name', 'Name'], ['cost', 'Cost, high first']],
};
// what a mode orders by, lowest first, for lists of [id, item]
const SORT_RANKS = {
  ships: { class: ([, s]) => Object.keys(ROLE_NAMES).indexOf(s.role), faction: ([, s]) => s.faction, cost: ([, s]) => -(s.cost?.alloy || 0) },
  weapons: { power: ([, w]) => -weaponPoints(w) },
  maps: { size: ([, m]) => -m.size, players: ([, m]) => -m.starts.length },
  galaxies: { systems: ([, g]) => -(g.systems?.length || 0) },
  pickmaps: { players: ([, m]) => m.starts.length, size: ([, m]) => m.size },
  mounts: { power: ([, w]) => -weaponPoints(w) },
};
const sortMode = (kind) => {
  const chosen = store.get('sort', {})[kind];
  return SORT_MODES[kind].some(([k]) => k === chosen) ? chosen : SORT_MODES[kind][0][0];
};
const sortSelect = (kind, label = 'Sort') => `<label class="sort">${label} <select data-sort="${kind}">${SORT_MODES[kind].map(([k, l]) => option(k, l, sortMode(kind))).join('')}</select></label>`;
// a sorted copy of [id, item] pairs; "newest" is the reverse of the order they were saved in
function sortEntries(kind, entries) {
  const mode = sortMode(kind), out = [...entries];
  if (mode === 'newest') return out.reverse();
  if (mode === 'oldest') return out;
  const rank = SORT_RANKS[kind]?.[mode], name = ([, v]) => String(v.name || '').toLowerCase();
  return out.sort((a, b) => {
    if (rank) { const x = rank(a), y = rank(b); if (x < y) return -1; if (x > y) return 1; }
    return name(a).localeCompare(name(b));
  });
}
const STANDARD_RULES = { alloy: 600, flux: 150, data: 0, income: 100, richness: 100, build: 100, research: 100, squads: 1, tier: 0, allies: 1, short: 0 };
const BONUSES = [50, 75, 100, 125, 150, 200];
const newPlanetSeed = () => Math.floor(Math.random()*1e9);
const draft = (mode) => {
  const saved = store.get(`setup.${mode}`, null);
  const map = saved && allMaps()[saved.map] ? saved.map : 'duel';
  return { ...matchOptions(saved), planetSeed:newPlanetSeed(), mode, map, cap: saved?.cap || 100, points: saved?.points || 4000, slots: defaultSlots(allMaps()[map], saved?.slots), rules: { ...STANDARD_RULES, ...saved?.rules }, rulesOpen: true };
};

function factionCard(id) {
  const f = DATA.factions[id];
  const subs = Object.values(f.subs).map((x) => `<small><b>${x.name}</b>: ${x.passive} <i>${x.ability.name}</i>: ${x.ability.text} Ship: ${DATA.ships[x.unit].name}.</small>`).join('');
  return `<div class="faction"><b style="color:${PLAYER_COLORS[f.color].css}">${f.name}</b><small>${f.blurb}</small><details><summary>Sub-factions</summary>${subs}</details></div>`;
}
const subOptions = (faction, chosen) => Object.entries(DATA.factions[faction].subs).map(([id, x]) => option(id, x.name, subKey(DATA, faction, chosen))).join('');

function slotRows(d, online) {
  const points = d.mode === 'fleet' || (d.mode === 'waves' && d.variant === 'assembly');
  const defense = d.mode === 'waves' && d.variant === 'defense';
  return d.slots.map((s, i) => {
    const controls = online
      ? [['open', 'Open for a player'], ['ai-easy', 'AI Easy'], ['ai-normal', 'AI Normal'], ['ai-hard', 'AI Hard'], ['closed', 'Closed']]
      : [['ai-easy', 'AI Easy'], ['ai-normal', 'AI Normal'], ['ai-hard', 'AI Hard'], ['closed', 'Closed']];
    const value = s.control === 'ai' ? `ai-${s.level}` : s.control;
    const who = s.control === 'human' || s.control === 'net'
      ? `<b>${esc(s.name || (i === 0 ? 'You' : 'Player'))}</b>${online ? `<small class="readyBadge" data-ready-slot="${i}"></small>` : ''}`
      : `<select data-slot="${i}" data-field="control">${controls.map(([v, l]) => option(v, l, value)).join('')}</select>`;
    return `<tr><td><select data-slot="${i}" data-field="color" style="color:${PLAYER_COLORS[s.color].css}" title="Colour">${PLAYER_COLORS.map((c, k) => `<option value="${k}" style="color:${c.css};background:#0b0f18" ${k === s.color ? 'selected' : ''}>&#9632; ${c.name}</option>`).join('')}</select></td><td>${who}</td>
      <td><select data-slot="${i}" data-field="place" title="Where on the map this player starts">${d.slots.map((_, k) => option(k, `Start ${k + 1}`, s.place ?? i)).join('')}</select></td>
      <td><select data-slot="${i}" data-field="faction">${FACTION_IDS().map((f) => option(f, DATA.factions[f].name, s.faction)).join('')}</select></td>
      <td><select data-slot="${i}" data-field="sub">${subOptions(s.faction, s.sub)}</select></td>
      <td>${defense ? (s.control === "ai" ? "Invaders" : s.control === "open" || s.control === "closed" ? "Spare" : "Defenders") : `<select data-slot="${i}" data-field="team">${d.slots.map((_, t) => option(t, `Team ${t + 1}`, s.team)).join('')}</select>`}</td>
      <td><select data-slot="${i}" data-field="bonus" title="${points ? 'Handicap: scales this player\'s points' : 'Handicap: scales this player\'s starting resources and income'}">${BONUSES.map((v) => option(v, `${v}% ${points ? 'points' : 'resources'}`, s.bonus || 100)).join('')}</select></td></tr>`;
  }).join('');
}

// Keep the selected custom map available even on browsers without a local copy.
function lobbyMaps(d) {
  const maps = allMaps();
  if (d.layout) maps[d.map] = {...d.layout, id:d.map, name:d.mapName || d.map};
  return maps;
}
function setupForm(d, online) {
  const maps = online ? lobbyMaps(d) : allMaps();
  return `
    <div class="planetSetup">
      <div id="planetPreview" role="img" aria-label="Planet preview"></div>
      <div class="row">
      ${matchFields(d)}
      ${d.planet === 'random' ? '<button type="button" id="rerollPlanet">Reroll planet</button>' : ''}
      <label>Map <select data-field="map">${sortEntries('pickmaps', Object.entries(maps)).map(([id, m]) => option(id, esc(m.name), d.map)).join('')}</select></label>
      <label>Map size <select data-field="mapScale" title="Scales the arena, starting positions and resource locations">
        ${MAP_SCALES.map(percent => {
          const width = maps[d.map]?.size * 2 * percent / 100;
          return option(percent, percent + '%' + (width ? ' &middot; ' + width + ' &times; ' + width : ''), mapScaleOf(d.mapScale));
        }).join('')}
      </select></label>
      ${sortSelect('pickmaps', 'Order maps by')}
      <label>Unit cap per player <select data-field="cap">${CAPS.map(([v, l]) => option(v, l, d.cap)).join('')}</select></label>
      ${d.mode === 'fleet' || (d.mode === 'waves' && d.variant === 'assembly') ? `<label>Points per player <select data-field="points">${(POINT_CHOICES.includes(d.points) ? POINT_CHOICES : [...POINT_CHOICES, d.points].sort((a, b) => a - b)).map((v) => option(v, v.toLocaleString('en-US'), d.points)).join('')}</select></label>` : ''}
    </div></div>
    <div class="slotsRow"><table class="slots">${slotRows(d, online)}</table>${maps[d.map]?.starts ? startChart(d,maps[d.map]) : ''}</div>${d.mode === 'fleet' || (d.mode === 'waves' && d.variant === 'assembly') ? '' : rulesForm(d)}`;
}

// starting resources, speeds and so on; the details tag keeps its place while the screen redraws
function rulesForm(d) {
  const label = (v, unit) => (unit === 'tier' ? TIER_NAMES[v] : unit === 'toggle' ? (v ? 'On' : 'Off') : `${v}${unit}`);
  return `<details class="fleet" id="rules" ${d.rulesOpen ? 'open' : ''}><summary><b>Match rules</b> <span class="dim">${JSON.stringify(d.rules) === JSON.stringify(STANDARD_RULES) ? 'standard' : 'changed'}</span></summary>
    <div class="checks">${RULE_ROWS.map(([key, name, choices, unit]) => {
      const list = choices.includes(d.rules[key]) ? choices : [...choices, d.rules[key]].sort((a, b) => a - b);
      return `<label>${name} <select data-rule="${key}">${list.map((v) => option(v, label(v, unit), d.rules[key])).join('')}</select></label>`;
    }).join('')}</div>
    <div class="row"><button id="rulesReset" ${JSON.stringify(d.rules) === JSON.stringify(STANDARD_RULES) ? 'disabled' : ''}>Standard rules</button></div></details>`;
}

function wireSetup(root, d, redraw, online) {
  const name = d.planet === 'map' ? (online ? lobbyMaps(d) : allMaps())[d.map].env : d.planet;
  const preview = root.querySelector('#planetPreview');
  preview.append(G.renderer.previewPlanet(name,d.planetSeed));
  const reroll = root.querySelector('#rerollPlanet');
  if (reroll) reroll.onclick = () => {
    d.planetSeed = (d.planetSeed + 1 + Math.floor(Math.random()*999999999)) % 1e9;
    redraw();
  };
  const rules = root.querySelector('#rules');
  if (rules) {
    rules.addEventListener('toggle', () => { d.rulesOpen = rules.open; });
    root.querySelector('#rulesReset').onclick = () => { d.rules = { ...STANDARD_RULES }; redraw(); };
  }
  root.addEventListener('change', (e) => {
    const el = e.target, field = el.dataset.field;
    if (el.dataset.rule) { d.rules[el.dataset.rule] = +el.value; redraw(); return; }
    if (!field) return;
    if (el.dataset.slot !== undefined) {
      const slot = d.slots[+el.dataset.slot];
      if (field === 'control') {
        if (el.value.startsWith('ai-')) { slot.control = 'ai'; slot.level = el.value.slice(3); } else slot.control = el.value;
      } else if (field === 'color' || field === 'place') {
        // colours and start spots are never shared: choosing one that is taken swaps with whoever has it
        const other = d.slots.find((s) => s !== slot && s[field] === +el.value);
        if (other) other[field] = slot[field];
        slot[field] = +el.value;
      } else {
        slot[field] = field === 'team' || field === 'bonus' ? +el.value : el.value;
        // another faction has other ships, so a chosen fleet no longer fits
        if (field === 'faction' || field === 'sub') {
          delete slot.fleet;
          if (online && !lobby.me && slot.control === 'human') slot.fleet = lastFleet(slot);
        }
      }
    } else if (field === 'map') {
      const map = allMaps()[el.value], guests = online ? d.slots.map((s, i) => ({ ...s, at: i })).filter((s) => s.control === 'net') : [];
      if (guests.length + 1 > map.starts.length) { lobby.status = `That map has too few places for the ${guests.length + 1} players here.`; showScreen(lobby.me ? "join" : "host"); return; }
      d.map = el.value;
      delete d.layout;
      d.slots = defaultSlots(map, d.slots);
      if (online) d.slots.forEach((s, i) => { if (i && s.control === 'human') s.control = 'open'; });
      for (const guest of guests.filter((g) => g.at >= map.starts.length)) {
        const at = d.slots.findIndex((s, i) => i && s.control !== 'net');
        Object.assign(d.slots[at], { control: 'net', name: guest.name, faction: guest.faction, sub: guest.sub });
        d.slots[at].member = guest.member;
      }
    } else if (field === 'cap') d.cap = +el.value;
    else if (field === 'points') d.points = +el.value;
    else if (field === 'mode') d.mode = el.value;
    else if (['seconds','count','mapScale'].includes(field)) d[field] = +el.value;
    else if (['variant','planet','orbit'].includes(field)) d[field] = el.value;
    else if (field === 'tier') d.tier = +el.value;
    redraw();
  });
}

// turn a form into what the simulation needs
// ---------------------------------------------------------------- fleet builder
const TIER_NAMES = ['None', 'Tier I', 'Tier II', 'Tier III'];
// every ship this player could bring: the faction's, the sub-faction's and your own designs
function fleetChoices(slot) {
  // a guest's own designs are not part of the host's match
  const custom = slot.control === 'net' || lobby?.me ? {} : cleanCustom(customContent()).ships;
  const own = Object.keys(custom).filter((id) => custom[id].faction === slot.faction && !(lobby && custom[id].design?.blueprint)).sort();
  const ids = [...rosterOf(DATA, slot.faction, subKey(DATA, slot.faction, slot.sub)), ...own];
  return ids.map((id) => ({ id, def: custom[id] || DATA.ships[id] }));
}
const shipLimit = (def, cap) => {
  const per = def.role === 'capital' ? 80 : def.per;
  return per ? Math.max(1, Math.floor(cap / per)) : Infinity;
};
// a side's points: the match total scaled by its handicap
const slotPoints = (d, s) => Math.max(POINTS_RANGE[0], Math.min(POINTS_RANGE[1], Math.round(((d.points || 4000) * (s.bonus || 100)) / 100)));
// the mix a fleet has when nothing is chosen, as squads of each type
function standardFleet(slot, points, cap) {
  const ids = rosterOf(DATA, slot.faction, subKey(DATA, slot.faction, slot.sub));
  return pointsFleet(ids, DATA.ships, points, cap,slot.sub);
}
// what a choice of squads comes to, type by type, in the order the battle fills them: points first, then the unit cap
function countFleet(slot, cap, points) {
  const choices = fleetChoices(slot), isCapital = (c) => c.def.role === 'capital';
  let ships = cap, spend = points;
  const done = new Map();
  for (const choice of [...choices.filter(isCapital), ...choices.filter((c) => !isCapital(c))]) {
    const each = squadPoints(choice.def,slot.sub);
    const squads = Math.max(0, Math.min(slot.fleet?.[choice.id] || 0, Math.floor(spend / each)));
    const count = Math.min(squads * choice.def.squad, shipLimit(choice.def, cap), ships);
    spend -= squads * each; ships -= count;
    done.set(choice.id, { ...choice, squads, ships: count, each });
  }
  return choices.map((c) => done.get(c.id));
}
function sortFleetRows(rows) {
  const mode = sortMode('fleet');
  if (mode === 'name') return [...rows].sort((a, b) => a.def.name.localeCompare(b.def.name));
  if (mode === 'cost') return [...rows].sort((a, b) => b.each - a.each);
  return rows;
}
// one side's fleet: what it brings, what that costs, and (when `editable`) buttons to change it
function fleetPanel(d, i, editable, personal = false) {
  const s = d.slots[i], points = slotPoints(d, s);
  const rows = sortFleetRows(s.fleet ? countFleet(s, d.cap, points) : []);
  const total = rows.reduce((a, r) => a + r.ships, 0), spent = rows.reduce((a, r) => a + r.squads * r.each, 0);
  const name = personal || (s.control === 'human' && !s.name) ? 'Your fleet' : s.control === 'net' || s.control === 'human' ? `${esc(s.name || 'Player')}’s fleet` : `${PLAYER_COLORS[s.color].name} fleet`;
  const note = s.fleet ? (total ? `your own mix: ${spent.toLocaleString('en-US')} of ${points.toLocaleString('en-US')} points, ${total} ship${total === 1 ? '' : 's'}` : 'empty: the standard mix will be used') : `standard mix, ${points.toLocaleString('en-US')} points`;
  return `<details class="fleet" data-fleet="${i}" ${d.open === i ? 'open' : ''}>
    <summary><span style="color:${PLAYER_COLORS[s.color].css}">■</span> <b>${name}</b> <span class="dim">${note}</span></summary>
    ${personal ? fleetPresetPanel(s) : ''}
    ${personal && rows.some(r => s.fleet[r.id] > r.squads || r.ships < r.squads * r.def.squad) ? '<p class="dim">Some squads exceed the current limits. Only ships that fit will deploy.</p>' : ''}
    ${!editable ? '' : s.fleet ? `<table class="slots">${rows.map((r) => {
      const full = r.squads && (r.ships >= shipLimit(r.def, d.cap) || total >= d.cap);
      const poor = spent + r.each > points;
      return `<tr><td>${esc(r.def.name)}<small class="dim"> ${ROLE_NAMES[r.def.role] || 'Specialist'} · ${r.def.squad} per squad · ${r.each} points</small></td>
        <td class="count"><button data-less="${i}:${r.id}" ${r.squads ? '' : 'disabled'}>−</button><b>${r.squads}</b><button data-more="${i}:${r.id}" ${poor || total >= d.cap || full ? 'disabled' : ''}>+</button></td><td class="dim">${r.ships} ship${r.ships === 1 ? '' : 's'}</td></tr>`;
    }).join('')}</table>
    <div class="row"><button data-standard="${i}">Use the standard mix</button><button data-empty="${i}">Empty</button></div>`
    : `<div class="row"><button data-custom="${i}">Choose the ships</button></div>`}
  </details>`;
}
function fleetBuilder(d, online = false, me = 0) {
  const slots = d.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.control !== 'closed' && s.control !== 'open');
  return `<div class="row"><label>Starting upgrades <select data-field="tier">${TIER_NAMES.map((n, i) => option(i, n, d.tier || 0)).join('')}</select></label>${sortSelect('fleet', 'Order ships by')}</div>
    <p class="dim">Every side spends its points on squads of ships. Each ship type has a points price per squad; the unit cap still applies.${online ? ' Players choose their own ships in the lobby.' : ''}</p>` +
    slots.map(({ s, i }) => fleetPanel(d, i, !online || i === me || s.control === 'ai', online && i === me)).join('');
}
// `after(slot)` runs once a side's fleet has changed
function wireFleetBuilder(root, d, redraw, after = () => {}) {
  function apply(index) {
    const slot = d.slots[index];
    d.open = index;
    if (root.querySelector(`[data-fleet="${index}"] [data-presets]`)) rememberFleet(slot);
    after(slot);
    redraw();
  }
  wireFleetPresets(root, d, apply);
  root.querySelectorAll('details[data-fleet]').forEach((el) => el.addEventListener('toggle', () => {
    if (el.open) d.open = +el.dataset.fleet;
    else if (d.open === +el.dataset.fleet) d.open = null;
  }));
  root.querySelector('.box').addEventListener('click', (e) => {
    const b = e.target.closest('[data-more], [data-less], [data-custom], [data-standard], [data-empty]');
    if (!b) return;
    const { more, less, custom, standard, empty } = b.dataset;
    const [index, id] = (more || less || custom || standard || empty).split(':');
    const slot = d.slots[+index];
    if (custom !== undefined) slot.fleet = standardFleet(slot, slotPoints(d, slot), d.cap);
    else if (standard !== undefined) delete slot.fleet;
    else if (empty !== undefined) slot.fleet = {};
    else slot.fleet[id] = Math.max(0, (slot.fleet[id] || 0) + (more ? 1 : -1));
    apply(+index);
  });
}

function makeSetup(d, online = false) {
  const source = (online ? lobbyMaps(d) : allMaps())[d.map];
  // The server distributes the source map. Both network peers scale it on receipt.
  const map = online ? source : scaleBattleMap(source,d.mapScale);
  const custom = cleanCustom(customContent());
  if(online)for(const [id,s] of Object.entries(custom.ships))if(s.design?.blueprint)delete custom.ships[id];
  d.mapName = map.name;
  return configureMatch({
    mode: d.mode === 'fleet' ? 'fleet' : 'war', map: { ...map, starts: map.starts.map((_, i) => map.starts[d.slots[i].place ?? i]) }, cap: d.cap, fleetSize: d.cap,
    seed: (Math.random() * 1e9) | 0, custom, balance: matchBalance(), tier: d.mode === 'fleet' ? d.tier || 0 : 0,
    ...(d.mode === 'fleet' ? {} : { rules: { ...STANDARD_RULES, ...d.rules, bonus: map.starts.map((_, i) => d.slots[i].bonus || 100) } }),
    players: map.starts.map((_, i) => {
      const s = d.slots[i];
      const closed = s.control === 'closed' || s.control === 'open';
      const name = s.name || (s.control === 'human' ? 'You' : s.control === 'ai' ? `AI ${PLAYER_COLORS[s.color].name}` : `Player ${i + 1}`);
      const fleet = d.mode === 'fleet' && !closed ? s.fleet : undefined;
      return { faction: s.faction, sub: subKey(DATA, s.faction, s.sub), team: s.team, color: s.color, level: s.level, control: closed ? 'closed' : s.control, name, ...(['fleet','waves'].includes(d.mode) && { points: slotPoints(d, s) }), ...(fleet && { fleet }) };
    }),
  }, d);
}
const soloSide = (setup) => new Set(setup.players.filter((p) => p.control !== 'closed').map((p) => p.team)).size < 2;

function setupScreen(mode, title, blurb) {
  let d;
  return {
    wide: true,
    html() {
      if (!d) {
        d = draft(mode);
        d.tier = store.get(`setup.${mode}`, null)?.tier || 0;
      }
      return `<h2>${title}</h2><p>${blurb}</p>${setupForm(d, false)}
        ${mode === 'fleet' ? fleetBuilder(d) : ''}
        <div class="factions">${FACTION_IDS().map(factionCard).join('')}</div>
        <p id="warn" class="error"></p>
        <button id="go">Start</button> <button data-go="main">Back</button>`;
    },
    wire(root) {
      root.querySelector('.box').onchange = null;
      wireSetup(root.querySelector('.box'), d, () => showScreen(mode), false);
      if (mode === 'fleet') wireFleetBuilder(root, d, () => showScreen(mode));
      root.querySelector('#go').onclick = () => {
        const setup = makeSetup(d);
        if (soloSide(setup)) { root.querySelector('#warn').textContent = setup.waves?.variant === 'defense' ? 'Choose a larger map or leave a slot for the invading AI.' : 'At least two different teams need to take part.'; return; }
        store.set(`setup.${mode}`, { ...matchOptions(d), map: d.map, cap: d.cap, points: d.points, slots: d.slots, tier: d.tier, rules: d.rules });
        d = null;
        startMatch(setup);
      };
    },
  };
}
screens.waves = setupScreen('waves', 'Waves', 'Choose your drop zone in battle. Finished ships wait for the next countdown.');
screens.skirmish = setupScreen('skirmish', 'Skirmish', 'Build a base, secure resources and destroy every enemy Command Nexus.');
screens.fleet = setupScreen('fleet', 'Fleet battle', 'No building: each side spends its points on a fleet, up to the unit cap.');

// ---------------------------------------------------------------- settings and pause
// the mouse scheme and edge scrolling, shared by the settings and pause screens
function mouseControls() {
  const now = { scheme: 'classic', edge: false, ...store.get('mouse', {}) };
  return `<div class="row"><label>Mouse controls <select id="mouseScheme">${MOUSE_SCHEMES.map(([v, l]) => option(v, l, now.scheme)).join('')}</select></label></div>
    <p class="dim" id="mouseNote">${esc((MOUSE_SCHEMES.find((s) => s[0] === now.scheme) || MOUSE_SCHEMES[0])[2])}</p>
    <div class="row"><label>Rings round ships and buildings <select id="ringMode">${RING_MODES.map(([v, l]) => option(v, l, store.get('rings', 'auto'))).join('')}</select></label></div>
    <div class="row"><label><input type="checkbox" id="mouseEdge" ${now.edge ? 'checked' : ''}> Scroll the view when the mouse is at the edge of the screen</label></div>`;
}
const RING_MODES = [['auto', 'Fade when the view is still'], ['always', 'Always shown'], ['selected', 'Only on what is selected'], ['off', 'Hidden']];
function wireMouse(root) {
  root.querySelector('#ringMode').onchange = (e) => store.set('rings', e.target.value);
  const save = (change) => store.set('mouse', { scheme: 'classic', edge: false, ...store.get('mouse', {}), ...change });
  root.querySelector('#mouseScheme').onchange = (e) => {
    save({ scheme: e.target.value });
    root.querySelector('#mouseNote').textContent = MOUSE_SCHEMES.find((s) => s[0] === e.target.value)[2];
  };
  root.querySelector('#mouseEdge').onchange = (e) => save({ edge: e.target.checked });
}

screens.settings = {
  html: () => `
    <h2>Settings</h2>
    <div class="row"><label>Graphics <select id="quality">${[['auto', `Automatic (now: ${detectQuality()})`], ['low', 'Low: tablets and older machines'], ['medium', 'Medium'], ['high', 'High']]
      .map(([v, l]) => option(v, l, qualitySetting())).join('')}</select></label></div>
    <div class="volumes">${soundSliders()}</div>
    ${mouseControls()}
    <div class="row"><label><input type="checkbox" id="showFps" ${store.get('fps', true) ? 'checked' : ''}> Show frame rate and unit count</label></div>
    <p class="dim">Changing graphics reloads the game.</p>
    ${G.renderer.pictures ? `<div class="row"><label><input type="checkbox" id="shipPictures" ${store.get('shipPictures', false) ? 'checked' : ''}> Draw ships as pictures, except close up (trial)</label></div>` : ''}
    <div class="row"><label><input type="checkbox" id="profile" ${store.get('profile', true) ? 'checked' : ''}> Send performance measurements to this server</label>
      <button id="speedTest">Run speed test</button></div>
    <p class="dim">Measurements hold timings and the kind of device, no names or chat. The speed test takes a minute or two.</p>
    <div class="row"><label>Balance file <input type="file" id="balanceFile" accept=".json,application/json"></label>
      <a href="/starfall-designer.html" target="_blank" rel="noopener">Open designer</a> <button id="balanceClear" ${store.get('balance', null) ? '' : 'disabled'}>Remove</button></div>
    <p class="dim" id="balanceNote">${store.get('balance', null) ? 'A balance file is active in new matches. In online games the host’s file is used.' : 'No balance file loaded. Standard values are active.'}</p>
    <button data-go="main">Back</button>`,
  wire(root) {
    root.querySelector('#quality').onchange = (e) => { store.set('quality', e.target.value); location.reload(); };
    root.querySelector('#showFps').onchange = (e) => store.set('fps', e.target.checked);
    root.querySelector('#profile').onchange = (e) => store.set('profile', e.target.checked);
    if (G.renderer.pictures) root.querySelector('#shipPictures').onchange = (e) => { store.set('shipPictures', e.target.checked); G.renderer.pictures.on = e.target.checked; };
    root.querySelector('#speedTest').onclick = speedTest;
    const note = root.querySelector('#balanceNote'), clear = root.querySelector('#balanceClear');
    root.querySelector('#balanceFile').onchange = async (e) => {
      let clean = null;
      try { clean = cleanBalance(JSON.parse(await e.target.files[0].text())); } catch { /* reported below */ }
      if (!clean) { note.textContent = 'That file could not be used: it is not a balance file, or it changes nothing.'; return; }
      store.set('balance', clean);
      clear.disabled = false;
      note.textContent = 'Balance file loaded. It applies to new matches.';
    };
    clear.onclick = () => { store.set('balance', null); clear.disabled = true; note.textContent = 'Balance file removed: standard values.'; };
    wireSliders(root);
    wireMouse(root);
  },
};

screens.pause = {
  html: () => `
    <h2>${G.net ? 'Menu' : 'Paused'}</h2>
    <div class="stack">
      <button id="resume">Resume</button>
      ${G.net ? '' : '<button id="restart">Restart</button>'}
      <button id="resign">${G.net ? 'Leave the match' : 'Quit to main menu'}</button>
    </div>
    <div class="volumes">${soundSliders()}</div>
    ${mouseControls()}
    <div class="row"><span class="dim">Now playing: ${esc(SOUND.playing() || 'a short rest')}</span><button id="nextTrack">Next track</button></div>`,
  wire(root) {
    wireSliders(root);
    wireMouse(root);
    root.querySelector('#nextTrack').onclick = () => { SOUND.unlock(); SOUND.skip(); setTimeout(() => { if (currentScreen === 'pause') showScreen('pause'); }, 120); };
    root.querySelector('#resume').onclick = togglePause;
    const restart = root.querySelector('#restart');
    if (restart) restart.onclick = () => startMatch({ ...G.setup, seed: (Math.random() * 1e9) | 0 }, G.after);
    root.querySelector('#resign').onclick = leaveMatch;
  },
};
function togglePause() {
  if (!G.started) return;
  if (currentScreen === 'pause') { showScreen(null); G.paused = false; }
  else { if (!G.net) G.paused = true; showScreen('pause'); }
}

function matchFields(d) {
  const select = (field,label,choices) => '<label>'+label+' <select data-field="'+field+'">'+
    Object.entries(choices).map(([key,name]) => option(key,name,String(d[field]))).join('')+'</select></label>';
  const numbers = a => Object.fromEntries(a.map(n => [n,n]));
  return (d.mode === 'waves' ?
    select('variant','Waves',{production:'Base production',defense:'Co-op defense',assembly:'Fleet assembly'}) +
    select('seconds','Drop interval (seconds)',numbers([30,60,90,120,180])) +
    (d.variant === 'production' ? '' : select('count','Drops',numbers([3,5,8,12,20]))) +
    '<small>'+({production:'Build normally. Ships deploy in batches until victory.',defense:'All humans defend together. Leave at least one slot for invading AI.',assembly:'Buy a fresh fleet each round. Empty orders get an automatic mix. Last team standing wins after the final drop.'})[d.variant]+'</small>' : '') +
    select('planet','Planet',{map:'Map default',random:'Randomized',...ENV_NAMES}) +
    select('orbit','Orbit',{surface:'Skimming',veryLow:'Very low',near:'Low',standard:'Standard',far:'Distant'});
}
