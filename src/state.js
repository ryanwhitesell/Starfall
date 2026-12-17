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
  placing: null, aiming: false, warping: null, attackArmed: false, boxMode: false,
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
