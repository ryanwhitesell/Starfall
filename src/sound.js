// ============================================================================
// Sound: every effect and the music are synthesised here, so there are no files
// to load. Cosmetic only; driven by simulation events.
// ============================================================================
const VOLUME_DEFAULTS = { master: 0.8, effects: 0.8, music: 0.5 };
const MAX_VOICES = 28;
// shortest time between two sounds of one kind, in seconds
const GAPS = { cannon: 0.12, pulse: 0.055, plasma: 0.07, bullet: 0.045, minigun: 0.05, beam: 0.25, missile: 0.14, bomb: 0.14, shield: 0.07, hull: 0.06, boom: 0.07, big: 0.2, alert: 7, intercept: 0.12, click: 0.04, final: 0.4 };
// Piano and solo violin. Each bar has four piano pitches followed by a
// violin phrase in MIDI notes and beat lengths. Zero is a written rest.
const TRACKS = [
  { name: 'After the Transit', beat: 0.82, pattern: [0,2,3,1], bars: [
    [38,50,57,65, 0,2,69,1,72,1], [34,53,58,62, 74,3,72,1],
    [41,53,57,60, 69,2,65,1,67,1], [36,52,55,62, 64,3,0,1],
    [43,50,58,62, 67,1.5,69,0.5,70,2], [38,53,57,62, 69,2,65,2],
    [33,52,57,61, 64,1,67,1,65,1,64,1], [38,50,57,65, 62,3,0,1],
  ] },
  { name: 'Far Shore', beat: 0.71, pattern: [0,3,1,2], bars: [
    [36,48,55,64, 67,2,64,1,62,1], [43,50,59,62, 59,2,0,1,62,1],
    [45,52,60,64, 64,1,67,1,72,2], [41,48,57,64, 69,3,0,1],
    [38,53,57,62, 65,1,69,1,74,1.5,72,0.5], [40,52,55,64, 71,2,67,2],
    [43,50,59,65, 69,1.5,67,0.5,65,1,62,1], [36,52,55,60, 60,3,0,1],
  ] },
  { name: 'Orbital Pursuit', beat: 0.49, pattern: [0,1,3,2,1,2,3,1], bars: [
    [40,47,55,59, 64,1,67,0.5,69,0.5,71,2], [36,48,55,64, 72,1,71,1,67,2],
    [33,45,52,60, 69,1,72,1,76,1,74,1], [35,47,54,63, 71,2,66,1,63,1],
    [40,47,55,59, 64,1,71,1,76,2], [38,50,57,62, 78,1,76,1,74,1,69,1],
    [36,48,55,64, 72,1.5,71,0.5,67,1,64,1], [35,47,54,63, 66,1,63,1,71,1,0,1],
  ] },
  { name: 'Against the Tide', beat: 0.56, pattern: [0,2,1,2,3,1,2,1], bars: [
    [45,52,57,60, 69,2,72,1,76,1], [41,48,57,60, 77,1,76,1,72,1,69,1],
    [38,50,53,57, 74,2,69,1,65,1], [40,47,56,59, 64,2,68,1,71,1],
    [41,48,53,57, 72,1,69,1,65,2], [43,50,55,59, 67,1,71,1,74,2],
    [40,52,56,62, 76,1,74,1,71,1,68,1], [45,52,57,60, 69,3,0,1],
  ] },
];
const POOLS = { menu: [0,1], calm: [1,0], hot: [2,3] };
const BEAT = 0.6;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

