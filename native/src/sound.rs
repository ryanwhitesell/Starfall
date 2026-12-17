//! Sound: every effect and the music are synthesised here, so there are no files to load
//! (port of sound.js). A small mixer runs on the audio thread.
use crate::data::WeaponType;
use crate::dmath::Rng;
use crate::sim::{Event, Layer};
use crate::store::Store;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(default)]
pub struct Volumes {
    pub master: f32,
    pub effects: f32,
    pub music: f32,
}
impl Default for Volumes {
    fn default() -> Volumes {
        Volumes { master: 0.8, effects: 0.8, music: 0.5 }
    }
}

pub fn sliders(ui: &mut egui::Ui, v: &mut Volumes, store: &Store) {
    let mut changed = false;
    for (label, value) in [("Volume", &mut v.master), ("Effects", &mut v.effects), ("Music", &mut v.music)] {
        ui.horizontal(|ui| {
            ui.add_sized([60.0, 18.0], egui::Label::new(label));
            changed |= ui.add(egui::Slider::new(value, 0.0..=1.0).show_value(false)).changed();
            ui.label(format!("{:.0}%", *value * 100.0));
        });
    }
    if changed {
        store.set("volume", v);
    }
}

const MAX_VOICES: usize = 28;
/// The music: five short pieces, each a loop of eight chords of eight beats, played twice (see sound.js).
struct Track {
    name: &'static str,
    beat: f64,
    /// 0 none, 1 sparse, 2 arpeggio, 3 chords, 4 low octaves
    piano: u8,
    /// 0 none, 1 long notes, 2 melody, 3 fast ostinato
    violin: u8,
    bells: bool,
    drums: bool,
    /// the key's tonic (semitones above C); every piece is minor
    root: i32,
    chords: [[i32; 4]; 8],
}
const TRACKS: [Track; 5] = [
    Track { name: "Drift", beat: 0.6, piano: 1, violin: 1, bells: true, drums: false, root: 2, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64], [50, 57, 62, 69], [43, 55, 58, 62], [46, 53, 58, 65], [45, 57, 61, 64]] },
    Track { name: "Vigil", beat: 0.72, piano: 2, violin: 2, bells: false, drums: false, root: 9, chords: [[45, 52, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62], [45, 52, 60, 64], [50, 53, 57, 62], [40, 52, 56, 59], [41, 53, 57, 60]] },
    Track { name: "Remnant", beat: 0.66, piano: 3, violin: 1, bells: false, drums: false, root: 4, chords: [[40, 47, 52, 55], [36, 48, 52, 55], [43, 50, 55, 59], [38, 50, 54, 57], [40, 47, 52, 59], [45, 52, 57, 60], [47, 50, 54, 59], [36, 48, 55, 60]] },
    Track { name: "Fracture", beat: 0.5, piano: 4, violin: 3, bells: false, drums: true, root: 0, chords: [[36, 48, 51, 55], [44, 48, 51, 56], [39, 51, 55, 58], [34, 46, 53, 58], [36, 48, 51, 55], [41, 48, 53, 56], [43, 50, 55, 59], [44, 48, 51, 56]] },
    Track { name: "Horizon", beat: 0.6, piano: 2, violin: 2, bells: false, drums: false, root: 11, chords: [[47, 50, 54, 59], [43, 50, 55, 59], [38, 50, 54, 57], [45, 52, 57, 61], [47, 50, 54, 59], [43, 50, 55, 59], [40, 47, 52, 55], [42, 49, 54, 58]] },
];
/// which pieces suit the moment: in the menus, a calm match, a battle
const POOL_MENU: [usize; 3] = [0, 2, 1];
const POOL_CALM: [usize; 4] = [1, 4, 0, 2];
const POOL_HOT: [usize; 2] = [3, 4];
const MINOR: [i32; 7] = [0, 2, 3, 5, 7, 8, 10];
/// phrases of a melody: (first beat, length in beats)
const PHRASES: [&[(f64, f64)]; 5] = [&[(0.0, 3.0), (3.0, 1.0), (4.0, 2.0), (6.0, 2.0)], &[(0.0, 2.0), (2.0, 2.0), (4.0, 4.0)], &[(0.0, 1.0), (1.0, 1.0), (2.0, 2.0), (4.0, 4.0)], &[(0.0, 4.0), (4.0, 2.0), (6.0, 2.0)], &[(1.0, 3.0), (4.0, 1.5), (5.5, 0.5), (6.0, 2.0)]];
/// seconds of the echo, and of silence between pieces (in beats of 0.6 s)
const ECHO: f64 = 0.45;
const REST_BEATS: usize = 8;

fn hz(note: f64) -> f32 {
    (440.0 * 2f64.powf((note - 69.0) / 12.0)) as f32
}

#[derive(Clone, Copy, PartialEq)]
pub enum Wave {
    Sine,
    Square,
    Saw,
    Triangle,
    Noise,
}

#[derive(Clone, Copy, PartialEq)]
enum Filter {
    None,
    Low,
    High,
    Band,
}

/// one enveloped source: an oscillator, or filtered noise
#[derive(Clone, Copy)]
struct Voice {
    wave: Wave,
    from: f32,
    to: f32,
    dur: f32,
    gain: f32,
    delay: f32,
    attack: f32,
    filter: Filter,
    cutoff: f32,
    cutoff_to: f32,
    q: f32,
    pan: f32,
    music: bool,
    send: bool,
    /// a held note (bowed): seconds it lets go over at the end; 0 means struck, dying away at once
    rel: f32,
    /// vibrato: rate in Hz, depth in cents, seconds before it starts
    vib_rate: f32,
    vib_cents: f32,
    vib_delay: f32,
    /// how much goes to the reverb
    wet: f32,
}

const VOICE: Voice = Voice { wave: Wave::Sine, from: 440.0, to: 440.0, dur: 0.1, gain: 0.1, delay: 0.0, attack: 0.004, filter: Filter::None, cutoff: 1000.0, cutoff_to: 1000.0, q: 1.0, pan: 0.0, music: false, send: false, rel: 0.0, vib_rate: 0.0, vib_cents: 0.0, vib_delay: 0.0, wet: 0.0 };

struct Playing {
    v: Voice,
    t: f32,
    phase: f32,
    // biquad state and coefficients
    z1: f32,
    z2: f32,
    c: [f32; 5],
    noise: u32,
    /// seconds left of a fade-out when the music is skipped; 0 when not fading
    fade: f32,
    env: f32,
    attack_ratio: f32,
    fall_ratio: f32,
    vib_phase: f32,
}

struct Mixer {
    rate: f32,
    voices: Vec<Playing>,
    echo: Vec<f32>,
    echo_at: usize,
    damp: f32,
    reverb: Reverb,
    volumes: Volumes,
    seed: u32,
}

