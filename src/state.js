// ============================================================================
// Shared state of the game shell, settings and saved content.
// ============================================================================
const $ = (id) => document.getElementById(id);

// one colour per player: accent paint, engine glow, map markers
const PLAYER_COLORS = [
  { name: 'Azure', accent: [0.02, 0.42, 0.55], engine: [0.15, 0.72, 1.0], css: '#4fe0ff' },
  { name: 'Crimson', accent: [0.55, 0.02, 0.05], engine: [1.0, 0.16, 0.18], css: '#ff5a66' },
  { name: 'Amber', accent: [0.62, 0.3, 0.02], engine: [1.0, 0.6, 0.12], css: '#ffb03a' },
  { name: 'Emerald', accent: [0.02, 0.45, 0.14], engine: [0.2, 1.0, 0.4], css: '#54f58a' },
  { name: 'Violet', accent: [0.28, 0.05, 0.6], engine: [0.62, 0.3, 1.0], css: '#b47aff' },
  { name: 'Rose', accent: [0.6, 0.05, 0.34], engine: [1.0, 0.25, 0.7], css: '#ff6fc4' },
  { name: 'Gold', accent: [0.55, 0.48, 0.03], engine: [1.0, 0.92, 0.25], css: '#ffe64a' },
  { name: 'Ivory', accent: [0.55, 0.58, 0.64], engine: [0.82, 0.88, 1.0], css: '#dfe8ff' },
];

const G = {
  sim: null, me: 0, setup: null, renderer: null, fx: null,
  selected: new Set(), inspect: 0, groups: {}, commands: [], markers: [],
  started: false, paused: false, speed: 1, net: null,
  placing: null, aiming: false, pinging: false, pings: [], warping: null, attackArmed: false, boxMode: false,
  touch: matchMedia('(pointer: coarse)').matches,
};

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(`starfall.${key}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`starfall.${key}`, JSON.stringify(value)); return true; } catch { return false; } },
};

// a first guess at what this device can draw
function detectQuality() {
  const small = Math.min(screen.width, screen.height) < 900;
  if (G.touch) return small || (navigator.deviceMemory || 8) <= 4 ? 'low' : 'medium';
  return (navigator.hardwareConcurrency || 8) <= 4 ? 'medium' : 'high';
}
const qualitySetting = () => store.get('quality', 'auto');
const qualityName = () => (qualitySetting() === 'auto' ? detectQuality() : qualitySetting());

// what a player's ships look like
const branchPaint = {
  line:[.13,.15,.18],ops:[.035,.043,.06],militia:[.115,.125,.06],engineers:[.64,.69,.76],
  zealot:[.31,.015,.035],artisans:[.72,.65,.48],vassal:[.135,.045,.28],silent:[.018,.25,.25]
};
// the fleet hulls' own paint: which second and third colours go with it, then the main one
const FLEET_FINISH = {
  line:[1,[.061,.065,.072]],ops:[2,[.02,.021,.026]],militia:[3,[.074,.086,.043]],engineers:[4,[.40,.43,.48]],
  zealot:[5,[.17,.012,.02]],artisans:[6,[.42,.36,.24]],vassal:[7,[.069,.036,.181]],silent:[8,[.01,.10,.11]]
};
const branchTrim = {line:[1,.4,.06],ops:[1,.41,.09],militia:[.9,.48,.05],engineers:[.04,.09,.24],
  zealot:[1,.15,.06],artisans:[1,.59,.09],vassal:[.04,.89,1],silent:[.12,1,.8]};
const looks = new WeakMap();   // asked for once per ship per frame, so build each only once
function lookOf(p) {
  const player = G.setup.players[p];
  let look = looks.get(player);
  if (!look) {
    const faction = DATA.factions[player.faction], color = PLAYER_COLORS[player.color ?? p];
    looks.set(player, (look = { hull: faction.hull, accent: color.accent, engine: color.engine, mark: color.engine, css: color.css }));
  }
  return look;
}

// hand out a command from the local player
function issue(cmd) {
  cmd.p = G.me;
  if (G.net) G.net.issue(cmd);
  else G.commands.push(cmd);
}