function createSound() {
  const sound = { ctx: null, heat: 0, played: 0 };
  let meter, master, effects, music, noiseBuffer, echo, reverb, voices = 0, nextBeat = 0;
  // what is playing: the piece, how many beats in, rests between pieces, and active notes
  const comp = { track: null, last: -1, b: 0, gap: 0, live: new Set() };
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
    echo.delayTime.value = 0.45;
    const feedback = gainNode(0.36, echo), damp = ctx.createBiquadFilter();
    damp.frequency.value = 1800;
    echo.connect(damp);
    damp.connect(feedback);
    damp.connect(music);
    // a dark hall: noise that fades and loses its highs as it dies away
    reverb = ctx.createConvolver();
    const hall = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.6), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = hall.getChannelData(c);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate;
        low += (Math.random() * 2 - 1 - low) * clamp(0.55 - t * 0.14, 0.07, 0.55);
        d[i] = t < 0.02 ? 0 : low * Math.exp(-t * 2.1) * Math.min(1, (t - 0.02) * 40);
      }
    }
    reverb.buffer = hall;
    reverb.connect(gainNode(0.9, music));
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
  function voice({ wave, from, to = from, dur, gain, delay = 0, attack = 0.004, filter, cutoff, cutoffTo = cutoff, q = 1, pan = 0, out = effects, send = false, rel = 0, vib = null, wet = 0 }) {
    if (voices >= MAX_VOICES && out === effects) return;
    const ctx = sound.ctx, t = Math.max(0,ctx.currentTime + delay);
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
    // vibrato: a slow wobble in pitch that fades in after a moment, like a player's hand
    if (vib && wave !== 'noise') {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = vib[0];
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + vib[2]);
      depth.gain.linearRampToValueAtTime(vib[1], t + vib[2] + 0.5);
      lfo.connect(depth);
      depth.connect(source.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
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
    // a bowed or held note keeps its level, then lets go; a struck one dies away at once
    if (rel > 0) env.gain.setValueAtTime(Math.max(0.0002, gain), t + Math.max(attack, dur - rel));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(env);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -0.8, 0.8);
      env.connect(p);
      p.connect(out);
    } else env.connect(out);
    if (send) env.connect(echo);
    if (wet && reverb) { const w = ctx.createGain(); w.gain.value = wet; env.connect(w); w.connect(reverb); }
    if (out === effects) { voices++; source.onended = () => voices--; }
    else if (out === music) { const live = { env, source }; comp.live.add(live); source.onended = () => comp.live.delete(live); }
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
    // every shot has a low thump under the crack, so it has weight
    pulse: (g, pan) => { voice({ wave: 'sawtooth', from: 1500, to: 260, dur: 0.1, gain: 0.08 * g, filter: 'lowpass', cutoff: 3200, cutoffTo: 700, pan }); voice({ wave: 'sine', from: 150, to: 52, dur: 0.2, gain: 0.2 * g, pan }); },
    plasma: (g, pan) => { voice({ wave: 'sine', from: 380, to: 60, dur: 0.32, gain: 0.26 * g, pan }); voice({ wave: 'sine', from: 90, to: 36, dur: 0.4, gain: 0.22 * g, pan }); voice({ wave: 'noise', dur: 0.14, gain: 0.07 * g, filter: 'lowpass', cutoff: 900, pan }); },
    bullet: (g, pan) => { voice({ wave: 'noise', dur: 0.07, gain: 0.14 * g, filter: 'bandpass', cutoff: 1800, cutoffTo: 600, q: 0.9, pan }); voice({ wave: 'sine', from: 120, to: 42, dur: 0.18, gain: 0.26 * g, pan }); voice({ wave: 'noise', dur: 0.12, gain: 0.12 * g, filter: 'lowpass', cutoff: 520, pan }); },
    // one round of a long tearing burst: short, dry and slightly uneven
    minigun: (g, pan) => { voice({ wave: 'noise', dur: 0.045, gain: 0.15 * g, filter: 'bandpass', cutoff: 1500 + Math.random() * 500, cutoffTo: 700, q: 0.8, pan }); voice({ wave: 'sawtooth', from: 150 + Math.random() * 20, to: 70, dur: 0.055, gain: 0.09 * g, filter: 'lowpass', cutoff: 900, pan }); },
    missile: (g, pan) => { voice({ wave: 'noise', dur: 0.5, gain: 0.1 * g, attack: 0.08, filter: 'bandpass', cutoff: 420, cutoffTo: 2200, q: 1.2, pan }); voice({ wave: 'sine', from: 78, to: 38, dur: 0.55, gain: 0.2 * g, attack: 0.05, pan }); },
    bomb: (g, pan) => { voice({ wave: 'sine', from: 130, to: 34, dur: 0.5, gain: 0.34 * g, pan }); voice({ wave: 'noise', dur: 0.3, gain: 0.14 * g, filter: 'lowpass', cutoff: 380, cutoffTo: 70, pan }); },
  };
  function explosion(size, g, pan) {
    const dur = clamp(0.25 + size * 0.055, 0.25, 2.2);
    // a sharp crack, a roar that rolls off into the bass, and a deep body that lasts
    voice({ wave: 'noise', dur: 0.08, gain: 0.18 * g, filter: 'highpass', cutoff: 1200, pan });
    voice({ wave: 'noise', dur: dur * 1.15, gain: (0.24 + Math.min(0.34, size * 0.014)) * g, filter: 'lowpass', cutoff: 1900 - Math.min(1300, size * 60), cutoffTo: 45, pan });
    voice({ wave: 'sine', from: 95 - Math.min(50, size * 2), to: 22, dur: dur * 1.1, gain: 0.46 * g, pan });
    voice({ wave: 'sine', from: 52, to: 17, dur: dur * 1.4, gain: 0.34 * g, attack: 0.02, pan });
    if (size > 9) for (let i = 1; i < 4; i++) voice({ wave: 'noise', dur: 0.6, gain: 0.2 * g, delay: i * 0.22, filter: 'lowpass', cutoff: 700, cutoffTo: 60, pan: pan + (Math.random() - 0.5) * 0.4 });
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
    let booms = 0;
    for (const e of events) {
      if (e.t === 'fire' || e.t === 'beam') {
        const w = e.weapon, kind = e.t === 'beam' ? 'beam' : w.minigun ? 'minigun' : w.type;
        const { g, pan } = place(e);
        // spinal guns and siege barrels: a crack, then a slam you feel
        if (g >= 0.04 && e.caliber !== undefined && kind !== 'plasma' && (w.visual.width > 1 || e.caliber > 1) && ready('cannon')) {
          voice({ wave: 'noise', dur: 0.09, gain: 0.26 * g, filter: 'highpass', cutoff: 1100, pan });
          voice({ wave: 'sine', from: 170, to: 26, dur: 0.75, gain: 0.5 * g, pan });
          voice({ wave: 'noise', dur: 0.9, gain: 0.24 * g, filter: 'lowpass', cutoff: 900, cutoffTo: 60, pan });
          continue;
        }
        if (g < 0.04 || !ready(kind)) continue;
        if (kind === 'beam') {
          const big = w.visual.width > 1.5, dur = w.duration || 1.2;
          voice({ wave: 'sawtooth', from: big ? 90 : 190, to: big ? 70 : 170, dur, gain: (big ? 0.14 : 0.07) * g, attack: 0.08, filter: 'lowpass', cutoff: 1400, cutoffTo: 500, pan });
          voice({ wave: 'sine', from: big ? 58 : 76, to: big ? 50 : 70, dur, gain: (big ? 0.2 : 0.1) * g, attack: 0.1, pan });
          voice({ wave: 'sine', from: big ? 420 : 880, to: big ? 300 : 760, dur, gain: 0.035 * g, attack: 0.1, pan });
        } else SHOTS[kind]?.(g, pan);
      } else if (e.t === 'hit') {
        const { g, pan } = place(e);
        if (g < 0.1) continue;
        if (e.layer === 'shield') { if (ready('shield')) voice({ wave: 'sine', from: 1250, to: 820, dur: 0.09, gain: 0.04 * g, pan }); }
        else if (ready('hull')) { voice({ wave: 'noise', dur: 0.05, gain: 0.07 * g, filter: 'highpass', cutoff: 1500, pan }); voice({ wave: 'sine', from: 105, to: 48, dur: 0.1, gain: 0.12 * g, pan }); }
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
          voice({ wave: 'sine', from: 78, to: 22, dur: 2.0, gain: 0.5 * loud, delay, pan });
          voice({ wave: 'sine', from: 46, to: 16, dur: 2.4, gain: 0.34 * loud, delay, pan });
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
        if (booms >= 3) continue;
        const { g, pan } = place(e);
        const loud = e.p === me ? Math.max(0.6, g) : g;
        if (loud > 0.05) {
          booms++;
          voice({ wave:'sine', from:82, to:24, dur:1.1, gain:0.32*loud, pan, send:true });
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
      else if (e.t === 'captured' && e.p === me) chime([57, 64], 0.09, 0.08, 'square');
      else if (e.t === 'eliminated' && G.started) chime([45, 44, 38], 0.22, 0.14, 'sawtooth');
      else if (e.t === 'alert' && e.p === me && ready('alert')) chime([81, 76, 81, 76], 0.13, 0.07, 'square');
    }
  };

  sound.click = () => { if (sound.ctx && ready('click')) voice({ wave: 'triangle', from: 900, to: 620, dur: 0.06, gain: 0.09 }); };
  sound.result = (won) => { if (sound.ctx) chime(won ? [62, 66, 69, 74, 78] : [62, 58, 55, 50], won ? 0.14 : 0.3, 0.14); };

  // ------------------------------------------------ music
  const R = Math.random;
  const pick = (list) => list[(R() * list.length) | 0];
  const M = (o) => voice({ out: music, ...o });

  // a piano note: the first few overtones of a struck string, each dying at its own pace, with a soft knock
  function piano(n, vel, len, delay, pan = 0) {
    const f = hz(n), ring = clamp(1.1 + (84 - n) * 0.045, 0.9, 4.2) * len;
    // a touch of unevenness in how hard and how exactly it is played
    vel *= 0.9 + R() * 0.2; delay += R() * 0.025;
    const parts = [[1, 1, 1], [2, 0.62, 0.85], [3, 0.28, 0.6], [4, 0.2, 0.5], [5, 0.09, 0.4], [6, 0.07, 0.3], [7, 0.035, 0.25], [8, 0.02, 0.2]];
    for (const [k, amp, life] of parts) {
      const fk = f * k * Math.sqrt(1 + 0.0003 * k * k);
      if (fk > 7500) break;
      M({ wave: 'sine', from: fk, dur: Math.max(0.5, ring * life), gain: 0.105 * vel * amp, delay, attack: 0.004, pan, wet: 0.35 });
    }
    // a second string, a hair out of tune, gives the note its shimmer
    M({ wave: 'sine', from: f * 1.0009, dur: ring * 0.9, gain: 0.05 * vel, delay, attack: 0.004, pan, wet: 0.35 });
    M({ wave: 'noise', dur: 0.03, gain: 0.03 * vel, delay, filter: 'lowpass', cutoff: 2600, pan });
    // the wooden body: a low, short bump
    M({ wave: 'sine', from: f * 0.5, dur: 0.18, gain: 0.03 * vel, delay, attack: 0.005, pan });
  }
  // a bowed string: two slightly detuned saws through a filter, a slow swell and vibrato
  function violin(n, dur, delay, gain = 0.03, { vibrato = true, attack = 0.2, pan = 0.15 } = {}) {
    // each note is a little different: a little early or late, a little flat or sharp, its own vibrato
    delay += (R() - 0.5) * 0.04;
    const f = hz(n) * 2 ** ((R() - 0.5) * 8 / 1200), cut = Math.min(6500, f * 3.3);
    const vib = vibrato ? [4.9 + R() * 1.0, 14 + R() * 10, 0.3 + R() * 0.2] : null;
    for (const cents of [-5, 5]) M({ wave: 'sawtooth', from: f * 2 ** (cents / 1200), dur, gain, delay, attack, rel: Math.min(0.5, dur * 0.4), filter: 'lowpass', cutoff: cut * 0.8, cutoffTo: cut, q: 0.7, vib, pan, wet: 0.5 });
    // the body of the instrument lifts one band of the sound
    M({ wave: 'sawtooth', from: f, dur, gain: gain * 0.55, delay, attack: attack * 1.1, rel: Math.min(0.5, dur * 0.4), filter: 'bandpass', cutoff: 2300, q: 1.1, vib, pan, wet: 0.5 });
    M({ wave: 'noise', dur: Math.min(0.12, dur), gain: gain * 0.5, delay, attack: 0.03, filter: 'bandpass', cutoff: Math.min(5000, f * 5), q: 1.5, pan, wet: 0.2 });
  }
  function playBeat(delay) {
    const {bars,pattern,beat} = comp.track;
    const bar = bars[Math.floor(comp.b / 4) % bars.length];
    const step = comp.b % 4, reprise = comp.b >= bars.length * 4;
    const urgent = sound.heat > 0.25 && G.started;
    const divisions = pattern.length / 4;
    for (let i=0; i<divisions; i++) {
      const slot = pattern[step*divisions+i];
      const n = bar[slot];
      const accent = step === 0 && !i ? 0.75 : i ? 0.36 : 0.5;
      piano(n, accent * (urgent ? 1 : 0.82), slot === 0 ? 1.05 : 0.62,
        delay + i*beat/divisions, clamp((n-62)/52,-0.45,0.25));
    }
    // On the return the pianist answers the melody above the left hand.
    if (reprise && step === 2) piano(bar[3]+12,0.37,0.7,delay+beat*0.25,0.18);
    let at = 0;
    for (let i=4;i<bar.length;i+=2) {
      const note = bar[i], length = bar[i+1];
      if (note && Math.floor(at) === step) {
        const duration = beat * length;
        violin(note,duration*0.98,delay+(at-step)*beat,reprise ? 0.044 : 0.036,
          {attack:Math.min(0.16,duration*0.23),vibrato:duration>0.6,pan:0.2});
      }
      at += length;
    }
  }

  // choose what to play next: calm music in the menus, battle music when the fighting is hot
  function choose() {
    const hot = G.started && sound.heat > 0.25;
    const pool = POOLS[!G.started ? 'menu' : hot ? 'hot' : 'calm'].filter((i) => i !== comp.last);
    comp.last = pick(pool.length ? pool : POOLS.calm);
    comp.track = TRACKS[comp.last];
    comp.b = 0;
  }

  // schedule just ahead of the audio clock
  sound.update = (dt) => {
    sound.heat *= Math.exp(-dt * 0.12);
    const ctx = sound.ctx;
    if (!ctx || ctx.state !== 'running' || !sound.volumes.music || !sound.volumes.master) return;
    if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
    while (nextBeat < ctx.currentTime + 0.25) {
      // a pause between pieces lets the last notes ring out
      if (comp.gap > 0) { comp.gap--; nextBeat += BEAT; continue; }
      if (!comp.track) choose();
      playBeat(nextBeat - ctx.currentTime);
      nextBeat += comp.track.beat;
      if (++comp.b >= comp.track.bars.length * 8) { comp.track = null; comp.gap = 3; }
    }
  };
  // for testing and the menu: which piece is playing, and move on to the next one
  sound.playing = () => comp.track?.name || null;
  sound.skip = () => {
    const ctx = sound.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    // what is playing fades out over a moment; what was still to come is cancelled
    for (const { env, source } of comp.live) {
      try {
        const level = Math.max(0.0001, env.gain.value);
        env.gain.cancelScheduledValues(now);
        env.gain.setValueAtTime(level, now);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
        source.stop(now + 0.5);
      } catch { /* already finished */ }
    }
    comp.live.clear();
    comp.track = null; comp.gap = 0;
    nextBeat = now + 0.55;
    choose();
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