/// a feedback comb filter with the highs taken out of what comes round again
struct Comb {
    buf: Vec<f32>,
    at: usize,
    keep: f32,
}
impl Comb {
    fn new(len: usize) -> Comb {
        Comb { buf: vec![0.0; len.max(8)], at: 0, keep: 0.0 }
    }
    fn run(&mut self, x: f32, feedback: f32, damp: f32) -> f32 {
        let y = self.buf[self.at];
        self.keep = y * (1.0 - damp) + self.keep * damp;
        self.buf[self.at] = x + self.keep * feedback;
        self.at = (self.at + 1) % self.buf.len();
        y
    }
}
struct AllPass {
    buf: Vec<f32>,
    at: usize,
}
impl AllPass {
    fn new(len: usize) -> AllPass {
        AllPass { buf: vec![0.0; len.max(8)], at: 0 }
    }
    fn run(&mut self, x: f32) -> f32 {
        let held = self.buf[self.at];
        self.buf[self.at] = x + held * 0.5;
        self.at = (self.at + 1) % self.buf.len();
        held - x
    }
}
/// a dark hall: parallel combs then two all-pass filters, with a slightly different set for each ear
struct Reverb {
    combs: [Vec<Comb>; 2],
    passes: [Vec<AllPass>; 2],
}
impl Reverb {
    fn new(rate: f32) -> Reverb {
        let k = rate / 44100.0;
        let side = |extra: f32| (
            [1116.0f32, 1188.0, 1277.0, 1356.0, 1422.0, 1491.0].iter().map(|l| Comb::new(((l + extra) * k) as usize)).collect::<Vec<_>>(),
            [556.0f32, 441.0].iter().map(|l| AllPass::new(((l + extra * 0.5) * k) as usize)).collect::<Vec<_>>(),
        );
        let (cl, pl) = side(0.0);
        let (cr, pr) = side(23.0);
        Reverb { combs: [cl, cr], passes: [pl, pr] }
    }
    fn run(&mut self, x: f32) -> [f32; 2] {
        let mut out = [0.0f32; 2];
        for ear in 0..2 {
            let mut y: f32 = self.combs[ear].iter_mut().map(|c| c.run(x, 0.92, 0.35)).sum::<f32>() * 0.16;
            for p in &mut self.passes[ear] {
                y = p.run(y);
            }
            out[ear] = y;
        }
        out
    }
}

/// value that moves exponentially from `a` to `b` over 0..1
fn sweep(a: f32, b: f32, k: f32) -> f32 {
    a * (b / a).powf(k)
}

fn coefficients(filter: Filter, cutoff: f32, q: f32, rate: f32) -> [f32; 5] {
    let w = 2.0 * std::f32::consts::PI * cutoff.clamp(20.0, rate * 0.45) / rate;
    let (s, c) = w.sin_cos();
    let alpha = s / (2.0 * q.max(0.3));
    let (b0, b1, b2) = match filter {
        Filter::Low => ((1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0),
        Filter::High => ((1.0 + c) / 2.0, -(1.0 + c), (1.0 + c) / 2.0),
        Filter::Band => (alpha, 0.0, -alpha),
        Filter::None => (1.0, 0.0, 0.0),
    };
    let a0 = 1.0 + alpha;
    [b0 / a0, b1 / a0, b2 / a0, (-2.0 * c) / a0, (1.0 - alpha) / a0]
}

impl Mixer {
    fn new(rate: f32, volumes: Volumes) -> Mixer {
        Mixer { rate, voices: Vec::new(), echo: vec![0.0; (rate as f64 * ECHO) as usize], echo_at: 0, damp: 0.0, reverb: Reverb::new(rate), volumes, seed: 1 }
    }

    /// the music stops: what is sounding fades out, what was still to come is dropped
    fn skip(&mut self) {
        for p in &mut self.voices {
            if p.v.music {
                if p.v.delay > 0.0 {
                    p.t = p.v.dur;
                } else if p.fade <= 0.0 {
                    p.fade = 0.4;
                }
            }
        }
    }

    fn fill(&mut self, out: &mut [f32], channels: usize) {
        let dt = 1.0 / self.rate;
        let music_gain = self.volumes.music * 0.7 * self.volumes.master;
        let effects_gain = self.volumes.effects * self.volumes.master;
        for frame in out.chunks_mut(channels) {
            let (mut left, mut right, mut send, mut wet) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
            for p in &mut self.voices {
                if p.v.delay > 0.0 {
                    p.v.delay -= dt;
                    continue;
                }
                if p.t >= p.v.dur {
                    continue;
                }
                // skipped music fades out over a moment
                let mut fade_gain = 1.0;
                if p.fade > 0.0 {
                    p.fade -= dt;
                    if p.fade <= 0.0 {
                        p.t = p.v.dur;
                        continue;
                    }
                    fade_gain = p.fade / 0.4;
                }
                let k = p.t / p.v.dur;
                let mut x = if p.v.wave == Wave::Noise {
                    p.noise ^= p.noise << 13;
                    p.noise ^= p.noise >> 17;
                    p.noise ^= p.noise << 5;
                    (p.noise as f32 / u32::MAX as f32) * 2.0 - 1.0
                } else {
                    let mut f = if p.v.from == p.v.to { p.v.from } else { sweep(p.v.from, p.v.to.max(20.0), k) };
                    if p.v.vib_cents > 0.0 {
                        // a slow wobble in pitch that fades in after a moment
                        p.vib_phase = (p.vib_phase + p.v.vib_rate * dt).fract();
                        let depth = p.v.vib_cents * ((p.t - p.v.vib_delay) / 0.5).clamp(0.0, 1.0);
                        f *= (depth * (p.vib_phase * std::f32::consts::TAU).sin() / 1200.0).exp2();
                    }
                    p.phase = (p.phase + f * dt).fract();
                    match p.v.wave {
                        Wave::Sine => (p.phase * std::f32::consts::TAU).sin(),
                        Wave::Square => if p.phase < 0.5 { 1.0 } else { -1.0 },
                        Wave::Saw => p.phase * 2.0 - 1.0,
                        _ => 1.0 - 4.0 * (p.phase - 0.5).abs(),
                    }
                };
                if p.v.filter != Filter::None {
                    // refresh the sweep now and then rather than on every sample
                    if (p.t * self.rate) as u32 % 64 == 0 {
                        p.c = coefficients(p.v.filter, sweep(p.v.cutoff, p.v.cutoff_to.max(20.0), k), p.v.q, self.rate);
                    }
                    let y = p.c[0] * x + p.z1;
                    p.z1 = p.c[1] * x - p.c[3] * y + p.z2;
                    p.z2 = p.c[2] * x - p.c[4] * y;
                    x = y;
                }
                // rise, hold (a bowed note) or fall at once (a struck one), each step a fixed ratio
                let level = p.v.gain.max(0.0002);
                if p.t < p.v.attack {
                    p.env *= p.attack_ratio;
                } else if p.v.rel > 0.0 && p.t < p.v.dur - p.v.rel {
                    p.env = level;
                } else {
                    if p.env > level {
                        p.env = level;
                    }
                    p.env *= p.fall_ratio;
                }
                let env = p.env;
                p.t += dt;
                let y = x * env * fade_gain * if p.v.music { music_gain } else { effects_gain };
                let pan = p.v.pan.clamp(-0.8, 0.8);
                left += y * (1.0 - pan.max(0.0));
                right += y * (1.0 + pan.min(0.0));
                if p.v.send {
                    send += y;
                }
                wet += y * p.v.wet;
            }
            let hall = self.reverb.run(wet);
            left += hall[0];
            right += hall[1];
            // a soft echo gives the music its sense of space
            let echoed = self.echo[self.echo_at];
            self.damp += (echoed - self.damp) * 0.21;
            self.echo[self.echo_at] = send + self.damp * 0.36;
            self.echo_at = (self.echo_at + 1) % self.echo.len();
            left += self.damp;
            right += self.damp;
            // gentle limiter
            let squash = |x: f32| x / (1.0 + x.abs() * 0.35);
            for (i, s) in frame.iter_mut().enumerate() {
                *s = squash(if i == 0 { left } else if i == 1 { right } else { 0.0 });
            }
        }
        self.voices.retain(|p| p.t < p.v.dur);
    }
}

fn gap(kind: &str) -> f64 {
    match kind {
        "pulse" => 0.055,
        "plasma" | "shield" | "boom" => 0.07,
        "bullet" => 0.045,
        "beam" => 0.25,
        "missile" | "bomb" => 0.14,
        "hull" => 0.06,
        "big" => 0.2,
        "alert" => 7.0,
        "intercept" => 0.12,
        "final" => 0.4,
        "click" => 0.04,
        _ => 0.0,
    }
}

/// where the listener is
pub struct Listener<'a> {
    pub cam_x: f64,
    pub cam_z: f64,
    pub cam_dist: f64,
    pub started: bool,
    pub me: usize,
    pub view: &'a crate::scene::View,
}

