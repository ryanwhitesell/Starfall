// ============================================================================
// Start-up, starting matches and the frame loop.
// ============================================================================
const canvas = $('view'), overlay = $('overlay'), ov = overlay.getContext('2d');
const mini = $('mini'), mc = mini.getContext('2d');

G.renderer = await createRenderer(canvas, qualityName());
G.fx = createFx(G.renderer);
hullStore.start(G.renderer);
if (G.renderer.pictures) G.renderer.pictures.on = store.get('shipPictures', false);
installFleet();
loadMeshes();

let accumulator = 0, loading = false, resolutionScale = 1;

// what every report to the server says about the game at that moment
crashlog.describe(() => ({
  screen: currentScreen || 'battle', quality: G.renderer.quality.level, gpu: G.renderer.gpu, room: G.net?.room?.id, online: !!G.net, slot: G.net ? G.me : undefined,
  mode: G.started ? G.setup?.mode : undefined, map: G.started ? G.setup?.map?.name : undefined, simTime: G.sim && Math.round(G.sim.time), tick: G.sim?.tick, ships: G.sim?.ships.length,
  fps: Math.round(fps), memoryMB: performance.memory && Math.round(performance.memory.usedJSHeapSize / 1e6), ping: G.net?.ping,
}));

profiler.describe({ browser: navigator.userAgent, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory, screen: `${screen.width}x${screen.height}`, pixelRatio: devicePixelRatio, touch: !!G.touch, gpu: G.renderer.gpu }, () => ({
  screen: currentScreen || 'battle', quality: G.renderer.quality.level, mode: G.started ? G.setup?.mode : undefined, map: G.started ? G.setup?.map?.name : undefined, online: !!G.net, paused: G.paused,
  simTime: G.sim && Math.round(G.sim.time), ships: G.sim?.ships.length, shots: G.sim?.shots.length, sprites: G.fx.count(), triangles: Math.round(G.renderer.stats.triangles), instances: G.renderer.stats.instances, pictures: G.renderer.pictures?.on ? G.renderer.pictures.made : undefined,
  zoom: Math.round(cam.dist), size: `${view.w}x${view.h}`, scale: Math.round(resolutionScale * 100) / 100, memoryMB: performance.memory && Math.round(performance.memory.usedJSHeapSize / 1e6), ping: G.net?.ping,
}));

// ships designed in the builder need their own meshes
function loadCustomMeshes(custom) {
  for (const [id, ship] of Object.entries(custom?.ships || {})) addShipMesh(id, customModel(ship.design, ship.radius), ship.radius);
}

async function prepare(setup) {
  // Discard saved designs that no longer belong to the active library.
  for(const name of meshNames){
    if(!name.startsWith('s_')||name==='s_view'||name==='s_hover'||setup.custom?.ships?.[name])continue;
    for(const key of [...G.renderer.meshes.keys()].filter(k=>k===name||k.startsWith(name+':'))){
      G.renderer.meshes.get(key)?.buffer.destroy();
      G.renderer.meshes.delete(key);
    }
    meshNames.delete(name);
    farNames.delete(name);
  }
  G.setup = setup;
  G.sim = createSim(DATA, setup);
  G.renderer.pictures?.clear();
  if(setup.mode!=='range'||!setup.custom?.ships?.s_view)loadCustomMeshes(setup.custom);
  loadShipStyles(setup.players);
  G.fx.clear();
  dodges.clear();
  G.selected = new Set(); G.groups = {}; G.commands = []; G.markers = []; G.pings = []; G.paused = false; G.speed = 1;
  accumulator = 0;
  resetHud();
  makeScenery();
  // have the ships of this match ready before it opens; an editor only shows what it puts there itself
  const range = setup.mode === 'range';
  const fleet = [...new Set([...(range || setup.backdrop ? [] : G.sim.players.flatMap((p) => p.roster || [])), ...G.sim.ships.map((s) => s.type)])].filter(FLEET_HULLS.has);
  const hulls = Promise.all(fleet.map((id) => hullStore.want(id, 1))).then(() => { if (!setup.backdrop && !G.renderer.quality.lite) fleet.forEach((id) => hullStore.want(id, 0)); });
  await G.renderer.setEnvironment(setup.planet && setup.planet !== 'map' ? setup.planet : setup.map.env, setup.orbit, setup.planetSeed ?? setup.seed);
  const yards = setup.mode === 'fleet' || range ? null : wantStations(setup.players);
  await yards;
  // the battle behind the menu fills in as it loads: the menu does not wait for it
  if (!setup.backdrop) await Promise.race([hulls, new Promise((r) => setTimeout(r, 4000))]);
}

