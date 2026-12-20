// ============================================================================
// Tutorial: a real match against an opponent that never acts, walked through
// one step at a time. Each step ends when the player has actually done it.
// ============================================================================
const ownAll = (type) => G.sim.ships.filter((s) => s.p === G.me && s.type === type);
const built = (type) => ownAll(type).some((s) => s.progress >= 1);
const fighters = () => G.sim.ships.filter((s) => s.p === G.me && s.def.role === 'interceptor');
const homeBase = () => G.sim.setup.map.starts[G.me];
const enemyNexus = () => G.sim.ships.find((s) => s.p !== G.me && s.type === 'nexus');
const nearest = (list, from) => list.reduce((best, o) => (!best || Math.hypot(o.x - from.x, o.z - from.z) < Math.hypot(best.x - from.x, best.z - from.z) ? o : best), null);
const atLeast = (key, value) => { const me = G.sim.players[G.me]; me[key] = Math.max(me[key], value); };
const press = () => (G.touch ? 'tap' : 'click');

const TUTORIAL_STEPS = [
  {
    title: 'Look around',
    text: () => (G.touch ? 'Drag with one finger to move the view. Pinch with two to zoom.' : 'Move the view with <b>W A S D</b> and zoom with the <b>mouse wheel</b>.'),
    enter: (t) => (t.from = { x: cam.x, z: cam.z, dist: cam.wantDist }),
    done: (t) => Math.hypot(cam.x - t.from.x, cam.z - t.from.z) > 60 || Math.abs(cam.wantDist - t.from.dist) > 40,
  },
  {
    title: 'Select your fighters',
    text: () => (G.touch ? '<b>Tap</b> one of your fighters. The whole squadron is selected together.' : '<b>Click</b> a fighter, or drag a box around several. A squadron is selected together.'),
    target: () => fighters()[0],
    done: () => [...G.selected].some((id) => G.sim.byId.get(id)?.def.role === 'interceptor'),
  },
  {
    title: 'Give an order',
    text: () => (G.touch ? 'With the fighters selected, <b>tap empty space</b> to send them there.' : 'With the fighters selected, <b>right click</b> empty space to send them there.'),
    done: () => fighters().some((s) => s.order.kind === 'move' || s.order.kind === 'attackMove'),
  },
  {
    title: 'Mine Alloy',
    text: () => `Alloy pays for almost everything. ${press()} <b>Alloy Extractor</b> in the build panel, then ${press()} the ringed asteroid field.`,
    enter: () => atLeast('alloy', 600),
    target: () => nearest(G.sim.nodes.filter((n) => n.kind === 'alloy'), homeBase()),
    done: () => ownAll('extractor').length > 0,
  },
  {
    title: 'Build a Shipyard',
    text: () => `The Shipyard builds your small ships. Choose it under <b>Buildings</b> in the panel and place it near your Command Nexus.`,
    enter: () => atLeast('alloy', 700),
    done: () => built('shipyard'),
    waiting: () => ownAll('shipyard').length > 0 && 'Under construction…',
  },
  {
    title: 'Launch a squadron',
    text: () => `${press()} your Shipyard, then <b>${esc(G.sim.def(G.me, DATA.factions.concord.units[0]).name)}</b> to build another fighter squadron.`,
    enter: (t) => { atLeast('alloy', 500); t.count = fighters().length; },
    target: () => ownAll('shipyard')[0],
    done: (t) => fighters().length > t.count,
    waiting: () => ownAll('shipyard')[0]?.queue.length > 0 && 'Building…',
  },
  {
    title: 'Take an objective',
    text: () => 'Relays earn Data and extend your build area. Send fighters to the ringed Relay and stay there until it takes your colour.',
    target: () => nearest(G.sim.objectives.filter((o) => o.kind === 'relay'), homeBase()),
    done: () => G.sim.objectives.some((o) => o.kind === 'relay' && o.owner === G.me),
  },
  {
    title: 'Build a Laboratory',
    text: () => 'Laboratories make Data and research upgrades. Build one.',
    enter: () => atLeast('alloy', 600),
    done: () => built('lab'),
    waiting: () => ownAll('lab').length > 0 && 'Under construction…',
  },
  {
    title: 'Research an upgrade',
    text: () => `Open <b>Research &amp; upgrades</b>${G.touch ? '' : ' (or press <b>U</b>)'} and start any blue upgrade. Every unit and building has three tiers.`,
    enter: () => { atLeast('alloy', 600); atLeast('data', 80); },
    done: () => G.sim.players[G.me].projects.length > 0 || Object.keys(G.sim.players[G.me].levels).length > 0,
  },
  {
    title: 'Defend the base',
    text: () => 'Build a <b>Point Defence</b> turret, under <b>Defenses</b>. Towers fight on their own, and draw Power from your Nexus and Reactors.',
    enter: () => atLeast('alloy', 500),
    done: () => built('pdturret'),
    waiting: () => ownAll('pdturret').length > 0 && 'Under construction…',
  },
  {
    title: 'Use your commander ability',
    text: () => `Your sub-faction gives you <b>Bulwark</b>, a dome that stops incoming fire. ${press()} it under <b>Powers</b> in the panel${G.touch ? '' : ' (or press <b>R</b>)'}, then ${press()} near your base.`,
    enter: () => { atLeast('flux', 300); G.sim.players[G.me].abilityReady = 0; },
    done: () => G.sim.players[G.me].abilityReady > G.sim.time,
  },
  {
    title: 'Destroy the enemy Nexus',
    text: () => `Reinforcements have arrived. ${G.touch ? 'Press <b>All ships</b>, then <b>Attack-move</b>, then tap the enemy base.' : 'Press <b>Z</b> to select your fleet, <b>F</b>, then click the enemy base.'}`,
    enter: () => {
      const home = homeBase(), heading = G.sim.facing(G.me);
      const types = DATA.factions.concord.units;
      for (let i = 0; i < 6; i++) G.sim.spawn(G.me, types[i < 4 ? 2 : 1], home.x + Math.cos(heading) * 80, home.z + (i - 2.5) * 16, heading);
      const nexus = enemyNexus();
      if (nexus) { nexus.hull = nexus.def.hull * 0.3; nexus.armor = nexus.def.armor * 0.2; nexus.shield = 0; }
    },
    target: () => enemyNexus(),
    done: () => !enemyNexus(),
  },
];

