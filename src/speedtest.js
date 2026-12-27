// ============================================================================
// The speed test: one fixed battle, stopped at one moment, drawn from three distances and then with
// parts of the picture left out. The same scene every time, so two runs can be compared.
// ============================================================================
const SPEED_STAGES = [
  ['Zoomed out', 700], ['Normal zoom', 300], ['Close up', 120],
  ['Close up, no ships', 120, { skip: 'hulls' }], ['Close up, simplest ships', 120, { skip: 'detail' }], ['Close up, second time', 120],
  ['Close up, no background', 120, { skip: 'sky' }], ['Close up, no glow', 120, { skip: 'bloom' }], ['Close up, no shots or trails', 120, { skip: 'sprites' }],
  ['Close up, half resolution', 120, { scale: 0.5 }], ['Close up, third time', 120],
];
let speedResult = null, speedRun = null;

async function speedTest() {
  if (speedRun || loading || G.net) return;
  const run = speedRun = { stopped: false }, cover = document.createElement('div');
  cover.id = 'speedNote';
  cover.innerHTML = '<div class="panel"><p id="speedStage" role="status">Getting the battle ready…</p><button id="speedStop">Stop</button></div>';
  document.body.append(cover);
  $('speedStop').onclick = () => { run.stopped = true; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const R = G.renderer, stages = [];
  let hidden = false;
  const look = () => { hidden ||= document.hidden; };
  document.addEventListener('visibilitychange', look);
  speedResult = null;
  profiler.hold(true);
  try {
    const sides = ['human', 'alien'].map((f, i) => ({ faction: f, sub: Object.keys(DATA.factions[f].subs)[0], team: i, color: i, control: 'ai', name: '' }));
    await startMatch({ mode: 'fleet', map: DATA.maps.duel, seed: 4242, cap: 100, fleetSize: 60, players: sides }, 'speedtest');
    // twenty seconds in, both fleets are in the thick of it
    G.paused = true;
    let rules = 0;
    for (let i = 0; i < 600 && !run.stopped; i++) {
      const t = performance.now();
      G.sim.step([]);
      if (i >= 300) rules += performance.now() - t;
      if (i % 20 === 19) await wait(0);
    }
    const ships = G.sim.ships, x = ships.reduce((a, s) => a + s.x, 0) / ships.length, z = ships.reduce((a, s) => a + s.z, 0) / ships.length;
    // look close once first, so that loading the detailed ships is not measured
    run.view = { x, z, dist: 120, wantDist: 120, yaw: 0.9, pitch: 0.75 };
    await wait(2500);
    for (const [name, dist, change = {}] of SPEED_STAGES) {
      if (run.stopped) break;
      $('speedStage').textContent = `Speed test ${stages.length + 1} of ${SPEED_STAGES.length}: ${name}`;
      run.view = { x, z, dist, wantDist: dist, yaw: 0.9, pitch: 0.75 };
      run.scale = change.scale || 1;
      R.skip = change.skip || '';
      await wait(800);
      profiler.cut();
      await wait(3600);
      const { worst, ...cut } = profiler.cut() || {};
      if (cut.frames) stages.push({ name, frames: cut.frames, fps: cut.fps, frame: cut.frame, work: cut.work, gpu: cut.gpu, parts: cut.parts, triangles: cut.triangles, size: cut.size });
    }
    if (!run.stopped) {
      speedResult = { rules: Math.round((rules / 300) * 100) / 100, quality: R.quality.level, ships: ships.length, hidden, stages };
      profiler.add('speed test', speedResult);
      speedResult.sent = await profiler.send();
    }
  } finally {
    R.skip = '';
    speedRun = null;
    document.removeEventListener('visibilitychange', look);
    profiler.hold(false);
    cover.remove();
    if (G.started) await leaveMatch();
  }
}

screens.speedtest = {
  html: () => {
    const r = speedResult, ms = (v) => (v == null ? '–' : `${v.toFixed(1)} ms`);
    if (!r) return '<h2>Speed test</h2><p>The test was stopped before it finished.</p><button id="speedAgain">Run it again</button> <button data-go="settings">Back</button>';
    return `
    <h2>Speed test</h2>
    <table class="speed"><tr><th></th><th>Frames per second</th><th>Slow frames</th><th>Page work</th><th>Graphics</th></tr>
      ${r.stages.map((s) => `<tr><td>${s.name}</td><td>${s.fps.toFixed(0)}</td><td>${ms(s.frame[1])}</td><td>${ms(s.work[0])}</td><td>${ms(s.gpu[0])}</td></tr>`).join('')}</table>
    <p class="dim">Every run draws the same battle of ${r.ships} ships. The game rules take ${r.rules} ms a step. The browser never draws faster than the screen refreshes, so compare Graphics when the frame rate is already high.</p>
    ${r.hidden ? '<p class="error">The page was in the background for part of the test, so run it again.</p>' : ''}
    <p class="dim">${r.sent ? 'The result was saved on the server.' : 'The result could not be sent to the server, so it is only shown here.'}</p>
    <button id="speedAgain">Run it again</button> <button data-go="settings">Back</button>`;
  },
  wire(root) { root.querySelector('#speedAgain').onclick = speedTest; },
};