// a battle that plays itself behind the menu
async function menuBattle() {
  // without a graphics card every triangle is drawn by the processor: a skirmish is enough
  const software = G.renderer.gpu.includes('swiftshader');
  const map = DATA.maps.duel;
  const sides = Object.keys(DATA.factions).sort(() => Math.random() - 0.5);
  const env = ['azure', 'ringed', 'ember', 'void'][(Math.random() * 4) | 0];
  G.me = 0;
  const prepared = prepare({ mode: 'fleet', backdrop: true, map: { ...map, env }, seed: (Math.random() * 1e6) | 0, cap: 100, fleetSize: G.renderer.quality.level && !software ? 60 : 16, players: sides.map((f, i) => ({ faction: f, sub: Object.keys(DATA.factions[f].subs)[(Math.random() * 4) | 0], team: i, color: i, control: 'ai', name: '' })) });
  await prepared;
  // a match may have been started while the sky was being painted
  if (loading || G.started || G.preview) return;
  Object.assign(cam, { x: 0, z: 0, dist: 150, wantDist: 150, yaw: -Math.PI / 2, pitch: 0.55 });
}

async function startMatch(setup, after = null, net = null) {
  if (loading) return;
  loading = true;
  G.preview = false;
  view.shift = 0;
  G.started = false;
  G.after = after;
  G.net = net;
  G.me = net ? net.me : Math.max(0, setup.players.findIndex((p) => p.control === 'human'));
  screens.loading = { html: () => '<h2>Charting the sector…</h2>' };
  showScreen('loading');
  await new Promise((r) => setTimeout(r, 30));
  const began = performance.now();
  try {
    await prepare(setup);
  } catch (error) {
    // a map or design that cannot be loaded must not leave the game stuck on this screen
    console.error(error);
    crashlog.report('match failed to load', error);
    loading = false;
    G.net?.leave();
    G.net = G.after = null;
    await menuBattle();
    screens.loading = { html: () => `<h2>That match could not be loaded</h2><p>${esc(error.message)}</p><button data-go="main">Back</button>` };
    showScreen('loading');
    return;
  }
  const at = setup.map.starts[G.me];
  const war = setup.mode === 'war';
  cam.yaw = G.sim.facing(G.me);
  // look from behind your own base towards the middle
  cam.x = at.x * (war ? 0.9 : 0.75); cam.z = at.z * (war ? 0.9 : 0.75);
  cam.dist = cam.wantDist = war ? 210 : 260;
  cam.pitch = 0.92;
  G.started = true;
  if (!speedRun) profiler.add('match loaded', { seconds: Math.round((performance.now() - began) / 100) / 10, mode: setup.mode, map: setup.map.name, quality: G.renderer.quality.level });
  crashlog.note(`match: ${setup.mode} on ${setup.map.name}, ${net ? 'online' : 'solo'}, ${G.sim.ships.length} ships`);
  hud.ended = false;
  $('hud').hidden = false;
  $('chat').hidden = !net;
  $('log').innerHTML = '';
  for (const el of document.querySelectorAll('[data-mode]')) el.hidden = el.dataset.mode !== setup.mode;
  $('help').hidden = G.touch || innerWidth < 900 || store.get('seenHelp', false);
  store.set('seenHelp', true);
  showScreen(null);
  stopTutorial();
  if (setup.tutorial) startTutorial();
  loading = false;
}

