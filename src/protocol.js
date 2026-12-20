const KINDS = ['dropZone', 'waveAdd', 'waveClear', 'sell', 'repair', 'move', 'attackMove', 'attack', 'stop', 'rally', 'build', 'produce', 'unqueue', 'cancel', 'research', 'unresearch', 'strike', 'ability', 'resign', 'warpin'];
// keep only well-formed commands; the sender cannot choose which player it is
function cleanCommand(cmd, p, base) {
  if (!cmd || !KINDS.includes(cmd.kind)) return null;
  const out = { kind: cmd.kind, p };
  for (const key of ['x', 'z']) if (cmd[key] !== undefined) { if (!Number.isFinite(cmd[key])) return null; out[key] = Math.max(-2000, Math.min(2000, cmd[key])); }
  for (const key of ['id', 'target']) if (cmd[key] !== undefined) { if (!Number.isInteger(cmd[key])) return null; out[key] = cmd[key]; }
  for (const key of ['type', 'unit']) {
    if (cmd[key] === undefined) continue;
    const known = typeof cmd[key] === 'string' && (Object.hasOwn(base, cmd[key]) || Object.hasOwn(DATA.upgrades, cmd[key]));
    if (!known) return null;
    out[key] = cmd[key];
  }
  // an order without a destination would put ships at "nowhere" in everyone's game
  if (['move', 'attackMove', 'rally', 'strike', 'ability', 'build', 'warpin', 'dropZone'].includes(cmd.kind) && (out.x === undefined || out.z === undefined)) return null;
  if (['warpin','waveAdd'].includes(cmd.kind) && out.type === undefined) return null;
  if (cmd.kind === 'attack' && out.target === undefined) return null;
  if (['sell', 'repair', 'move', 'attackMove', 'attack', 'stop', 'rally'].includes(cmd.kind)) {
    if (!Array.isArray(cmd.ids)) return null;
    out.ids = cmd.ids.slice(0, 700).filter(Number.isInteger);
  }
  if (cmd.kind === 'repair') out.on = cmd.on !== false;
  if (['build', 'research', 'unresearch'].includes(cmd.kind) && !out.type) return null;
  if (cmd.kind === 'produce' && !out.unit) return null;
  return out;
}
const cleanText = (text) => String(text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160);
const cleanName = (name) => cleanText(name).slice(0, 18) || 'Player';
const PROTOCOL = 1;

// Shared by ship designs and multiplayer paint validation.
const PAINTS = { faction: ['Faction colours'], obsidian: ['Obsidian', [0.022, 0.022, 0.03]], blood: ['Blood red', [0.13, 0.012, 0.016]], bone: ['Bone', [0.34, 0.29, 0.2]], steel: ['Bare steel', [0.2, 0.23, 0.27]], venom: ['Venom green', [0.03, 0.1, 0.035]], cobalt: ['Cobalt', [0.022, 0.05, 0.17]],
  copper: ['Copper', [0.38, 0.13, 0.045]], ivory: ['Ivory', [0.58, 0.55, 0.46]],
  violet: ['Violet', [0.16, 0.045, 0.31]], jade: ['Jade', [0.018, 0.24, 0.18]],
};

function matchOptions(d = {}) {
  const pick = (key, values) => values.includes(d?.[key]) ? d[key] : values[0];
  return {
    variant: pick('variant', ['production','defense','assembly']),
    seconds: pick('seconds', [60,30,90,120,180]),
    count: pick('count', [5,3,8,12,20]),
    orbit: pick('orbit', ['standard','near','far']),
    planet: pick('planet', ['map','azure','ringed','ember','void','city','siege']),
  };
}
function configureMatch(setup, d) {
  const {variant, seconds, count, orbit, planet} = matchOptions(d);
  Object.assign(setup, {orbit, planet});
  if (d.mode !== 'waves') return setup;
  setup.waves = {variant, seconds, count};
  if (variant === 'assembly') {
    setup.mode = 'fleet';
    setup.rules = undefined;
    for (const p of setup.players) delete p.fleet;
  }
  if (variant === 'defense') {
    const players = setup.players;
    if (!players.some(p => p.control === 'ai')) {
      const spare = players.find(p => p.control === 'closed');
      if (spare) Object.assign(spare, {control:'ai', name:'Invaders'});
    }
    for (const p of players) p.team = p.control === 'ai' ? 1 : 0;
  }
  return setup;
}