pub struct Sound {
    mixer: Option<Arc<Mutex<Mixer>>>,
    _stream: Option<cpal::Stream>,
    pub volumes: Volumes,
    heat: f64,
    last: HashMap<&'static str, f64>,
    now: f64,
    composer: Composer,
    started: bool,
    rand: Rng,
}

impl Sound {
    /// silent if the machine has no sound output
    pub fn new(store: &Store) -> Sound {
        let volumes: Volumes = store.get_or("volume", Volumes::default());
        let (mixer, stream) = match Self::open(volumes) {
            Some((m, s)) => (Some(m), Some(s)),
            None => (None, None),
        };
        Sound { mixer, _stream: stream, volumes, heat: 0.0, last: HashMap::new(), now: 0.0, composer: Composer::default(), started: false, rand: Rng::new(7.0) }
    }

    fn open(volumes: Volumes) -> Option<(Arc<Mutex<Mixer>>, cpal::Stream)> {
        let device = cpal::default_host().default_output_device()?;
        let config = device.default_output_config().ok()?;
        if config.sample_format() != cpal::SampleFormat::F32 {
            return None;
        }
        let rate = config.sample_rate() as f32;
        let channels = config.channels() as usize;
        let mixer = Arc::new(Mutex::new(Mixer::new(rate, volumes)));
        let shared = mixer.clone();
        let stream = device
            .build_output_stream(
                &config.config(),
                move |out: &mut [f32], _: &cpal::OutputCallbackInfo| match shared.lock() {
                    Ok(mut m) => m.fill(out, channels),
                    Err(_) => out.fill(0.0),
                },
                |e| eprintln!("sound: {e}"),
                None,
            )
            .ok()?;
        stream.play().ok()?;
        Some((mixer, stream))
    }

    fn voice(&mut self, v: Voice) {
        let Some(mixer) = &self.mixer else { return };
        let Ok(mut m) = mixer.lock() else { return };
        if !v.music && m.voices.iter().filter(|p| !p.v.music).count() >= MAX_VOICES {
            return;
        }
        m.seed = m.seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let noise = m.seed | 1;
        let level = v.gain.max(0.0002);
        let fall = if v.rel > 0.0 { v.rel } else { v.dur - v.attack }.max(0.001);
        let attack_ratio = (level / 0.0001).powf(1.0 / (v.attack.max(0.001) * m.rate));
        let fall_ratio = (0.0001 / level).powf(1.0 / (fall * m.rate));
        m.voices.push(Playing { v, t: 0.0, phase: 0.0, z1: 0.0, z2: 0.0, c: [1.0, 0.0, 0.0, 0.0, 0.0], noise, fade: 0.0, env: 0.0001, attack_ratio, fall_ratio, vib_phase: 0.0 });
    }

    fn ready(&mut self, kind: &'static str) -> bool {
        if self.now - self.last.get(kind).copied().unwrap_or(-99.0) < gap(kind) {
            return false;
        }
        self.last.insert(kind, self.now);
        true
    }
    fn chime(&mut self, notes: &[i32], step: f32, gain: f32, wave: Wave) {
        for (i, &n) in notes.iter().enumerate() {
            let f = hz(n as f64);
            self.voice(Voice { wave, from: f, to: f, dur: 0.5, gain, delay: i as f32 * step, send: true, ..VOICE });
        }
    }
    pub fn available(&self) -> bool {
        self.mixer.is_some()
    }
    pub fn click(&mut self) {
        if self.ready("click") {
            self.voice(Voice { wave: Wave::Triangle, from: 900.0, to: 620.0, dur: 0.06, gain: 0.09, ..VOICE });
        }
    }
    pub fn result(&mut self, won: bool) {
        if won {
            self.chime(&[62, 66, 69, 74, 78], 0.14, 0.14, Wave::Triangle);
        } else {
            self.chime(&[62, 58, 55, 50], 0.3, 0.14, Wave::Triangle);
        }
    }