async function leaveMatch() {
  G.net?.leave();
  G.net = null;
  G.started = false;
  stopTutorial();
  $('hud').hidden = true;
  const after = G.after;
  G.after = null;
  // an abandoned conquest battle must not be won later by some other match
  G.onResult = null;
  await menuBattle();
  showScreen(after || 'main');
}

function stepSim(commands) {
  G.sim.step(commands);
  G.fx.handle(G.sim.events, G.sim, lookOf);
  SOUND.events(G.sim.events, G.sim);
  if (G.started) notice(G.sim.events);
}

// ---------------------------------------------------------------- loop
let last = performance.now(), fps = 60, simMs = 0, slowFor = 0, miniTimer = 0;
function frame(now) {
  requestAnimationFrame(frame);
  crashlog.frame(now);
  const real = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (loading || !G.sim) { profiler.pause(); return; }
  profiler.begin(now);
  if (real > 0) fps += (1 / real - fps) * Math.min(0.25, real * 3);
  const time = now / 1000;
  const Q = G.renderer.quality;

  // weak devices trade resolution for frame rate; the speed test needs it to hold still
  if (speedRun) { slowFor = 0; Object.assign(cam, speedRun.view); }
  slowFor = fps < 42 ? slowFor + real : fps > 56 ? Math.min(0, slowFor) - real : 0;
  if (slowFor > 1.5 && resolutionScale > 0.5) { resolutionScale = Math.max(0.5, resolutionScale - (fps < 25 ? 0.2 : 0.1)); slowFor = 0; }
  if (slowFor < -12 && resolutionScale < 1) { resolutionScale = Math.min(1, resolutionScale + 0.1); slowFor = 0; }
  const scale = Math.min(Math.min(devicePixelRatio || 1, 2) * Q.scale, Q.maxWidth / innerWidth) * (speedRun ? speedRun.scale || 1 : resolutionScale);
  const bar = G.started ? Math.round($('bar').getBoundingClientRect().height) : 0;
  // Keep picking and HUD overlays in the playable area. The 3D world continues
  // underneath a translucent dock, which still owns its own pointer events.
  view.screenH = Math.max(120, innerHeight - bar);
  // a weak device skips what an almost solid dock would hide
  view.renderH = hudLayout.alpha < (Q.lite ? 0.85 : 1) ? innerHeight : view.screenH;
  canvas.style.height = `${view.renderH}px`;
  overlay.style.height = `${view.screenH}px`;
  view.w = Math.max(2, Math.round(innerWidth * scale));
  view.h = Math.max(2, Math.round(view.renderH * scale));
  G.renderer.resize(view.w, view.h);

  const t0 = performance.now();
  let steps = 0;
  profiler.part('other');
  if (G.net && G.started) {
    steps = G.net.frame(real, stepSim);
    accumulator = G.net.phase;
  } else if (!G.paused) {
    accumulator = Math.min(accumulator + real * G.speed, 0.25 * Math.max(1, G.speed));
    // never spend so long catching up that the screen stops updating
    while (accumulator >= DT && steps < 12) {
      stepSim(G.commands);
      G.commands.length = 0;
      accumulator -= DT;
      steps++;
      if (performance.now() - t0 > 40) { accumulator = 0; break; }
    }
  }
  profiler.part('rules');
  if (steps) simMs += ((performance.now() - t0) / steps - simMs) * 0.05;

  if (G.started) panKeys(real);
  else if (G.preview) { panKeys(real); updateRange(real); updateSizes(); cam.yaw += real * (currentScreen === 'ships' && editorCam.spin ? 0.3 : 0); }
  else {
    cam.yaw += real * 0.02;
    if (G.sim.winner !== -1 || G.sim.time > 90) { profiler.pause(); menuBattle(); return; }
  }
  updateCamera(real, time);
  SOUND.update(real);
  const counts = buildScene(G.paused ? 1 : clamp(accumulator / DT, 0, 1), real, time);
  profiler.part('scene');
  G.renderer.draw(counts);
  profiler.part('draw');
  profiler.watch(G.renderer.device.queue);
  if(G.preview && currentScreen==='ships' && liveSockets && G.sim.ships.length)
    $('socketOverlay')?.paint(G.sim.ships[0]);
  if (G.started) {
    drawOverlay(ov, overlay);
    miniTimer -= real;
    if (miniTimer <= 0) { miniTimer = 0.1; drawMini(mini, mc); }
    updateHud(real, fps);
    updateTutorial();
    profiler.part('panels');
  }
  profiler.end();
}

