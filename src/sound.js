// ============================================================================
// Sound: every effect and the music are synthesised here, so there are no files
// to load. Cosmetic only; driven by simulation events.
// ============================================================================
const VOLUME_DEFAULTS = { master: 0.8, effects: 0.8, music: 0.5 };
const MAX_VOICES = 28;
// shortest time between two sounds of one kind, in seconds
const GAPS = { pulse: 0.055, plasma: 0.07, bullet: 0.045, beam: 0.25, missile: 0.14, bomb: 0.14, shield: 0.07, hull: 0.06, boom: 0.07, big: 0.2, alert: 7, intercept: 0.12, click: 0.04, final: 0.4 };
// D minor, low and wide: each chord lasts two bars
const CHORDS = [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64], [50, 57, 62, 69], [43, 55, 58, 62], [46, 53, 58, 65], [45, 57, 61, 64]];
const BEAT = 0.6;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

function createSound() {
  const sound = { ctx: null, heat: 0, played: 0 };
  let meter, master, effects, music, noiseBuffer, echo, voices = 0, nextBeat = 0, beat = 0;
  const last = {};
  sound.volumes = { ...VOLUME_DEFAULTS, ...store.get('volume', {}) };

  const gainNode = (value, out) => {
    const g = sound.ctx.createGain();
    g.gain.value = value;
    g.connect(out);
    return g;
  };

  // browsers only allow audio after the player touches the page
  sound.unlock = () => {
    if (sound.ctx) { if (sound.ctx.state === 'suspended') sound.ctx.resume(); return; }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = (sound.ctx = new Context());
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.connect(ctx.destination);
    meter = ctx.createAnalyser();
    limiter.connect(meter);
    master = gainNode(0, limiter);
    effects = gainNode(0, master);
    music = gainNode(0, master);
    // a soft echo gives the music its sense of space
    echo = ctx.createDelay(1);
    echo.delayTime.value = BEAT * 0.75;
    const feedback = gainNode(0.36, echo), damp = ctx.createBiquadFilter();
    damp.frequency.value = 1800;
    echo.connect(damp);
    damp.connect(feedback);
    damp.connect(music);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    sound.apply();
  };

  // loudest sample of the last few milliseconds, for testing
  sound.level = () => {
    if (!meter) return 0;
    const wave = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(wave);
    return wave.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  };
  sound.apply = () => {
    if (!sound.ctx) return;
    master.gain.value = sound.volumes.master;
    effects.gain.value = sound.volumes.effects;
    music.gain.value = sound.volumes.music * 0.7;
  };
  sound.setVolume = (key, value) => {
    sound.volumes[key] = clamp(+value || 0, 0, 1);
    store.set('volume', sound.volumes);
    sound.apply();
  };

  // ------------------------------------------------ building blocks
  // one enveloped source: an oscillator, or filtered noise
  function voice({ wave, from, to = from, dur, gain, delay = 0, attack = 0.004, filter, cutoff, cutoffTo = cutoff, q = 1, pan = 0, out = effects, send = false }) {
    if (voices >= MAX_VOICES && out === effects) return;
    const ctx = sound.ctx, t = ctx.currentTime + delay;
    let source;
    if (wave === 'noise') {
      source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
    } else {
      source = ctx.createOscillator();
      source.type = wave;
      source.frequency.setValueAtTime(from, t);
      source.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    }
    let node = source;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter; f.Q.value = q;
      f.frequency.setValueAtTime(cutoff, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, cutoffTo), t + dur);
      node.connect(f);
      node = f;
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(env);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -0.8, 0.8);
      env.connect(p);
      p.connect(out);
    } else env.connect(out);
    if (send) env.connect(echo);
    if (out === effects) { voices++; source.onended = () => voices--; }
    source.start(t, wave === 'noise' ? Math.random() : 0);
    source.stop(t + dur + 0.05);
    sound.played++;
  }

  const ready = (kind) => {
    const now = sound.ctx.currentTime;
    if (now - (last[kind] ?? -99) < (GAPS[kind] || 0)) return false;
    last[kind] = now;
    return true;
  };
  const chime = (notes, step, gain, wave = 'triangle') => notes.forEach((n, i) => voice({ wave, from: hz(n), dur: 0.5, gain, delay: i * step, send: true }));

  // ------------------------------------------------ effects
  const SHOTS = {
    pulse: (g, pan) => voice({ wave: 'sawtooth', from: 1500, to: 260, dur: 0.1, gain: 0.09 * g, filter: 'lowpass', cutoff: 4200, cutoffTo: 900, pan }),
    plasma: (g, pan) => { voice({ wave: 'sine', from: 520, to: 90, dur: 0.2, gain: 0.2 * g, pan }); voice({ wave: 'square', from: 260, to: 70, dur: 0.16, gain: 0.04 * g, pan }); },
    bullet: (g, pan) => { voice({ wave: 'noise', dur: 0.06, gain: 0.16 * g, filter: 'bandpass', cutoff: 2200, cutoffTo: 700, q: 0.9, pan }); voice({ wave: 'square', from: 150, to: 60, dur: 0.05, gain: 0.05 * g, pan }); },
    missile: (g, pan) => voice({ wave: 'noise', dur: 0.45, gain: 0.1 * g, attack: 0.08, filter: 'bandpass', cutoff: 500, cutoffTo: 2600, q: 1.4, pan }),
    bomb: (g, pan) => voice({ wave: 'sine', from: 170, to: 55, dur: 0.22, gain: 0.22 * g, pan }),
  };
  function explosion(size, g, pan) {
    const dur = clamp(0.25 + size * 0.055, 0.25, 2.2);
    voice({ wave: 'noise', dur, gain: (0.18 + Math.min(0.3, size * 0.012)) * g, filter: 'lowpass', cutoff: 2400 - Math.min(1600, size * 70), cutoffTo: 60, pan });
    voice({ wave: 'sine', from: 110 - Math.min(60, size * 2.5), to: 26, dur: dur * 0.8, gain: 0.25 * g, pan });
    if (size > 9) for (let i = 1; i < 4; i++) voice({ wave: 'noise', dur: 0.5, gain: 0.16 * g, delay: i * 0.22, filter: 'lowpass', cutoff: 900, cutoffTo: 80, pan: pan + (Math.random() - 0.5) * 0.4 });
  }

  // how loud and where, from the camera's point of view
  function place(e) {
    if (e.x === undefined) return { g: 1, pan: 0 };
    const d = Math.hypot(e.x - cam.x, e.z - cam.z);
    const near = clamp(1.25 - d / (cam.dist * 1.3 + 110), 0, 1);
    const g = near * clamp(230 / cam.dist, 0.3, 1) * (G.started ? 1 : 0.25);
    const p = project(e.x, 0, e.z);
    return { g, pan: p ? (p.x / innerWidth) * 1.4 - 0.7 : 0 };
  }

  sound.events = (events, sim) => {
    if (!sound.ctx || sound.ctx.state !== 'running' || G.preview && currentScreen !== 'weapons') return;
    const me = G.started ? G.me : -1;
    for (const e of events) {
      if (e.t === 'fire' || e.t === 'beam') {
        const w = e.weapon, kind = e.t === 'beam' ? 'beam' : w.type;
        const { g, pan } = place(e);
        if (g < 0.04 || !ready(kind)) continue;
        if (kind === 'beam') {
          const big = w.visual.width > 1.5, dur = w.duration || 1.2;
          voice({ wave: 'sawtooth', from: big ? 90 : 190, to: big ? 70 : 170, dur, gain: (big ? 0.14 : 0.07) * g, attack: 0.08, filter: 'lowpass', cutoff: 1400, cutoffTo: 500, pan });
          voice({ wave: 'sine', from: big ? 420 : 880, to: big ? 300 : 760, dur, gain: 0.035 * g, attack: 0.1, pan });
        } else SHOTS[kind]?.(g, pan);
      } else if (e.t === 'hit') {
        const { g, pan } = place(e);
        if (g < 0.1) continue;
        if (e.layer === 'shield') { if (ready('shield')) voice({ wave: 'sine', from: 1250, to: 820, dur: 0.09, gain: 0.04 * g, pan }); }
        else if (ready('hull')) voice({ wave: 'noise', dur: 0.05, gain: 0.08 * g, filter: 'highpass', cutoff: 1500, pan });
        sound.heat = Math.min(1, sound.heat + (e.big ? 0.004 : 0.002));
      } else if (e.t === 'death' || e.t === 'splash' || e.t === 'burst') {
        const { g, pan } = place(e);
        const size = e.t === 'death' ? (e.cls === 0 ? 3 : e.radius) : e.t === 'burst' ? 4 : Math.min(5, e.weapon.splash * 0.4);
        if (e.t === 'death') sound.heat = Math.min(1, sound.heat + 0.02 + e.cls * 0.02);
        if (g < 0.05 && !(e.t === 'death' && e.cls >= 2)) continue;
        if (ready(size > 8 ? 'big' : 'boom')) explosion(size, Math.max(g, size > 8 ? 0.2 : 0), pan);
        // large ships take a while to come apart: the last blast is heard when it happens
        if (e.t === 'death' && e.cls >= 2 && ready('final')) {
          const delay = e.cls === 3 ? 3.1 : 1.8, loud = Math.max(g, 0.25);
          voice({ wave: 'sine', from: 78, to: 22, dur: 1.6, gain: 0.34 * loud, delay, pan });
          voice({ wave: 'noise', dur: 1.9, gain: 0.3 * loud, delay, filter: 'lowpass', cutoff: 1500, cutoffTo: 50, pan });
        }
      } else if (e.t === 'ram') {
        const { g, pan } = place(e);
        if (g > 0.1 && ready('boom')) { voice({ wave: 'square', from: 220, to: 70, dur: 0.18, gain: 0.12 * g, pan }); voice({ wave: 'noise', dur: 0.2, gain: 0.2 * g, filter: 'bandpass', cutoff: 900, q: 2, pan }); }
      } else if (e.t === 'intercept') {
        const { g, pan } = place(e);
        if (g > 0.1 && ready('intercept')) voice({ wave: 'square', from: 2400, to: 900, dur: 0.05, gain: 0.04 * g, pan });
      } else if (e.t === 'emp') {
        const { g, pan } = place(e);
        if (g > 0.05) voice({ wave: 'sawtooth', from: 70, to: 900, dur: 0.4, gain: 0.1 * g, filter: 'bandpass', cutoff: 1200, q: 3, pan });
      } else if (e.t === 'ability') {
        const { g, pan } = place(e);
        const loud = e.p === me ? Math.max(0.5, g) : g;
        if (loud < 0.05) continue;
        voice({ wave: 'noise', dur: 0.9, gain: 0.12 * loud, attack: 0.3, filter: 'bandpass', cutoff: 300, cutoffTo: 3200, q: 2, pan });
        const notes = { dome: [62, 69, 74], bloom: [65, 69, 72, 77], mark: [74, 81], weaken: [50, 49], plague: [46, 47], silence: [57, 45], frenzy: [50, 56, 62], vanish: [86, 79, 74], juryrig: [45, 52, 57] }[e.effect] || [60, 67];
        notes.forEach((n, i) => voice({ wave: 'triangle', from: hz(n), dur: 0.8, gain: 0.09 * loud, delay: i * 0.09, pan, send: true }));
      } else if (e.t === 'strikeWarn') {
        for (let i = 0; i < 3; i++) voice({ wave: 'sawtooth', from: 620, to: 930, dur: 0.35, gain: 0.08, delay: i * 0.45, filter: 'lowpass', cutoff: 2000 });
      } else if (e.t === 'warpWarn') {
        const { g, pan } = place(e);
        const loud = e.p === me ? Math.max(0.6, g) : g;
        if (loud > 0.05) voice({ wave: 'sawtooth', from: 60, to: 720, dur: 2.5, gain: 0.07 * loud, attack: 1.8, filter: 'lowpass', cutoff: 2400, pan });
      } else if (e.t === 'warpIn') {
        const { g, pan } = place(e);
        const loud = e.p === me ? Math.max(0.6, g) : g;
        if (loud > 0.05) {
          voice({ wave: 'noise', dur: 0.7, gain: 0.22 * loud, filter: 'bandpass', cutoff: 3000, cutoffTo: 200, q: 2, pan });
          voice({ wave: 'sine', from: 130, to: 32, dur: 0.8, gain: 0.2 * loud, pan });
        }
      } else if (e.t === 'reserve' && e.p === me) {
        chime([64, 71, 76], 0.1, 0.09);
      } else if (e.t === 'strike') {
        explosion(30, 0.9, 0);
      } else if (e.t === 'placed' && e.p === me) {
        voice({ wave: 'square', from: 180, to: 90, dur: 0.12, gain: 0.1 });
        voice({ wave: 'noise', dur: 0.12, gain: 0.12, filter: 'bandpass', cutoff: 1600, q: 4, delay: 0.06 });
      } else if (e.t === 'ready' && e.p === me) chime([69, 76], 0.1, 0.09);
      else if (e.t === 'research' && e.p === me) chime([69, 73, 76, 81], 0.08, 0.08);
      else if (e.t === 'captureSite') chime(e.p === me ? [62, 69, 74] : [62, 61], 0.12, e.p === me ? 0.1 : 0.05);
      else if (e.t === 'captured' && e.p === me) chime([57, 64], 0.09, 0.08, 'square');
      else if (e.t === 'eliminated' && G.started) chime([45, 44, 38], 0.22, 0.14, 'sawtooth');
      else if (e.t === 'alert' && e.p === me && ready('alert')) chime([81, 76, 81, 76], 0.13, 0.07, 'square');
    }
  };

  sound.click = () => { if (sound.ctx && ready('click')) voice({ wave: 'triangle', from: 900, to: 620, dur: 0.06, gain: 0.09 }); };
  sound.result = (won) => { if (sound.ctx) chime(won ? [62, 66, 69, 74, 78] : [62, 58, 55, 50], won ? 0.14 : 0.3, 0.14); };

  // ------------------------------------------------ music
  // schedules a little ahead of the clock; battles bring in percussion
  sound.update = (dt) => {
    sound.heat *= Math.exp(-dt * 0.12);
    const ctx = sound.ctx;
    if (!ctx || ctx.state !== 'running' || !sound.volumes.music || !sound.volumes.master) return;
    if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
    while (nextBeat < ctx.currentTime + 0.25) {
      const delay = nextBeat - ctx.currentTime;
      const step = beat % 8, chord = CHORDS[Math.floor(beat / 8) % CHORDS.length];
      const hot = G.started && sound.heat > 0.25;
      if (step === 0) {
        for (const n of chord) for (const detune of [-0.07, 0.07]) voice({ wave: 'sawtooth', from: hz(n + detune), dur: BEAT * 9, gain: 0.02, delay, attack: 1.6, filter: 'lowpass', cutoff: 420, cutoffTo: hot ? 1100 : 640, out: music });
        voice({ wave: 'sine', from: hz(chord[0] - 12), dur: BEAT * 8, gain: 0.14, delay, attack: 0.4, out: music });
      }
      // a sparse bell line over the pad
      if (step % 2 === 1 && Math.random() < (hot ? 0.75 : 0.4)) voice({ wave: 'triangle', from: hz(chord[1 + ((Math.random() * 3) | 0)] + 12), dur: 1.1, gain: 0.04, delay, out: music, send: true });
      if (hot) {
        if (step % 2 === 0) voice({ wave: 'sine', from: 120, to: 40, dur: 0.22, gain: 0.22, delay, out: music });
        for (const half of [0, 0.5]) voice({ wave: 'noise', dur: 0.04, gain: half ? 0.02 : 0.035, delay: delay + BEAT * half, filter: 'highpass', cutoff: 6000, out: music });
        if (sound.heat > 0.6) voice({ wave: 'square', from: hz(chord[0]), dur: BEAT * 0.4, gain: 0.03, delay: delay + BEAT * 0.5, filter: 'lowpass', cutoff: 700, out: music });
      }
      nextBeat += BEAT;
      beat++;
    }
  };

  // wake the audio on the first touch, and click for every button
  addEventListener('pointerdown', (e) => { sound.unlock(); if (e.target.closest?.('button')) sound.click(); }, true);
  addEventListener('keydown', sound.unlock, true);
  document.addEventListener('visibilitychange', () => { if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.ctx.resume(); });
  return sound;
}

const soundSliders = () => [['master', 'Volume'], ['effects', 'Effects'], ['music', 'Music']]
  .map(([k, l]) => `<label class="slider"><span>${l}</span><input type="range" data-volume="${k}" min="0" max="1" step="0.05" value="${SOUND.volumes[k]}"><output>${Math.round(SOUND.volumes[k] * 100)}%</output></label>`).join('');
function wireSliders(root) {
  root.querySelectorAll('[data-volume]').forEach((el) => {
    el.oninput = () => { SOUND.unlock(); SOUND.setVolume(el.dataset.volume, el.value); el.nextElementSibling.textContent = `${Math.round(el.value * 100)}%`; };
    el.onchange = () => SOUND.click();
  });
}
const SOUND = createSound();