const tutorial = { active: false, index: 0, mark: null, shown: '' };

function tutorialSetup() {
  const map = DATA.maps.duel;
  return {
    mode: 'war', map, cap: 100, seed: 41, tutorial: true, rules: { short: 1 },
    players: [
      { faction: 'concord', sub: 'aegis', team: 0, color: 0, control: 'human', name: 'You' },
      { faction: 'dominion', sub: 'blight', team: 1, color: 1, control: 'none', name: 'Training target' },
    ],
  };
}

function enterStep(i) {
  tutorial.index = i;
  tutorial.shown = '';
  tutorial.state = {};
  TUTORIAL_STEPS[i]?.enter?.(tutorial.state);
}
function startTutorial() {
  tutorial.active = true;
  G.sim.players[G.me].alloy = 1000;
  // the training target's guard never opens fire
  for (const s of G.sim.ships) if (s.p !== G.me && !s.def.structure) s.stun = 1e9;
  $('help').hidden = true;
  $('tutorial').hidden = false;
  enterStep(0);
}
function stopTutorial() {
  tutorial.active = false;
  tutorial.mark = null;
  $('tutorial').hidden = true;
}

function updateTutorial() {
  if (!tutorial.active) return;
  let step = TUTORIAL_STEPS[tutorial.index];
  if (step?.done(tutorial.state)) {
    SOUND.events([{ t: 'research', p: G.me }], G.sim);
    enterStep(tutorial.index + 1);
    step = TUTORIAL_STEPS[tutorial.index];
    if (!step) store.set('tutorialDone', true);
  }
  tutorial.mark = step?.target?.() || null;
  const note = step?.waiting?.() || '';
  const html = step
    ? `<small>Step ${tutorial.index + 1} of ${TUTORIAL_STEPS.length}</small><h3>${step.title}</h3><p>${step.text()}</p>${note ? `<p class="dim">${note}</p>` : ''}
       <div class="row">${step.target ? '<button data-tut="show">Show me</button>' : ''}<button data-tut="skip">Skip step</button><button data-tut="end">End tutorial</button></div>`
    : `<h3>Training complete</h3><p>Try a Skirmish next. Each faction and sub-faction plays differently.</p><div class="row"><button data-tut="end">Close</button></div>`;
  // rewrite only on change, so buttons stay pressable
  if (html !== tutorial.shown) $('tutorial').innerHTML = tutorial.shown = html;
}

function tutorialAction(act) {
  if (act === 'end') return stopTutorial();
  if (act === 'skip') {
    if (tutorial.index + 1 >= TUTORIAL_STEPS.length) return stopTutorial();
    return enterStep(tutorial.index + 1);
  }
  if (act === 'show' && tutorial.mark) { cam.x = tutorial.mark.x; cam.z = tutorial.mark.z; }
}