// ---------------------------------------------------------------- wiring
bindInput(overlay, mini);
wireMenu();
$('tutorial').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tut]');
  if (b) { tutorialAction(b.dataset.tut); b.blur(); }
});
for (const id of ['waves', 'side', 'research', 'alert', 'actions', 'top', 'cards']) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (id === 'actions' || id === 'top') actionButton(b.dataset.act);
    else panelAction(b.dataset.act, b.dataset.arg);
    b.blur();
  });
}
$('chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  G.net?.chat($('chatInput').value);
  $('chatInput').value = '';
  $('chatInput').blur();
});
$('again').onclick = () => startMatch({ ...G.setup, seed: (Math.random() * 1e9) | 0 }, G.after);
$('quit').onclick = leaveMatch;
$('watch').onclick = () => { $('end').hidden = true; };

await menuBattle();
$('boot').hidden = true;
showScreen(location.hash.startsWith('#join=') ? 'online' : 'main');
profiler.add('started', { seconds: Math.round(performance.now() / 100) / 10, quality: G.renderer.quality.level });
requestAnimationFrame(frame);

// hook for testing from the browser console
window.game = {
  sound: SOUND, get sim() { return G.sim; }, get lobby() { return lobby; }, G, data: DATA, cam, errors: G.renderer.errors,
  stats: () => ({ fps: +fps.toFixed(1), simMs: +simMs.toFixed(2), scale: resolutionScale, tris: Math.round(G.renderer.stats.triangles), instances: G.renderer.stats.instances, sprites: G.fx.count(), sound: SOUND.ctx?.state, sounds: SOUND.played, level: +SOUND.level().toFixed(3) }),
  screen: (x, z) => project(x, 0, z),
  // fills the frame's buffers once, for measuring what drawing them costs
  bufs: () => buildScene(1, 1 / 120, performance.now() / 1000),
  start: startMatch, profiler, speedTest, get speedResult() { return speedResult; },
  // time whole frames without waiting on the screen: the biggest battle there is, from `at` seconds in
  async bench(at = 25, dist = 900, frames = 300) {
    const map = allMaps().maelstrom;
    const d = { ...draft('fleet'), map: 'maelstrom', cap: 500, slots: defaultSlots(map, []) };
    for (const s of d.slots) s.control = 'ai';
    await startMatch(makeSetup(d));
    for (let i = 0; i < at / DT; i++) G.sim.step([]);
    G.paused = true;   // stop the ordinary loop advancing the battle
    Object.assign(cam, { x: 0, z: 0, dist, wantDist: dist });
    // the same picture size every time, whatever the window
    view.w = 1920; view.h = 1080;
    G.renderer.resize(view.w, view.h);
    const total = [], scene = [], sim = [];
    let clock = performance.now() / 1000;
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      if (i % 4 === 0) { stepSim([]); sim.push(performance.now() - t0); }
      clock += 1 / 120;
      updateCamera(1 / 120, clock);
      const t1 = performance.now();
      const counts = buildScene((i % 4) / 4, 1 / 120, clock);
      scene.push(performance.now() - t1);
      G.renderer.draw(counts);
      await G.renderer.device.queue.onSubmittedWorkDone();
      total.push(performance.now() - t0);
    }
    const of = (v) => { const s = [...v].sort((a, b) => a - b); return { mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2) }; };
    return { units: G.sim.ships.length, frame: of(total), scene: of(scene), simStep: of(sim), tris: Math.round(G.renderer.stats.triangles), sprites: G.fx.count(), width: view.w, height: view.h };
  },
  setup(mode, changes) {
    const d = { ...draft(mode), ...changes };
    d.slots = defaultSlots(allMaps()[d.map], d.slots);
    return makeSetup(d);
  },
};