    fn shot(&mut self, kind: WeaponType, g: f32, pan: f32, wide: bool, duration: f32) {
        match kind {
            // every shot has a low thump under the crack, so it has weight
            WeaponType::Pulse => {
                self.voice(Voice { wave: Wave::Saw, from: 1500.0, to: 260.0, dur: 0.1, gain: 0.08 * g, filter: Filter::Low, cutoff: 3200.0, cutoff_to: 700.0, pan, ..VOICE });
                self.voice(Voice { from: 150.0, to: 52.0, dur: 0.2, gain: 0.2 * g, pan, ..VOICE });
            }
            WeaponType::Plasma => {
                self.voice(Voice { from: 380.0, to: 60.0, dur: 0.32, gain: 0.26 * g, pan, ..VOICE });
                self.voice(Voice { from: 90.0, to: 36.0, dur: 0.4, gain: 0.22 * g, pan, ..VOICE });
                self.voice(Voice { wave: Wave::Noise, dur: 0.14, gain: 0.07 * g, filter: Filter::Low, cutoff: 900.0, cutoff_to: 900.0, pan, ..VOICE });
            }
            WeaponType::Bullet => {
                self.voice(Voice { wave: Wave::Noise, dur: 0.07, gain: 0.14 * g, filter: Filter::Band, cutoff: 1800.0, cutoff_to: 600.0, q: 0.9, pan, ..VOICE });
                self.voice(Voice { from: 120.0, to: 42.0, dur: 0.18, gain: 0.26 * g, pan, ..VOICE });
                self.voice(Voice { wave: Wave::Noise, dur: 0.12, gain: 0.12 * g, filter: Filter::Low, cutoff: 520.0, cutoff_to: 520.0, pan, ..VOICE });
            }
            WeaponType::Missile => {
                self.voice(Voice { wave: Wave::Noise, dur: 0.5, gain: 0.1 * g, attack: 0.08, filter: Filter::Band, cutoff: 420.0, cutoff_to: 2200.0, q: 1.2, pan, ..VOICE });
                self.voice(Voice { from: 78.0, to: 38.0, dur: 0.55, gain: 0.2 * g, attack: 0.05, pan, ..VOICE });
            }
            WeaponType::Bomb => {
                self.voice(Voice { from: 130.0, to: 34.0, dur: 0.5, gain: 0.34 * g, pan, ..VOICE });
                self.voice(Voice { wave: Wave::Noise, dur: 0.3, gain: 0.14 * g, filter: Filter::Low, cutoff: 380.0, cutoff_to: 70.0, pan, ..VOICE });
            }
            WeaponType::Beam => {
                let (from, to, gain) = if wide { (90.0, 70.0, 0.14) } else { (190.0, 170.0, 0.07) };
                self.voice(Voice { wave: Wave::Saw, from, to, dur: duration, gain: gain * g, attack: 0.08, filter: Filter::Low, cutoff: 1400.0, cutoff_to: 500.0, pan, ..VOICE });
                let (from, to) = if wide { (420.0, 300.0) } else { (880.0, 760.0) };
                self.voice(Voice { from, to, dur: duration, gain: 0.035 * g, attack: 0.1, pan, ..VOICE });
                let (from, to, gain) = if wide { (58.0, 50.0, 0.2) } else { (76.0, 70.0, 0.1) };
                self.voice(Voice { from, to, dur: duration, gain: gain * g, attack: 0.1, pan, ..VOICE });
            }
        }
    }
    fn explosion(&mut self, size: f32, g: f32, pan: f32) {
        let dur = (0.25 + size * 0.055).clamp(0.25, 2.2);
        // a sharp crack, a roar that rolls off into the bass, and a deep body that lasts
        self.voice(Voice { wave: Wave::Noise, dur: 0.08, gain: 0.18 * g, filter: Filter::High, cutoff: 1200.0, cutoff_to: 1200.0, pan, ..VOICE });
        self.voice(Voice { wave: Wave::Noise, dur: dur * 1.15, gain: (0.24 + (size * 0.014).min(0.34)) * g, filter: Filter::Low, cutoff: 1900.0 - (size * 60.0).min(1300.0), cutoff_to: 45.0, pan, ..VOICE });
        self.voice(Voice { from: 95.0 - (size * 2.0).min(50.0), to: 22.0, dur: dur * 1.1, gain: 0.46 * g, pan, ..VOICE });
        self.voice(Voice { from: 52.0, to: 17.0, dur: dur * 1.4, gain: 0.34 * g, attack: 0.02, pan, ..VOICE });
        if size > 9.0 {
            for i in 1..4 {
                let jitter = (self.rand.next() as f32 - 0.5) * 0.4;
                self.voice(Voice { wave: Wave::Noise, dur: 0.6, gain: 0.2 * g, delay: i as f32 * 0.22, filter: Filter::Low, cutoff: 700.0, cutoff_to: 60.0, pan: pan + jitter, ..VOICE });
            }
        }
    }

