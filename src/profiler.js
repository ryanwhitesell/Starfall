// ============================================================================
// Measures how smoothly the game runs in this browser and sends short summaries to the server.
// Sends timings, the state of the battle and the kind of device: no names, rooms or chat.
// ============================================================================
const profiler = (() => {
  const SECONDS = 10, SEND = 30, MOST = 4000;
  const PARTS = ['rules', 'scene', 'draw', 'panels', 'other'];
  const page = Math.random().toString(36).slice(2, 12);
  const gaps = new Float32Array(MOST), busy = new Float32Array(MOST), gpu = [], sums = new Float64Array(PARTS.length), now = new Float32Array(PARTS.length);
  let frames = 0, worst = [], started = 0, last = 0, open = false, mark = 0, gap = 0, begun = 0;
  let queue = [], sentAt = 0, waiting = false, held = false, stretch = 0, about = () => ({}), device = {};
  const on = () => store.get('profile', true) && /^http/.test(location.protocol);
  const round = (v, k = 100) => Math.round(v * k) / k;
  const at = (sorted, q) => (sorted.length ? round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]) : null);

  function clear(time = performance.now()) { frames = 0; worst = []; gpu.length = 0; sums.fill(0); started = time; stretch++; }
  // everything measured since the last cut
  function cut() {
    const time = performance.now(), n = Math.min(frames, MOST);
    if (!n) { clear(time); return null; }
    const g = gaps.slice(0, n).sort(), b = busy.slice(0, n).sort(), u = Float32Array.from(gpu).sort();
    const total = gaps.subarray(0, n).reduce((a, v) => a + v, 0);
    const out = {
      seconds: round((time - started) / 1000, 10), frames, fps: round((n * 1000) / total, 10),
      // milliseconds: from one picture to the next, work done by this page, and until the graphics chip had finished
      frame: [at(g, 0.5), at(g, 0.95), at(g, 0.99), at(g, 1)], work: [at(b, 0.5), at(b, 0.95), at(b, 1)], gpu: [at(u, 0.5), at(u, 0.95)],
      parts: Object.fromEntries(PARTS.map((k, i) => [k, round(sums[i] / frames)])), worst, ...about(),
    };
    clear(time);
    return out;
  }
  function add(kind, details) {
    if (!details || !on()) return;
    queue.push({ kind, at: Date.now(), ...details });
    if (queue.length > 60) queue.shift();
  }
  async function send() {
    if (waiting || !queue.length || !on()) return false;
    const batch = queue.splice(0, 20), time = Date.now();
    waiting = true;
    sentAt = performance.now();
    try {
      const res = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ page, build: BUILD, device, samples: batch.map(({ at: t, ...s }) => ({ ...s, ago: Math.round((time - t) / 1000) })) }) });
      if (res.status >= 500 || res.status === 429) throw Error();
      return res.ok;
    } catch { queue = [...batch, ...queue].slice(-60); return false; } finally { waiting = false; }
  }

  // called round each frame: begin, then part() as each piece of work ends, then end
  function begin(time) {
    begun = mark = performance.now();
    gap = last ? time - last : 0;
    last = time;
    open = true;
    now.fill(0);
  }
  function part(name) { const t = performance.now(); now[PARTS.indexOf(name)] += t - mark; mark = t; }
  function end() {
    if (!open) return;
    open = false;
    part('other');
    if (!gap) { if (!frames) started = performance.now(); return; }
    const spent = mark - begun, i = frames++;
    if (i < MOST) { gaps[i] = gap; busy[i] = spent; }
    for (let k = 0; k < now.length; k++) sums[k] += now[k];
    // the three longest waits, with what the page was doing in each
    if (gap > 34 && (worst.length < 3 || gap > worst[2].frame)) {
      worst.push({ frame: round(gap, 10), work: round(spent, 10), ...Object.fromEntries(PARTS.map((k, j) => [k, round(now[j], 10)])) });
      worst.sort((a, b) => b.frame - a.frame);
      worst.length = Math.min(3, worst.length);
    }
    if (held) return;
    if (mark - started > SECONDS * 1000) add('play', cut());
    if (mark - sentAt > SEND * 1000) send();
  }
  // time spent loading or in the background is not a slow frame
  function pause() { last = 0; open = false; }
  let asked = false, count = 0;
  function watch(work) {
    if (asked || count++ % 8) return;
    asked = true;
    const t = performance.now(), of = stretch;
    work.onSubmittedWorkDone().then(() => { asked = false; if (of === stretch && !document.hidden) gpu.push(performance.now() - t); }, () => { asked = false; });
  }
  document.addEventListener('visibilitychange', () => {
    pause();
    if (!document.hidden) { if (!held) clear(); return; }
    if (!held && frames > 60) add('play', cut());
    send();
  });
  addEventListener('pagehide', () => { send(); });
  return {
    begin, part, end, pause, watch, cut, add, send,
    hold: (v) => { held = v; clear(); },
    describe: (what, fn) => { device = what; about = fn; clear(); },
    get queued() { return queue.length; },
  };
})();
