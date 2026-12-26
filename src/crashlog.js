// ============================================================================
// Tells the server when something goes wrong in this browser. First in the bundle, so that it
// also catches a failed start. Sends no address, chat text, room secrets or saved designs.
// ============================================================================
const crashlog = (() => {
  const trail = [], seen = new Map(), started = Date.now();
  const id = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('');
  const KEY = 'starfall.alive.', UNSENT = 'starfall.unsent';
  let sent = 0, state = () => ({});
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const put = (key, v) => { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage may be full or off */ } };
  const about = () => { let now = {}; try { now = state(); } catch { /* a report must not fail over its own details */ } return now; };

  // what led up to it
  function note(text) {
    trail.push(`${((Date.now() - started) / 1000).toFixed(0)}s ${String(text).slice(0, 200)}`);
    if (trail.length > 30) trail.shift();
  }
  function post(report) {
    return fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report), keepalive: true })
      .then((res) => { if (res.status >= 500) throw Error(); });
  }
  function send(report) {
    // kept until the server can be reached: a dropped connection is often the very thing to report
    post(report).catch(() => put(UNSENT, [...(read(UNSENT) || []), report].slice(-10)));
  }
  function report(event, error, extra = {}, level = 'error') {
    const message = String(error?.message ?? error ?? '').slice(0, 1000), key = event + message, times = (seen.get(key) || 0) + 1;
    seen.set(key, times);
    // an error in the frame loop comes back every frame: say so at 1, 100 and 10,000
    if (![1, 100, 10000].includes(times) || sent >= 40) return;
    sent++;
    send({ event, level, message, stack: String(error?.stack || '').slice(0, 4000), times, page: id, build: BUILD,
      browser: navigator.userAgent, upFor: Math.round((Date.now() - started) / 1000), ...about(), ...extra, trail: trail.slice() });
    note(`${event}: ${message}`);
  }
  addEventListener('error', (e) => { if (e.error || e.message) report('script error', e.error || e.message, { at: `${e.lineno || 0}:${e.colno || 0}` }); });
  addEventListener('unhandledrejection', (e) => report('unhandled rejection', e.reason));
  addEventListener('offline', () => note('went offline'));
  addEventListener('online', () => note('back online'));
  document.addEventListener('visibilitychange', () => note(document.hidden ? 'page hidden' : 'page shown'));

  // A tab that dies cannot speak for itself. Each page holds a lock and leaves a note; a note
  // whose lock is gone belongs to a page that never got to close.
  const beat = () => put(KEY + id, { time: Date.now(), ...about(), trail: trail.slice(-12) });
  let beating = 0;
  if (navigator.locks) {
    navigator.locks.request(KEY + id, () => new Promise(() => {})).catch(() => {});
    navigator.locks.query().then(({ held }) => {
      const living = new Set(held.map((l) => l.name));
      for (const key of Object.keys(localStorage).filter((k) => k.startsWith(KEY) && k !== KEY + id && !living.has(k))) {
        const last = read(key);
        put(key, null);
        if (last) { const { time, trail: steps, ...rest } = last; send({ event: 'page crashed', level: 'error', message: 'The page went away without closing: a crashed or killed tab, browser or computer.', build: BUILD, browser: navigator.userAgent, lastSeen: new Date(time).toISOString(), ...rest, trail: steps }); }
      }
      beat();
      beating = setInterval(beat, 5000);
    }).catch(() => {});
    addEventListener('pagehide', () => { clearInterval(beating); put(KEY + id, null); });
    addEventListener('pageshow', (e) => { if (e.persisted) { beat(); beating = setInterval(beat, 5000); } });
  }
  const waiting = read(UNSENT);
  if (waiting) { put(UNSENT, null); for (const r of waiting) send({ ...r, late: true }); }

  // called every frame: a picture that stood still for seconds is worth knowing about
  let last = 0;
  document.addEventListener('visibilitychange', () => { last = 0; });
  function frame(now) {
    if (last && now - last > 4000 && !document.hidden) report('game froze', `No picture for ${((now - last) / 1000).toFixed(0)} seconds`, {}, 'warn');
    last = now;
  }
  return { note, report, frame, describe: (fn) => { state = fn; } };
})();