    pub fn events(&mut self, events: &[Event], l: &Listener) {
        if self.mixer.is_none() {
            return;
        }
        let me = if l.started { l.me as i64 } else { -1 };
        // how loud and where, from the camera's point of view
        let place = |x: f64, z: f64| -> (f32, f32) {
            let d = (x - l.cam_x).hypot(z - l.cam_z);
            let near = (1.25 - d / (l.cam_dist * 1.3 + 110.0)).clamp(0.0, 1.0);
            let g = near * (230.0 / l.cam_dist).clamp(0.3, 1.0) * if l.started { 1.0 } else { 0.25 };
            let pan = l.view.project(x, 0.0, z).map_or(0.0, |p| (p.x / l.view.w) * 1.4 - 0.7);
            (g as f32, pan as f32)
        };
        for e in events {
            match e {
                Event::Fire { x, z, w, .. } | Event::Beam { x, z, w, .. } => {
                    let (g, pan) = place(*x, *z);
                    let kind = if matches!(e, Event::Beam { .. }) { WeaponType::Beam } else { w.kind };
                    let name = match kind {
                        WeaponType::Pulse => "pulse",
                        WeaponType::Plasma => "plasma",
                        WeaponType::Bullet => "bullet",
                        WeaponType::Beam => "beam",
                        WeaponType::Missile => "missile",
                        WeaponType::Bomb => "bomb",
                    };
                    if g >= 0.04 && self.ready(name) {
                        let duration = if w.duration > 0.0 { w.duration as f32 } else { 1.2 };
                        self.shot(kind, g, pan, w.visual.width > 1.5, duration);
                    }
                }
                Event::Hit { layer, x, z, big, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g < 0.1 {
                        continue;
                    }
                    if *layer == Layer::Shield {
                        if self.ready("shield") {
                            self.voice(Voice { from: 1250.0, to: 820.0, dur: 0.09, gain: 0.04 * g, pan, ..VOICE });
                        }
                    } else if self.ready("hull") {
                        self.voice(Voice { wave: Wave::Noise, dur: 0.05, gain: 0.07 * g, filter: Filter::High, cutoff: 1500.0, cutoff_to: 1500.0, pan, ..VOICE });
                        self.voice(Voice { from: 105.0, to: 48.0, dur: 0.1, gain: 0.12 * g, pan, ..VOICE });
                    }
                    self.heat = (self.heat + if *big { 0.004 } else { 0.002 }).min(1.0);
                }
                Event::Death { x, z, cls, radius, .. } => {
                    let (g, pan) = place(*x, *z);
                    let size = if *cls == 0 { 3.0 } else { *radius as f32 };
                    self.heat = (self.heat + 0.02 + *cls as f64 * 0.02).min(1.0);
                    if (g >= 0.05 || *cls >= 2) && self.ready(if size > 8.0 { "big" } else { "boom" }) {
                        self.explosion(size, g.max(if size > 8.0 { 0.2 } else { 0.0 }), pan);
                    }
                    // large ships take a while to come apart: the last blast is heard when it happens
                    if *cls >= 2 && self.ready("final") {
                        let (delay, loud) = (if *cls == 3 { 3.1 } else { 1.8 }, g.max(0.25));
                        self.voice(Voice { from: 78.0, to: 22.0, dur: 2.0, gain: 0.5 * loud, delay, pan, ..VOICE });
                        self.voice(Voice { from: 46.0, to: 16.0, dur: 2.4, gain: 0.34 * loud, delay, pan, ..VOICE });
                        self.voice(Voice { wave: Wave::Noise, dur: 1.9, gain: 0.3 * loud, delay, filter: Filter::Low, cutoff: 1500.0, cutoff_to: 50.0, pan, ..VOICE });
                    }
                }
                Event::Splash { x, z, w, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g >= 0.05 && self.ready("boom") {
                        self.explosion((w.splash as f32 * 0.4).min(5.0), g, pan);
                    }
                }
                Event::Burst { x, z, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g >= 0.05 && self.ready("boom") {
                        self.explosion(4.0, g, pan);
                    }
                }
                Event::Ram { x, z, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g > 0.1 && self.ready("boom") {
                        self.voice(Voice { wave: Wave::Square, from: 220.0, to: 70.0, dur: 0.18, gain: 0.12 * g, pan, ..VOICE });
                        self.voice(Voice { wave: Wave::Noise, dur: 0.2, gain: 0.2 * g, filter: Filter::Band, cutoff: 900.0, cutoff_to: 900.0, q: 2.0, pan, ..VOICE });
                    }
                }
                Event::Intercept { x, z, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g > 0.1 && self.ready("intercept") {
                        self.voice(Voice { wave: Wave::Square, from: 2400.0, to: 900.0, dur: 0.05, gain: 0.04 * g, pan, ..VOICE });
                    }
                }
                Event::Emp { x, z, .. } => {
                    let (g, pan) = place(*x, *z);
                    if g > 0.05 {
                        self.voice(Voice { wave: Wave::Saw, from: 70.0, to: 900.0, dur: 0.4, gain: 0.1 * g, filter: Filter::Band, cutoff: 1200.0, cutoff_to: 1200.0, q: 3.0, pan, ..VOICE });
                    }
                }
                Event::Ability { effect, x, z, p, .. } => {
                    let (g, pan) = place(*x, *z);
                    let loud = if *p as i64 == me { g.max(0.5) } else { g };
                    if loud < 0.05 {
                        continue;
                    }
                    self.voice(Voice { wave: Wave::Noise, dur: 0.9, gain: 0.12 * loud, attack: 0.3, filter: Filter::Band, cutoff: 300.0, cutoff_to: 3200.0, q: 2.0, pan, ..VOICE });
                    let notes: &[i32] = match effect.as_str() {
                        "dome" => &[62, 69, 74],
                        "bloom" => &[65, 69, 72, 77],
                        "mark" => &[74, 81],
                        "weaken" => &[50, 49],
                        "plague" => &[46, 47],
                        "silence" => &[57, 45],
                        "frenzy" => &[50, 56, 62],
                        "vanish" => &[86, 79, 74],
                        "juryrig" => &[45, 52, 57],
                        _ => &[60, 67],
                    };
                    for (i, &n) in notes.iter().enumerate() {
                        let f = hz(n as f64);
                        self.voice(Voice { wave: Wave::Triangle, from: f, to: f, dur: 0.8, gain: 0.09 * loud, delay: i as f32 * 0.09, pan, send: true, ..VOICE });
                    }
                }
                Event::StrikeWarn { .. } => {
                    for i in 0..3 {
                        self.voice(Voice { wave: Wave::Saw, from: 620.0, to: 930.0, dur: 0.35, gain: 0.08, delay: i as f32 * 0.45, filter: Filter::Low, cutoff: 2000.0, cutoff_to: 2000.0, ..VOICE });
                    }
                }
                Event::WarpWarn { x, z, p, .. } => {
                    let (g, pan) = place(*x, *z);
                    let loud = if *p as i64 == me { g.max(0.6) } else { g };
                    if loud > 0.05 {
                        self.voice(Voice { wave: Wave::Saw, from: 60.0, to: 720.0, dur: 2.5, gain: 0.07 * loud, attack: 1.8, filter: Filter::Low, cutoff: 2400.0, cutoff_to: 2400.0, pan, ..VOICE });
                    }
                }
                Event::WarpIn { x, z, p, .. } => {
                    let (g, pan) = place(*x, *z);
                    let loud = if *p as i64 == me { g.max(0.6) } else { g };
                    if loud > 0.05 {
                        self.voice(Voice { wave: Wave::Noise, dur: 0.7, gain: 0.22 * loud, filter: Filter::Band, cutoff: 3000.0, cutoff_to: 200.0, q: 2.0, pan, ..VOICE });
                        self.voice(Voice { wave: Wave::Sine, from: 130.0, to: 32.0, dur: 0.8, gain: 0.2 * loud, pan, ..VOICE });
                    }
                }
                Event::Reserve { p, .. } if *p as i64 == me => self.chime(&[64, 71, 76], 0.1, 0.09, Wave::Triangle),
                Event::Strike { .. } => self.explosion(30.0, 0.9, 0.0),
                Event::Placed { p, .. } if *p as i64 == me => {
                    self.voice(Voice { wave: Wave::Square, from: 180.0, to: 90.0, dur: 0.12, gain: 0.1, ..VOICE });
                    self.voice(Voice { wave: Wave::Noise, dur: 0.12, gain: 0.12, filter: Filter::Band, cutoff: 1600.0, cutoff_to: 1600.0, q: 4.0, delay: 0.06, ..VOICE });
                }
                Event::Ready { p, .. } if *p as i64 == me => self.chime(&[69, 76], 0.1, 0.09, Wave::Triangle),
                Event::Research { p, .. } if *p as i64 == me => self.chime(&[69, 73, 76, 81], 0.08, 0.08, Wave::Triangle),
                Event::CaptureSite { p, .. } => {
                    if *p as i64 == me {
                        self.chime(&[62, 69, 74], 0.12, 0.1, Wave::Triangle);
                    } else {
                        self.chime(&[62, 61], 0.12, 0.05, Wave::Triangle);
                    }
                }
                Event::Captured { p, .. } if *p as i64 == me => self.chime(&[57, 64], 0.09, 0.08, Wave::Square),
                Event::Eliminated { .. } if l.started => self.chime(&[45, 44, 38], 0.22, 0.14, Wave::Saw),
                Event::Alert { p, .. } if *p as i64 == me && self.ready("alert") => self.chime(&[81, 76, 81, 76], 0.13, 0.07, Wave::Square),
                _ => {}
            }
        }
    }

