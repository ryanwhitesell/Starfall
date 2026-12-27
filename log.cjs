// The server's log: one JSON object per line in logs/starfall.log, beside server.yaml.
// Holds server events and the errors players' browsers send in. Read it with  node tools/logs.cjs
const fs = require('node:fs');
const path = require('node:path');
const LEVELS = ['info','warn','error'];
const KEEP = 500, MAX_BYTES = 2e6, MAX_MATCHES = 10, MAX_PROFILE = 20e6;

// Reports come from outside: plain values only, bounded in depth, count and length.
function tidy(value, depth = 0) {
  if (typeof value === 'string') return value.slice(0, 4000);
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean' || value == null) return value ?? null;
  if (typeof value !== 'object' || depth > 3) return null;
  if (Array.isArray(value)) return value.slice(0, 40).map(v => tidy(v, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [k.slice(0, 60), tidy(v, depth + 1)]));
}
const describe = error => ({message: String(error?.message ?? error), stack: String(error?.stack || '').slice(0, 4000)});

// Without a folder the log lives in memory only, as in the tests.
function createLog(dir) {
  const file = dir && path.join(dir, 'starfall.log');
  let recent = [], serial = 0;
  const read = f => {
    try { return fs.readFileSync(f, 'utf8').split('\n').flatMap(line => { try { return line ? [JSON.parse(line)] : []; } catch { return []; } }); }
    catch { return []; }
  };
  if (file) {
    try { fs.mkdirSync(dir, {recursive: true}); } catch { /* writing reports it */ }
    recent = [...read(file + '.1'), ...read(file)].slice(-KEEP);
  }
  function write(level, event, details = {}) {
    const entry = {time: new Date().toISOString(), level: LEVELS.includes(level) ? level : 'info', event, ...tidy(details)};
    recent.push(entry);
    if (recent.length > KEEP) recent.shift();
    if (!file) return;
    // A log that cannot be written must never take the game down with it.
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, file + '.1');
      fs.appendFileSync(file, JSON.stringify(entry) + '\n');
    } catch (error) { console.error('Could not write the log:', error.message); }
  }
  // Everything needed to play a broken match again: its setup and every order, turn by turn.
  function match(record) {
    if (!dir) return;
    try {
      const name = `match-${new Date().toISOString().replace(/[:.]/g, '-')}-${++serial}.json`;
      fs.writeFileSync(path.join(dir, name), JSON.stringify(record));
      for (const old of fs.readdirSync(dir).filter(f => /^match-.*\.json$/.test(f)).sort().slice(0, -MAX_MATCHES)) fs.rmSync(path.join(dir, old));
      return name;
    } catch (error) { console.error('Could not save the match:', error.message); }
  }
  // Performance measurements from players' browsers, one per line, kept apart so that they never push out a crash.
  const profileFile = dir && path.join(dir, 'profile.jsonl');
  function profile(entries) {
    if (!dir) return;
    try {
      if (fs.existsSync(profileFile) && fs.statSync(profileFile).size > MAX_PROFILE) fs.renameSync(profileFile, profileFile + '.1');
      fs.appendFileSync(profileFile, entries.map(e => JSON.stringify(tidy(e)) + '\n').join(''));
    } catch (error) { console.error('Could not save the measurements:', error.message); }
  }
  // the newest of them as text, whole lines only
  function profiles(most = 8e6) {
    let text = '';
    for (const f of dir ? [profileFile, profileFile + '.1'] : []) {
      try { text = fs.readFileSync(f, 'utf8') + text; } catch { /* nothing there yet */ }
      if (text.length >= most) break;
    }
    return text.length > most ? text.slice(text.indexOf('\n', text.length - most) + 1) : text;
  }
  return {
    file, match, profile, profiles,
    info: (event, details) => write('info', event, details),
    warn: (event, details) => write('warn', event, details),
    error: (event, details) => write('error', event, details),
    write,
    recent: () => recent.slice(),
  };
}
module.exports = {createLog, describe, tidy};
