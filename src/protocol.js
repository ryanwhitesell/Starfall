const KINDS = ['sell', 'repair', 'move', 'attackMove', 'attack', 'stop', 'rally', 'build', 'produce', 'unqueue', 'cancel', 'research', 'unresearch', 'strike', 'ability', 'resign', 'warpin'];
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
  if (['move', 'attackMove', 'rally', 'strike', 'ability', 'build', 'warpin'].includes(cmd.kind) && (out.x === undefined || out.z === undefined)) return null;
  if (cmd.kind === 'warpin' && out.type === undefined) return null;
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
