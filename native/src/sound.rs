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
const BEAT: f64 = 0.6;
/// D minor, low and wide: each chord lasts two bars
const CHORDS: [[i32; 4]; 8] = [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64], [50, 57, 62, 69], [43, 55, 58, 62], [46, 53, 58, 65], [45, 57, 61, 64]];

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
}

const VOICE: Voice = Voice { wave: Wave::Sine, from: 440.0, to: 440.0, dur: 0.1, gain: 0.1, delay: 0.0, attack: 0.004, filter: Filter::None, cutoff: 1000.0, cutoff_to: 1000.0, q: 1.0, pan: 0.0, music: false, send: false };

struct Playing {
    v: Voice,
    t: f32,
    phase: f32,
    // biquad state and coefficients
    z1: f32,
    z2: f32,
    c: [f32; 5],
    noise: u32,
}

struct Mixer {
    rate: f32,
    voices: Vec<Playing>,
    echo: Vec<f32>,
    echo_at: usize,
    damp: f32,
    volumes: Volumes,
    seed: u32,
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
    fn fill(&mut self, out: &mut [f32], channels: usize) {
        let dt = 1.0 / self.rate;
        let music_gain = self.volumes.music * 0.7 * self.volumes.master;
        let effects_gain = self.volumes.effects * self.volumes.master;
        for frame in out.chunks_mut(channels) {
            let (mut left, mut right, mut send) = (0.0f32, 0.0f32, 0.0f32);
            for p in &mut self.voices {
                if p.v.delay > 0.0 {
                    p.v.delay -= dt;
                    continue;
                }
                if p.t >= p.v.dur {
                    continue;
                }
                let k = p.t / p.v.dur;
                let mut x = if p.v.wave == Wave::Noise {
                    p.noise ^= p.noise << 13;
                    p.noise ^= p.noise >> 17;
                    p.noise ^= p.noise << 5;
                    (p.noise as f32 / u32::MAX as f32) * 2.0 - 1.0
                } else {
                    let f = if p.v.from == p.v.to { p.v.from } else { sweep(p.v.from, p.v.to.max(20.0), k) };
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
                let env = if p.t < p.v.attack { sweep(0.0001, p.v.gain.max(0.0002), p.t / p.v.attack) } else { sweep(p.v.gain.max(0.0002), 0.0001, (p.t - p.v.attack) / (p.v.dur - p.v.attack).max(0.001)) };
                p.t += dt;
                let y = x * env * if p.v.music { music_gain } else { effects_gain };
                let pan = p.v.pan.clamp(-0.8, 0.8);
                left += y * (1.0 - pan.max(0.0));
                right += y * (1.0 + pan.min(0.0));
                if p.v.send {
                    send += y;
                }
            }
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
    next_beat: f64,
    beat: usize,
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
        Sound { mixer, _stream: stream, volumes, heat: 0.0, last: HashMap::new(), now: 0.0, next_beat: 0.0, beat: 0, rand: Rng::new(7.0) }
    }

    fn open(volumes: Volumes) -> Option<(Arc<Mutex<Mixer>>, cpal::Stream)> {
        let device = cpal::default_host().default_output_device()?;
        let config = device.default_output_config().ok()?;
        if config.sample_format() != cpal::SampleFormat::F32 {
            return None;
        }
        let rate = config.sample_rate() as f32;
        let channels = config.channels() as usize;
        let mixer = Arc::new(Mutex::new(Mixer { rate, voices: Vec::new(), echo: vec![0.0; (rate as f64 * BEAT * 0.75) as usize], echo_at: 0, damp: 0.0, volumes, seed: 1 }));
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
        m.voices.push(Playing { v, t: 0.0, phase: 0.0, z1: 0.0, z2: 0.0, c: [1.0, 0.0, 0.0, 0.0, 0.0], noise });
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
            WeaponType::Pulse => self.voice(Voice { wave: Wave::Saw, from: 1500.0, to: 260.0, dur: 0.1, gain: 0.09 * g, filter: Filter::Low, cutoff: 4200.0, cutoff_to: 900.0, pan, ..VOICE }),
            WeaponType::Plasma => {
                self.voice(Voice { from: 520.0, to: 90.0, dur: 0.2, gain: 0.2 * g, pan, ..VOICE });
                self.voice(Voice { wave: Wave::Square, from: 260.0, to: 70.0, dur: 0.16, gain: 0.04 * g, pan, ..VOICE });
            }
            WeaponType::Bullet => {
                self.voice(Voice { wave: Wave::Noise, dur: 0.06, gain: 0.16 * g, filter: Filter::Band, cutoff: 2200.0, cutoff_to: 700.0, q: 0.9, pan, ..VOICE });
                self.voice(Voice { wave: Wave::Square, from: 150.0, to: 60.0, dur: 0.05, gain: 0.05 * g, pan, ..VOICE });
            }
            WeaponType::Missile => self.voice(Voice { wave: Wave::Noise, dur: 0.45, gain: 0.1 * g, attack: 0.08, filter: Filter::Band, cutoff: 500.0, cutoff_to: 2600.0, q: 1.4, pan, ..VOICE }),
            WeaponType::Bomb => self.voice(Voice { from: 170.0, to: 55.0, dur: 0.22, gain: 0.22 * g, pan, ..VOICE }),
            WeaponType::Beam => {
                let (from, to, gain) = if wide { (90.0, 70.0, 0.14) } else { (190.0, 170.0, 0.07) };
                self.voice(Voice { wave: Wave::Saw, from, to, dur: duration, gain: gain * g, attack: 0.08, filter: Filter::Low, cutoff: 1400.0, cutoff_to: 500.0, pan, ..VOICE });
                let (from, to) = if wide { (420.0, 300.0) } else { (880.0, 760.0) };
                self.voice(Voice { from, to, dur: duration, gain: 0.035 * g, attack: 0.1, pan, ..VOICE });
            }
        }
    }
    fn explosion(&mut self, size: f32, g: f32, pan: f32) {
        let dur = (0.25 + size * 0.055).clamp(0.25, 2.2);
        self.voice(Voice { wave: Wave::Noise, dur, gain: (0.18 + (size * 0.012).min(0.3)) * g, filter: Filter::Low, cutoff: 2400.0 - (size * 70.0).min(1600.0), cutoff_to: 60.0, pan, ..VOICE });
        self.voice(Voice { from: 110.0 - (size * 2.5).min(60.0), to: 26.0, dur: dur * 0.8, gain: 0.25 * g, pan, ..VOICE });
        if size > 9.0 {
            for i in 1..4 {
                let jitter = (self.rand.next() as f32 - 0.5) * 0.4;
                self.voice(Voice { wave: Wave::Noise, dur: 0.5, gain: 0.16 * g, delay: i as f32 * 0.22, filter: Filter::Low, cutoff: 900.0, cutoff_to: 80.0, pan: pan + jitter, ..VOICE });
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
                        self.voice(Voice { wave: Wave::Noise, dur: 0.05, gain: 0.08 * g, filter: Filter::High, cutoff: 1500.0, cutoff_to: 1500.0, pan, ..VOICE });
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
                        self.voice(Voice { from: 78.0, to: 22.0, dur: 1.6, gain: 0.34 * loud, delay, pan, ..VOICE });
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
        if self.next_beat < now {
            self.next_beat = now + 0.05;
        }
        while self.next_beat < now + 0.25 {
            let delay = (self.next_beat - now) as f32;
            let step = self.beat % 8;
            let chord = CHORDS[(self.beat / 8) % CHORDS.len()];
            let hot = started && self.heat > 0.25;
            let beat = BEAT as f32;
            if step == 0 {
                for n in chord {
                    for detune in [-0.07, 0.07] {
                        let f = hz(n as f64 + detune);
                        self.voice(Voice { wave: Wave::Saw, from: f, to: f, dur: beat * 9.0, gain: 0.02, delay, attack: 1.6, filter: Filter::Low, cutoff: 420.0, cutoff_to: if hot { 1100.0 } else { 640.0 }, music: true, ..VOICE });
                    }
                }
                let f = hz(chord[0] as f64 - 12.0);
                self.voice(Voice { from: f, to: f, dur: beat * 8.0, gain: 0.14, delay, attack: 0.4, music: true, ..VOICE });
            }
            // a sparse bell line over the pad
            if step % 2 == 1 && self.rand.next() < if hot { 0.75 } else { 0.4 } {
                let f = hz(chord[1 + (self.rand.next() * 3.0) as usize] as f64 + 12.0);
                self.voice(Voice { wave: Wave::Triangle, from: f, to: f, dur: 1.1, gain: 0.04, delay, music: true, send: true, ..VOICE });
            }
            if hot {
                if step % 2 == 0 {
                    self.voice(Voice { from: 120.0, to: 40.0, dur: 0.22, gain: 0.22, delay, music: true, ..VOICE });
                }
                for half in [0.0, 0.5] {
                    self.voice(Voice { wave: Wave::Noise, dur: 0.04, gain: if half > 0.0 { 0.02 } else { 0.035 }, delay: delay + beat * half, filter: Filter::High, cutoff: 6000.0, cutoff_to: 6000.0, music: true, ..VOICE });
                }
                if self.heat > 0.6 {
                    let f = hz(chord[0] as f64);
                    self.voice(Voice { wave: Wave::Square, from: f, to: f, dur: beat * 0.4, gain: 0.03, delay: delay + beat * 0.5, filter: Filter::Low, cutoff: 700.0, cutoff_to: 700.0, music: true, ..VOICE });
                }
            }
            self.next_beat += BEAT;
            self.beat += 1;
        }
    }
}
