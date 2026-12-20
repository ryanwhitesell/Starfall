// Local to this browser. Only the squad counts for the active slot go online.
function fleetKey(slot) {
  return 'online.fleets.' + slot.faction + '.' + subKey(DATA, slot.faction, slot.sub);
}

function readFleets(slot) {
  const data = store.get(fleetKey(slot), null);
  const presets = Array.isArray(data?.presets) ? data.presets.filter(p =>
    typeof p?.name === 'string' && p.name && p.fleet && typeof p.fleet === 'object') : [];
  return { last: data?.last ?? null, presets };
}

// Guests can only use built-in ships. Keep the saved original for future host games.
function availableFleet(slot, fleet) {
  if (!fleet || typeof fleet !== 'object') return undefined;
  const result = {};
  for (const {id} of fleetChoices(slot)) {
    const n = fleet[id];
    if (Number.isInteger(n) && n > 0 && n <= 500) result[id] = n;
  }
  return result;
}

function lastFleet(slot) {
  return availableFleet(slot, readFleets(slot).last);
}

function rememberFleet(slot) {
  const data = readFleets(slot);
  data.last = availableFleet(slot, slot.fleet) ?? null;
  if (!store.set(fleetKey(slot), data)) alert('Could not remember this fleet. Check browser storage.');
}

// Lobby snapshots rebuild the controls, including while someone is choosing a preset.
const selectedPresets = new Map();
function fleetPresetPanel(slot) {
  const {presets} = readFleets(slot);
  const selected = presets.findIndex(p=>p.name === selectedPresets.get(fleetKey(slot)));
  const faction = DATA.factions[slot.faction];
  return `<section class="presets" data-presets>
    <b>${esc(faction.name)} · ${esc(subOf(DATA, slot.faction, slot.sub).name)}</b>
    <p class="dim">Your last fleet is remembered on this browser. Named presets stay unchanged when you edit.</p>
    <div class="row">
      <input id="preset_${fleetKey(slot).split('.').slice(-2).join('_')}" data-preset-name maxlength="40" aria-label="Preset name" placeholder="Preset name">
      <button data-preset-save>Save preset</button>
    </div>
    <div class="row">
      <select aria-label="Saved fleets" data-preset-list ${presets.length ? '' : 'disabled'}>
        ${presets.length ? presets.map((p,i)=>option(i,esc(p.name),selected)).join('') : '<option>No saved presets</option>'}
      </select>
      <button data-preset-load ${presets.length ? '' : 'disabled'}>Load</button>
      <button data-preset-delete ${presets.length ? '' : 'disabled'}>Delete</button>
    </div>
    <div role="status" class="dim" data-preset-status></div>
  </section>`;
}

function wireFleetPresets(root, d, apply) {
  const panel = root.querySelector('[data-presets]');
  if (!panel) return;
  const i = +panel.closest('details').dataset.fleet;
  const slot = d.slots[i];
  const input = panel.querySelector('[data-preset-name]');
  const list = panel.querySelector('[data-preset-list]');
  const status = panel.querySelector('[data-preset-status]');
  const save = panel.querySelector('[data-preset-save]');
  const load = panel.querySelector('[data-preset-load]');
  const remove = panel.querySelector('[data-preset-delete]');
  const key = fleetKey(slot);
  const find = (data, name) => data.presets.findIndex(p=>p.name.toLowerCase() === name.toLowerCase());
  const selected = () => list.selectedOptions[0]?.textContent;
  list.onchange = () => selectedPresets.set(key,selected());
  function write(data, index, message) {
    if (!store.set(key, data)) {
      status.textContent = 'Could not save changes. Check browser storage.';
      return;
    }
    list.replaceChildren(...data.presets.map((p,n)=>new Option(p.name,String(n))));
    list.disabled = load.disabled = remove.disabled = !data.presets.length;
    if (list.disabled) list.add(new Option('No saved presets'));
    list.selectedIndex = index;
    list.onchange();
    input.value = '';
    status.textContent = message;
  }
  save.onclick = () => {
    const name = input.value.trim().slice(0,40);
    if (!name) { status.textContent = 'Enter a preset name.'; input.focus(); return; }
    const fleet = availableFleet(slot, slot.fleet ?? standardFleet(slot, slotPoints(d,slot), d.cap));
    if (!Object.keys(fleet).length) { status.textContent = 'Choose ships before saving.'; return; }
    const data = readFleets(slot);
    let index = find(data,name);
    if (index < 0) index = data.presets.length;
    else if (!confirm('Replace the saved fleet “'+data.presets[index].name+'”?')) return;
    data.presets[index] = {name,fleet};
    write(data,index,'Saved “'+name+'”.');
  };
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); save.click(); }
  };
  remove.onclick = () => {
    const data = readFleets(slot);
    const index = find(data,selected());
    if (index < 0 || !confirm('Delete the saved fleet “'+selected()+'”?')) return;
    data.presets.splice(index,1);
    write(data,Math.max(0,index-1),'Preset deleted. Your current fleet is unchanged.');
  };
  load.onclick = () => {
    const data = readFleets(slot);
    const preset = data.presets[find(data,selected())];
    if (!preset) { status.textContent = 'Preset unavailable. Reopen the lobby.'; return; }
    const fleet = availableFleet(slot,preset.fleet);
    if (!Object.keys(fleet).length) { status.textContent = 'None of these ships are available in this lobby.'; return; }
    if (Object.keys(fleet).length !== Object.keys(preset.fleet).length &&
        !confirm('Some ships are unavailable. Load the remaining squads?')) return;
    slot.fleet = fleet;
    apply(i);
  };
}