    /// the piece that is playing, or a note about the rest between pieces
    pub fn now_playing(&self) -> String {
        self.composer.track.map_or("a short rest".to_string(), |t| TRACKS[t].name.to_string())
    }

    /// move on to the next piece
    pub fn skip(&mut self) {
        let Some(mixer) = &self.mixer else { return };
        if let Ok(mut m) = mixer.lock() {
            m.skip();
        }
        self.composer.track = None;
        self.composer.gap = 0;
        self.composer.next_beat = self.now + 0.55;
        let (started, heat) = (self.started, self.heat);
        self.composer.choose(started, heat, &mut self.rand);
    }

    /// music schedules a little ahead of the clock; battles bring in percussion
    pub fn update(&mut self, now: f64, dt: f64, started: bool) {
        self.now = now;
        self.heat *= (-dt * 0.12).exp();
        let Some(mixer) = &self.mixer else { return };
        if let Ok(mut m) = mixer.lock() {
            m.volumes = self.volumes;
        }
        if self.volumes.music <= 0.0 || self.volumes.master <= 0.0 {
            return;
        }
        self.started = started;
        let mut notes = Vec::new();
        self.composer.update(now, started, self.heat, &mut self.rand, &mut notes);
        for v in notes {
            self.voice(v);
        }
    }
}

// ---------------------------------------------------------------- the music
/// where the music has got to
#[derive(Default)]
struct Composer {
    next_beat: f64,
    track: Option<usize>,
    last: Option<usize>,
    b: usize,
    gap: usize,
    pitch: i32,
}

fn music_voice(v: Voice) -> Voice {
    Voice { music: true, ..v }
}

/// a piano note: the first few overtones of a struck string, each dying at its own pace, with a soft knock
fn piano(out: &mut Vec<Voice>, dice: &mut Dice, n: i32, vel: f32, len: f32, delay: f32, pan: f32) {
    let f = hz(n as f64);
    let ring = ((1.1 + (84 - n) as f32 * 0.045).clamp(0.9, 4.2)) * len;
    // a touch of unevenness in how hard and how exactly it is played
    let vel = vel * (0.9 + dice.next() as f32 * 0.2);
    let delay = delay + dice.next() as f32 * 0.025;
    for (k, amp, life) in [(1.0f32, 1.0f32, 1.0f32), (2.0, 0.62, 0.85), (3.0, 0.28, 0.6), (4.0, 0.2, 0.5), (5.0, 0.09, 0.4), (6.0, 0.07, 0.3), (7.0, 0.035, 0.25), (8.0, 0.02, 0.2)] {
        let fk = f * k * (1.0 + 0.0003 * k * k).sqrt();
        if fk > 7500.0 {
            break;
        }
        out.push(music_voice(Voice { from: fk, to: fk, dur: (ring * life).max(0.5), gain: 0.105 * vel * amp, delay, attack: 0.004, pan, wet: 0.35, ..VOICE }));
    }
    // a second string, a hair out of tune, gives the note its shimmer
    let f2 = f * 1.0009;
    out.push(music_voice(Voice { from: f2, to: f2, dur: ring * 0.9, gain: 0.05 * vel, delay, attack: 0.004, pan, wet: 0.35, ..VOICE }));
    out.push(music_voice(Voice { wave: Wave::Noise, dur: 0.03, gain: 0.03 * vel, delay, filter: Filter::Low, cutoff: 2600.0, cutoff_to: 2600.0, pan, ..VOICE }));
    // the wooden body: a low, short bump
    let low = f * 0.5;
    out.push(music_voice(Voice { from: low, to: low, dur: 0.18, gain: 0.03 * vel, delay, attack: 0.005, pan, ..VOICE }));
}

/// a bowed string: two slightly detuned saws through a filter, a slow swell and vibrato
fn violin(out: &mut Vec<Voice>, dice: &mut Dice, n: i32, dur: f32, delay: f32, gain: f32, vibrato: bool, attack: f32, pan: f32) {
    // each note is a little different: a little early or late, a little flat or sharp, its own vibrato
    let delay = delay + (dice.next() as f32 - 0.5) * 0.04;
    let f = hz(n as f64) * ((dice.next() as f32 - 0.5) * 8.0 / 1200.0).exp2();
    let cut = (f * 3.3).min(6500.0);
    let (rate, depth, onset) = (4.9 + dice.next() as f32, 14.0 + dice.next() as f32 * 10.0, 0.3 + dice.next() as f32 * 0.2);
    let depth = if vibrato { depth } else { 0.0 };
    let rel = (dur * 0.4).min(0.5);
    for cents in [-5.0f32, 5.0] {
        let fc = f * (cents / 1200.0).exp2();
        out.push(music_voice(Voice { wave: Wave::Saw, from: fc, to: fc, dur, gain, delay, attack, rel, filter: Filter::Low, cutoff: cut * 0.8, cutoff_to: cut, q: 0.7, vib_rate: rate, vib_cents: depth, vib_delay: onset, pan, wet: 0.5, ..VOICE }));
    }
    // the body of the instrument lifts one band of the sound
    out.push(music_voice(Voice { wave: Wave::Saw, from: f, to: f, dur, gain: gain * 0.55, delay, attack: attack * 1.1, rel, filter: Filter::Band, cutoff: 2300.0, cutoff_to: 2300.0, q: 1.1, vib_rate: rate, vib_cents: depth, vib_delay: onset, pan, wet: 0.5, ..VOICE }));
    out.push(music_voice(Voice { wave: Wave::Noise, dur: dur.min(0.12), gain: gain * 0.5, delay, attack: 0.03, filter: Filter::Band, cutoff: (f * 5.0).min(5000.0), cutoff_to: (f * 5.0).min(5000.0), q: 1.5, pan, wet: 0.2, ..VOICE }));
}

fn cello(out: &mut Vec<Voice>, n: i32, dur: f32, delay: f32) {
    let f = hz(n as f64);
    for cents in [-4.0f32, 4.0] {
        let fc = f * (cents / 1200.0).exp2();
        out.push(music_voice(Voice { wave: Wave::Saw, from: fc, to: fc, dur, gain: 0.05, delay, attack: 0.6, rel: 1.2, filter: Filter::Low, cutoff: 520.0, cutoff_to: 760.0, q: 0.7, vib_rate: 4.6, vib_cents: 12.0, vib_delay: 0.6, pan: -0.2, wet: 0.35, ..VOICE }));
    }
}

