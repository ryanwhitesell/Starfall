// Sums up the performance measurements players' browsers sent in.
//   node tools/profile.cjs [file] [--device android] [--build abc123] [--since 2026-12-26T18:00] [--slowest 10]
// Without a file it reads logs/profile.jsonl beside server.yaml. A file downloaded from Server admin works too.
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2), value = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const config = process.env.STARFALL_CONFIG || path.join(__dirname, '..', 'server.yaml');
const own = path.join(path.dirname(config), 'logs', 'profile.jsonl');
const files = args[0] && !args[0].startsWith('--') ? [args[0]] : [own + '.1', own].filter(fs.existsSync);
const all = files.flatMap(f => fs.readFileSync(f, 'utf8').split('\n')).flatMap(l => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });

const system = d => (/Android/.test(d?.browser) ? 'Android' : /iPhone|iPad/.test(d?.browser) ? 'iOS' : /Windows/.test(d?.browser) ? 'Windows' : /Mac OS/.test(d?.browser) ? 'Mac' : 'Other');
const label = e => `${system(e.device)}, ${e.device?.screen} at ${e.device?.pixelRatio}x, ${String(e.device?.gpu || '?').trim()}`;
const wanted = all.filter(e => label(e).toLowerCase().includes(value('--device', '').toLowerCase()) && String(e.build).startsWith(value('--build', '')) && Date.parse(e.time) >= Date.parse(value('--since', '2000-01-01')));
const median = list => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const table = rows => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); for (const r of rows) console.log('  ' + r.map((c, i) => (i ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join('  ')); };
// where the time of a slow stretch went
const blame = e => (e.frame[0] < 20 ? 'smooth' : e.work[0] > e.frame[0] * 0.6 ? 'processor' : 'graphics');

if (!wanted.length) console.log('No measurements in ' + (files.join(', ') || own));
const groups = new Map();
for (const e of wanted) { const k = `${label(e)}  ·  build ${e.build}`; groups.set(k, [...(groups.get(k) || []), e]); }
for (const [name, list] of groups) {
  console.log(`\n${name}\n  ${list[0].time.slice(0, 16)} to ${list.at(-1).time.slice(0, 16)}`);
  for (const [kind, what] of [['started', 'Opening the game'], ['match loaded', 'Loading a match']]) {
    const s = list.filter(e => e.kind === kind).map(e => e.seconds);
    if (s.length) console.log(`  ${what}: ${n(median(s))} s (${s.length} times)`);
  }
  const play = list.filter(e => e.kind === 'play' && e.mode && !e.paused);
  if (play.length) {
    console.log('  In battle, milliseconds unless it says otherwise:');
    const rows = [['', 'samples', 'fps', 'frame', 'slow 5%', 'work', 'graphics', 'rules', 'scene', 'draw', 'panels', 'ships', 'limited by']];
    for (const [zone, lo, hi] of [['Close up', 0, 200], ['Normal zoom', 200, 500], ['Zoomed out', 500, 1e9]]) {
      const s = play.filter(e => e.zoom >= lo && e.zoom < hi), m = f => median(s.map(f));
      if (!s.length) continue;
      const by = {};
      for (const e of s) by[blame(e)] = (by[blame(e)] || 0) + 1;
      rows.push([zone, s.length, n(m(e => e.fps), 0), n(m(e => e.frame[0])), n(m(e => e.frame[1])), n(m(e => e.work[0])), n(m(e => e.gpu[0])), ...['rules', 'scene', 'draw', 'panels'].map(k => n(m(e => e.parts?.[k]))), n(m(e => e.ships), 0),
        Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${Math.round((c * 100) / s.length)}%`).join(', ')]);
    }
    table(rows);
    const slow = [...play].sort((a, b) => a.fps - b.fps).slice(0, +value('--slowest', 5));
    console.log('  Slowest stretches:');
    table([['', 'fps', 'worst frame', 'zoom', 'ships', 'shots', 'triangles', 'picture', 'limited by', 'where']].concat(slow.map(e => [e.time.slice(0, 19), n(e.fps), n(e.frame[3], 0), e.zoom, e.ships, e.shots, e.triangles, e.size, blame(e), `${e.mode} on ${e.map}`])));
  }
  for (const t of list.filter(e => e.kind === 'speed test')) {
    console.log(`  Speed test at ${t.time.slice(0, 16)}, quality ${['low', 'medium', 'high'][t.quality]}, rules ${n(t.rules, 2)} ms a step${t.hidden ? ', INTERRUPTED: do not trust it' : ''}`);
    table([['', 'fps', 'frame', 'slow 5%', 'work', 'graphics', 'triangles', 'picture']].concat((t.stages || []).map(s => [s.name, n(s.fps), n(s.frame[0]), n(s.frame[1]), n(s.work[0]), n(s.gpu[0]), s.triangles, s.size])));
  }
}