/// dice for the music; nothing here has to match between versions
struct Dice<'a>(&'a mut Rng);
impl Dice<'_> {
    fn next(&mut self) -> f64 {
        self.0.next()
    }
    fn pick(&mut self, n: usize) -> usize {
        ((self.0.next() * n as f64) as usize).min(n - 1)
    }
    fn chance(&mut self, p: f64) -> bool {
        self.0.next() < p
    }
}

fn in_range(mut n: i32, lo: i32, hi: i32) -> i32 {
    while n < lo {
        n += 12;
    }
    while n > hi {
        n -= 12;
    }
    n
}

impl Composer {
    /// schedules a little ahead of the clock
    fn update(&mut self, now: f64, started: bool, heat: f64, rand: &mut Rng, out: &mut Vec<Voice>) {
        if self.next_beat < now {
            self.next_beat = now + 0.05;
        }
        while self.next_beat < now + 0.25 {
            // a pause between pieces lets the last notes ring out
            if self.gap > 0 {
                self.gap -= 1;
                self.next_beat += 0.6;
                continue;
            }
            let t = match self.track {
                Some(t) => t,
                None => self.choose(started, heat, rand),
            };
            let delay = (self.next_beat - now) as f32;
            self.play_beat(&TRACKS[t], delay, started, heat, rand, out);
            self.next_beat += TRACKS[t].beat;
            self.b += 1;
            if self.b >= 128 {
                self.track = None;
                self.gap = REST_BEATS;
            }
        }
    }

    /// calm music in the menus, battle music when the fighting is hot
    fn choose(&mut self, started: bool, heat: f64, rand: &mut Rng) -> usize {
        let pool: &[usize] = if !started { &POOL_MENU } else if heat > 0.25 { &POOL_HOT } else { &POOL_CALM };
        let left: Vec<usize> = pool.iter().copied().filter(|&i| Some(i) != self.last).collect();
        let list = if left.is_empty() { &POOL_CALM[..] } else { &left[..] };
        let t = list[((rand.next() * list.len() as f64) as usize).min(list.len() - 1)];
        self.last = Some(t);
        self.track = Some(t);
        self.b = 0;
        self.pitch = 76;
        t
    }

    fn play_beat(&mut self, tr: &Track, delay: f32, started: bool, heat: f64, rand: &mut Rng, out: &mut Vec<Voice>) {
        let beat = tr.beat as f32;
        let b = self.b;
        let (step, lap) = (b % 8, b >> 6);
        let chord = tr.chords[(b >> 3) % 8];
        let hot = started && heat > 0.25;
        let fierce = started && heat > 0.6;
        // the first time round is quiet; the second, or a battle, brings in the whole band
        let full = lap >= 1 || hot;
        // the piano's lowest note: an octave down where that is still a note, not just a rumble
        let low = if chord[0] >= 46 { chord[0] - 12 } else { chord[0] };
        let mut dice = Dice(rand);
        let pan = |n: i32| ((n - 60) as f32 / 40.0).clamp(-0.5, 0.5);
        let plain = VOICE;
        if step == 0 {
            // a section of strings: several players to each note, slightly out of tune with one another, played softly
            for n in chord {
                for detune in [-0.1, 0.0, 0.1] {
                    let f = hz(n as f64 + detune);
                    let (late, side) = (dice.next() as f32 * 0.12, (dice.next() as f32 - 0.5) * 0.5);
                    out.push(music_voice(Voice { wave: Wave::Saw, from: f, to: f, dur: beat * 9.0, gain: 0.0095, delay: delay + late, attack: 2.2, rel: 3.4, filter: Filter::Low, cutoff: 330.0, cutoff_to: if hot { 900.0 } else { 560.0 }, q: 0.6, pan: side, wet: 0.35, ..plain }));
                }
            }
            out.push(music_voice(Voice { wave: Wave::Noise, dur: beat * 8.0, gain: 0.004, delay, attack: 2.0, filter: Filter::Band, cutoff: 1700.0, cutoff_to: 1700.0, q: 0.7, wet: 0.3, ..plain }));
            let f = hz(chord[0] as f64 - 12.0);
            out.push(music_voice(Voice { from: f, to: f, dur: beat * 8.0, gain: 0.07, delay, attack: 0.5, ..plain }));
            if full {
                cello(out, chord[0], beat * 8.0, delay);
            }
        }
        // piano
        match tr.piano {
            1 => {
                if step % 2 == 1 && dice.chance(if full { 0.55 } else { 0.3 }) {
                    let n = chord[1 + dice.pick(3)] + [12, 12, 24][dice.pick(3)];
                    let vel = 0.5 + dice.next() as f32 * 0.3;
                    piano(out, &mut dice, n, vel, 2.2, delay, pan(n));
                }
            }
            2 => {
                let order = [0usize, 1, 2, 3, 2, 3, 1, 2];
                for half in 0..2 {
                    let k = order[(b * 2 + half) % 8];
                    let n = chord[k] + if k > 1 { 12 } else { 0 };
                    let vel = if half == 0 && step % 4 == 0 { 0.8 } else { 0.5 } * if full { 1.0 } else { 0.75 };
                    piano(out, &mut dice, n, vel, 1.4, delay + beat * 0.5 * half as f32, pan(n));
                }
                if step == 0 {
                    piano(out, &mut dice, low, 0.8, 3.0, delay, -0.3);
                }
            }
            3 => {
                if step == 0 || step == 4 {
                    for (i, n) in [low, chord[1], chord[2], chord[3]].into_iter().enumerate() {
                        piano(out, &mut dice, n, 0.7 - i as f32 * 0.05, 4.5, delay + i as f32 * 0.045, pan(n));
                    }
                    if step == 4 && dice.chance(0.7) {
                        let n = chord[3] + 12;
                        piano(out, &mut dice, n, 0.5, 3.0, delay + beat * 1.5, pan(n));
                    }
                }
                if (step == 2 || step == 6) && dice.chance(if full { 0.6 } else { 0.35 }) {
                    let n = chord[1 + dice.pick(3)] + 12;
                    piano(out, &mut dice, n, 0.45, 2.5, delay, pan(n));
                }
            }
            4 => {
                if full || hot {
                    for n in [low, low + 12] {
                        piano(out, &mut dice, n, if step == 0 { 0.85 } else { 0.5 }, 0.9, delay, -0.2);
                    }
                }
            }
            _ => {}
        }
        // violin
        match tr.violin {
            1 => {
                if (step == 0 || step == 4) && dice.chance(if full { 0.8 } else { 0.4 }) {
                    let n = in_range(chord[1 + dice.pick(3)] + 24, 67, 86);
                    violin(out, &mut dice, n, beat * if step == 0 { 7.5 } else { 3.7 }, delay, 0.038, true, 0.2, 0.15);
                }
            }
            2 => {
                if step == 0 && (full || dice.chance(0.4)) {
                    // a phrase for this chord: land on a chord tone, then move by step through the key
                    let notes: Vec<i32> = (62..=88).filter(|n| MINOR.iter().any(|i| (tr.root + i) % 12 == n % 12)).collect();
                    let tones: Vec<i32> = (62..=88).filter(|n| chord.iter().any(|c| c % 12 == n % 12)).collect();
                    for (i, &(at, len)) in PHRASES[dice.pick(PHRASES.len())].iter().enumerate() {
                        if i > 0 && dice.chance(0.15) {
                            continue;
                        }
                        let n = if i == 0 {
                            *tones.iter().min_by_key(|&&t| ((t - self.pitch).abs(), t)).unwrap()
                        } else {
                            let here = notes.iter().position(|&x| x == self.pitch).unwrap_or(0) as i32;
                            let dir = if dice.chance(0.55) { 1 } else { -1 };
                            let mut n = notes[(here + dir * (1 + dice.pick(2) as i32)).clamp(0, notes.len() as i32 - 1) as usize];
                            if n < 66 {
                                n += 12;
                            } else if n > 86 {
                                n -= 12;
                            }
                            n
                        };
                        self.pitch = n;
                        violin(out, &mut dice, n, len as f32 * beat * 0.96, delay + at as f32 * beat, 0.04 + if full { 0.005 } else { 0.0 }, true, 0.2, 0.15);
                    }
                }
            }
            3 => {
                if full {
                    let seq = [0usize, 2, 1, 2];
                    for half in 0..2 {
                        let n = chord[seq[(b * 2 + half) % 4]] + 12 + if fierce && half == 1 { 12 } else { 0 };
                        violin(out, &mut dice, n, beat * 0.4, delay + beat * 0.5 * half as f32, 0.03, false, 0.02, -0.15);
                    }
                }
            }
            _ => {}
        }
        // the glassy bell line of the first piece
        if tr.bells && step % 2 == 1 && dice.chance(if hot { 0.75 } else { 0.35 }) {
            let n = chord[1 + dice.pick(3)] + 12;
            piano(out, &mut dice, n, 0.32, 0.9, delay, pan(n));
        }
        // percussion: a heartbeat in battle, and deep drums when it gets fierce
        if hot || tr.drums {
            let level = if hot { 1.0 } else { 0.5 };
            if step % 2 == 0 {
                out.push(music_voice(Voice { from: 120.0, to: 40.0, dur: 0.26, gain: 0.13 * level, delay, ..plain }));
                out.push(music_voice(Voice { wave: Wave::Noise, dur: 0.12, gain: 0.05 * level, delay, filter: Filter::Low, cutoff: 420.0, cutoff_to: 420.0, ..plain }));
            }
            // a shaker rather than a hi-hat
            for half in [0.0f32, 0.5] {
                out.push(music_voice(Voice { wave: Wave::Noise, dur: 0.07, gain: if half > 0.0 { 0.014 } else { 0.024 } * level, delay: delay + beat * half, attack: 0.012, filter: Filter::Band, cutoff: 4800.0, cutoff_to: 4800.0, q: 0.7, ..plain }));
            }
            if fierce {
                if step == 0 || step == 3 || step == 6 {
                    out.push(music_voice(Voice { from: 95.0, to: 42.0, dur: 0.6, gain: 0.17, delay, wet: 0.4, ..plain }));
                    out.push(music_voice(Voice { wave: Wave::Noise, dur: 0.25, gain: 0.07, delay, filter: Filter::Low, cutoff: 380.0, cutoff_to: 380.0, wet: 0.3, ..plain }));
                }
                if step == 2 || step == 6 {
                    out.push(music_voice(Voice { wave: Wave::Noise, dur: 0.18, gain: 0.05, delay, filter: Filter::Band, cutoff: 1700.0, cutoff_to: 1700.0, q: 0.9, wet: 0.35, ..plain }));
                }
                let f = hz(chord[0] as f64);
                // a plucked low string, not a synth bass
                out.push(music_voice(Voice { wave: Wave::Saw, from: f, to: f, dur: beat * 0.55, gain: 0.05, delay: delay + beat * 0.5, attack: 0.008, filter: Filter::Low, cutoff: 520.0, cutoff_to: 160.0, wet: 0.2, ..plain }));
            }
        }
    }
}


/// `starfall --music out.wav [seconds] [heat]`: renders the music, to listen to it or check it
pub fn render_music(path: &str, seconds: f64, heat: f64, started: bool) -> Result<(), String> {
    let rate = 44100.0f32;
    let mut mixer = Mixer::new(rate, Volumes { master: 1.0, effects: 1.0, music: 1.0 });
    let mut composer = Composer::default();
    let mut rand = Rng::new(7.0);
    let mut pcm: Vec<i16> = Vec::new();
    let (mut peak, mut sum, mut count) = (0.0f32, 0.0f64, 0usize);
    let mut block = vec![0.0f32; 1024 * 2];
    let mut now = 0.0f64;
    let mut seed = 1u32;
    while now < seconds {
        let mut notes = Vec::new();
        composer.update(now, started, heat, &mut rand, &mut notes);
        for v in notes {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let level = v.gain.max(0.0002);
            let fall = if v.rel > 0.0 { v.rel } else { v.dur - v.attack }.max(0.001);
            mixer.voices.push(Playing { v, t: 0.0, phase: 0.0, z1: 0.0, z2: 0.0, c: [1.0, 0.0, 0.0, 0.0, 0.0], noise: seed | 1, fade: 0.0, env: 0.0001, attack_ratio: (level / 0.0001).powf(1.0 / (v.attack.max(0.001) * rate)), fall_ratio: (0.0001 / level).powf(1.0 / (fall * rate)), vib_phase: 0.0 });
        }
        mixer.fill(&mut block, 2);
        for s in &block {
            peak = peak.max(s.abs());
            sum += f64::from(*s) * f64::from(*s);
            count += 1;
            pcm.push((s.clamp(-1.0, 1.0) * 32767.0) as i16);
        }
        now += 1024.0 / f64::from(rate);
    }
    let mut wav = Vec::new();
    let data = (pcm.len() * 2) as u32;
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    for v in [16u32, 0x0002_0001, 44100, 44100 * 4, 0x0010_0004] {
        wav.extend_from_slice(&v.to_le_bytes());
    }
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data.to_le_bytes());
    for s in &pcm {
        wav.extend_from_slice(&s.to_le_bytes());
    }
    std::fs::write(path, wav).map_err(|e| e.to_string())?;
    println!("{path}: {seconds:.0} s, peak {peak:.3}, rms {:.4}", (sum / count.max(1) as f64).sqrt());
    Ok(())
}
