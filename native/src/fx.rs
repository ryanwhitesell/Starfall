//! Visual effects, driven by simulation events (port of fx.js). Cosmetic only.
use crate::data::WeaponType;
use crate::dmath::Rng;
use crate::render::{Renderer, LIGHT_BASE, MAX_LIGHTS, SPRITE_FLOATS};
use crate::scene::{write_instance, Look};
use crate::sim::{Event, Layer};
use std::f32::consts::PI;

pub type Color = [f32; 3];

/// cheap randomness for things that only need to look random
pub struct Jitter(Rng);
impl Jitter {
    pub fn new(seed: f64) -> Jitter {
        Jitter(Rng::new(seed))
    }
    #[inline]
    pub fn next(&mut self) -> f32 {
        self.0.next() as f32
    }
    #[inline]
    pub fn range(&mut self, a: f32, b: f32) -> f32 {
        a + self.next() * (b - a)
    }
}

/// kind: 0 glow, 1 spark streak, 4 fireball
#[derive(Clone, Copy)]
pub struct Particle {
    pub pos: [f32; 3],
    pub vel: [f32; 3],
    pub size: f32,
    pub grow: f32,
    pub life: f32,
    pub color: Color,
    pub k: f32,
    pub kind: u8,
    pub drag: f32,
    pub age: f32,
}

pub const PARTICLE: Particle = Particle { pos: [0.0; 3], vel: [0.0; 3], size: 1.0, grow: 0.0, life: 0.5, color: [1.0; 3], k: 1.0, kind: 0, drag: 1.5, age: 0.0 };

struct Ring {
    pos: [f32; 3],
    from: f32,
    to: f32,
    life: f32,
    age: f32,
    color: Color,
    k: f32,
}
struct Debris {
    pos: [f32; 3],
    vel: [f32; 3],
    size: f32,
    rx: f32,
    ry: f32,
    sx: f32,
    sy: f32,
    life: f32,
    age: f32,
    hull: Color,
}
struct Flash {
    pos: [f32; 3],
    radius: f32,
    color: Color,
    power: f32,
    life: f32,
    age: f32,
}
/// a secondary explosion waiting its turn
struct Boom {
    delay: f32,
    pos: [f32; 3],
    r: f32,
    color: Color,
}

/// the sprite list the renderer draws
/// shape: 0 glow, 1 line, 2 ring, 3 shockwave, 4 fireball, 5 plasma orb
#[inline]
pub fn sprite(out: &mut Vec<f32>, max: usize, a: [f32; 3], width: f32, b: [f32; 3], shape: f32, color: [f32; 4]) {
    if out.len() < max * SPRITE_FLOATS {
        out.extend_from_slice(&[a[0], a[1], a[2], width, b[0], b[1], b[2], shape, color[0], color[1], color[2], color[3]]);
    }
}

pub struct Fx {
    particles: Vec<Particle>,
    rings: Vec<Ring>,
    debris: Vec<Debris>,
    flashes: Vec<Flash>,
    booms: Vec<Boom>,
    pub shake: f32,
    /// the area worth simulating: x, z, radius
    pub focus: (f32, f32, f32),
    amount: f32,
    max_particles: usize,
    max_debris: usize,
    pub max_sprites: usize,
    pub rand: Jitter,
}

fn scaled(c: Color, k: f32, a: f32) -> [f32; 4] {
    [c[0] * k, c[1] * k, c[2] * k, a]
}

impl Fx {
    pub fn new() -> Fx {
        Fx { particles: Vec::new(), rings: Vec::new(), debris: Vec::new(), flashes: Vec::new(), booms: Vec::new(), shake: 0.0, focus: (0.0, 0.0, 500.0), amount: 1.0, max_particles: 9000, max_debris: 500, max_sprites: 70000, rand: Jitter::new(12345.0) }
    }
    pub fn set_quality(&mut self, renderer: &Renderer) {
        self.amount = renderer.quality.particles;
        self.max_particles = (9000.0 * self.amount) as usize;
        self.max_debris = (500.0 * self.amount) as usize;
        self.max_sprites = renderer.quality.sprites;
    }
    pub fn clear(&mut self) {
        self.particles.clear();
        self.rings.clear();
        self.debris.clear();
        self.flashes.clear();
        self.booms.clear();
        self.shake = 0.0;
    }

    pub fn glow(&self, out: &mut Vec<f32>, p: [f32; 3], size: f32, c: Color, k: f32, a: f32) {
        sprite(out, self.max_sprites, p, size, [0.0; 3], 0.0, scaled(c, k, a));
    }
    pub fn line(&self, out: &mut Vec<f32>, a: [f32; 3], b: [f32; 3], width: f32, c: Color, k: f32, alpha: f32) {
        sprite(out, self.max_sprites, a, width, b, 1.0, scaled(c, k, alpha));
    }
    pub fn ring(&self, out: &mut Vec<f32>, p: [f32; 3], radius: f32, c: Color, k: f32, a: f32) {
        sprite(out, self.max_sprites, p, radius, [0.0; 3], 2.0, scaled(c, k, a));
    }
    pub fn orb(&self, out: &mut Vec<f32>, p: [f32; 3], size: f32, c: Color, k: f32, a: f32) {
        sprite(out, self.max_sprites, p, size, [0.0; 3], 5.0, scaled(c, k, a));
    }

    pub fn particle(&mut self, p: Particle) {
        if self.particles.len() < self.max_particles {
            self.particles.push(Particle { age: 0.0, ..p });
        }
    }
    fn flash(&mut self, pos: [f32; 3], radius: f32, color: Color, power: f32, life: f32) {
        if self.flashes.len() < 200 {
            self.flashes.push(Flash { pos, radius, color, power, life, age: 0.0 });
        }
    }
    fn shock(&mut self, pos: [f32; 3], from: f32, to: f32, life: f32, color: Color, k: f32) {
        if self.rings.len() < 160 {
            self.rings.push(Ring { pos, from, to, life, age: 0.0, color, k });
        }
    }
    fn seen(&self, x: f32, z: f32) -> bool {
        (x - self.focus.0).abs() < self.focus.2 && (z - self.focus.1).abs() < self.focus.2
    }

    fn sparks(&mut self, pos: [f32; 3], n: f32, color: Color, speed: f32, life: f32, size: f32, k: f32) {
        let mut i = n * self.amount + self.rand.next();
        while i >= 1.0 {
            i -= 1.0;
            let a = self.rand.range(0.0, PI * 2.0);
            let e = self.rand.range(-0.7, 0.9);
            let s = self.rand.range(0.3, 1.0) * speed;
            let life = life * self.rand.range(0.5, 1.3);
            self.particle(Particle { pos, vel: [a.cos() * e.cos() * s, e.sin() * s, a.sin() * e.cos() * s], life, size, color, k, kind: 1, drag: 2.2, ..PARTICLE });
        }
    }

    fn explode(&mut self, pos: [f32; 3], r: f32, color: Color, carry: (f32, f32)) {
        // a brief glow in the owner's colour, then fire
        self.particle(Particle { pos, size: r, life: 0.02, color, ..PARTICLE });
        if r > 1.5 {
            self.flash(pos, r * 9.0, [1.0, 0.55, 0.22], 12.0 + r, 0.55);
        }
        self.particle(Particle { pos, size: r * 3.2, life: 0.16, color: [1.0, 0.86, 0.66], k: 5.0, grow: 1.5, ..PARTICLE });
        let balls = ((5.0 + r * 1.3) * self.amount).round().max(2.0) as usize;
        for _ in 0..balls {
            let spread = r * 0.55;
            let p = [pos[0] + self.rand.range(-spread, spread), pos[1] + self.rand.range(-spread, spread) * 0.6, pos[2] + self.rand.range(-spread, spread)];
            let vx = self.rand.range(-3.0, 3.0) * (1.0 + r * 0.25) + carry.0;
            let vy = self.rand.range(-2.0, 3.0);
            let vz = self.rand.range(-3.0, 3.0) * (1.0 + r * 0.25) + carry.1;
            let size = r * self.rand.range(0.6, 1.3);
            let grow = r * self.rand.range(0.7, 1.4);
            let life = self.rand.range(0.45, 1.0) * (1.0 + r * 0.06);
            let color = if self.rand.next() < 0.5 { [1.0, 0.42, 0.08] } else { [1.0, 0.2, 0.04] };
            let k = self.rand.range(1.6, 3.0);
            self.particle(Particle { pos: p, vel: [vx, vy, vz], size, grow, life, color, k, kind: 4, ..PARTICLE });
        }
        self.sparks(pos, (14.0 + r * 4.0).round(), [1.0, 0.62, 0.25], 26.0 + r * 2.5, 0.8, 0.14 + r * 0.012, 4.0);
        if r > 1.5 {
            self.shock(pos, r * 0.8, r * 6.5, 0.45 + r * 0.02, [0.55, 0.65, 1.0], 0.7);
        }
    }

    pub fn handle(&mut self, events: &[Event], looks: &[Look]) {
        let at = |x: f64, y: f64, z: f64| [x as f32, y as f32, z as f32];
        for e in events {
            match e {
                Event::Fire { x, y, z, w, .. } => {
                    let p = at(*x, *y, *z);
                    if !self.seen(p[0], p[2]) {
                        continue;
                    }
                    let v = &w.visual;
                    let bullet = w.kind == WeaponType::Bullet;
                    self.particle(Particle { pos: p, size: v.width * if bullet { 8.0 } else { 4.5 }, life: 0.07, color: if bullet { [1.0, 0.8, 0.45] } else { v.color }, k: v.glow, ..PARTICLE });
                    if matches!(w.kind, WeaponType::Missile | WeaponType::Bomb) {
                        self.flash(p, v.light, v.color, 4.0, 0.25);
                    }
                }
                Event::Beam { x, y, z, w } => {
                    let p = at(*x, *y, *z);
                    if self.seen(p[0], p[2]) {
                        self.flash(p, w.visual.light, w.visual.color, 7.0, 0.6);
                    }
                }
                Event::Hit { layer, x, y, z, w, big } => {
                    let p = at(*x, *y, *z);
                    if !self.seen(p[0], p[2]) {
                        continue;
                    }
                    let v = w.visual.clone();
                    let plasma = w.kind == WeaponType::Plasma;
                    let shield = *layer == Layer::Shield;
                    self.particle(Particle { pos: p, size: v.impact * if plasma { 2.0 } else { 1.4 }, life: if plasma { 0.26 } else { 0.16 }, color: v.color, k: 2.6, ..PARTICLE });
                    if plasma {
                        self.sparks(p, 4.0, v.color, 9.0, 0.45, 0.22, 3.0);
                    } else {
                        self.sparks(p, if shield { 2.0 } else { 6.0 }, if shield { v.color } else { [1.0, 0.7, 0.3] }, if shield { 12.0 } else { 22.0 }, 0.3, 0.1, 3.5);
                    }
                    if !shield && *big && self.rand.next() < 0.35 {
                        self.flash(p, v.light * 0.7, [1.0, 0.6, 0.3], 4.0, 0.2);
                    }
                }
                Event::Splash { x, y, z, w } => {
                    let p = at(*x, *y, *z);
                    if !self.seen(p[0], p[2]) {
                        continue;
                    }
                    let v = w.visual.clone();
                    let splash = w.splash as f32;
                    if w.kind == WeaponType::Plasma {
                        self.particle(Particle { pos: p, size: splash * 0.7, grow: splash * 0.5, life: 0.35, color: v.color, k: 2.2, ..PARTICLE });
                        self.sparks(p, 7.0, v.color, 18.0, 0.5, 0.2, 3.0);
                        self.flash(p, v.light * 1.5, v.color, 6.0, 0.35);
                    } else {
                        self.explode(p, (v.impact * 0.55).min(4.0), v.color, (0.0, 0.0));
                        if splash > 6.0 {
                            self.shock(p, 1.0, splash * 1.3, 0.4, v.color, 0.6);
                        }
                    }
                }
                Event::Death { x, y, z, radius, p, cls, heading, speed } => {
                    let pos = at(*x, *y, *z);
                    let look = looks[*p];
                    if !self.seen(pos[0], pos[2]) {
                        continue;
                    }
                    let carry = ((heading.cos() * speed * 0.5) as f32, (heading.sin() * speed * 0.5) as f32);
                    let radius = *radius as f32;
                    let big = *cls >= 2;
                    if *cls == 0 {
                        self.explode(pos, 2.0, look.engine, carry);
                    } else {
                        let r = if *cls == 1 { 4.0 } else { radius * if *cls == 3 { 0.75 } else { 0.62 } };
                        self.explode([pos[0], pos[1] + if *cls == 3 { 3.0 } else { 0.0 }, pos[2]], r, look.engine, carry);
                        // secondary detonations along the hull
                        if big {
                            for _ in 0..(radius * 0.7).round() as usize {
                                let s = radius * 0.9;
                                let delay = self.rand.range(0.1, if radius > 16.0 { 2.6 } else { 1.3 });
                                let at = [pos[0] + self.rand.range(-s, s), pos[1] + self.rand.range(-3.0, 6.0), pos[2] + self.rand.range(-s, s)];
                                let r = self.rand.range(1.5, radius * 0.28);
                                self.booms.push(Boom { delay, pos: at, r, color: look.engine });
                            }
                            if radius > 12.0 {
                                self.shake = self.shake.max(1.1);
                            }
                        }
                    }
                    let pieces = if *cls == 0 { 3.0 } else { (radius * 1.6).round() };
                    let mut i = 0.0;
                    while i < pieces * self.amount && self.debris.len() < self.max_debris {
                        i += 1.0;
                        let a = self.rand.range(0.0, PI * 2.0);
                        let s = self.rand.range(3.0, if *cls == 0 { 18.0 } else { 14.0 });
                        let d = Debris {
                            pos,
                            vel: [a.cos() * s + carry.0, self.rand.range(-6.0, 6.0), a.sin() * s + carry.1],
                            size: if *cls == 0 { self.rand.range(0.15, 0.55) } else { self.rand.range(0.4, 1.7) },
                            rx: self.rand.range(0.0, 6.0),
                            ry: self.rand.range(0.0, 6.0),
                            sx: self.rand.range(-4.0, 4.0),
                            sy: self.rand.range(-4.0, 4.0),
                            life: self.rand.range(1.6, if *cls == 0 { 3.0 } else { 6.0 }),
                            age: 0.0,
                            hull: look.hull,
                        };
                        self.debris.push(d);
                    }
                }
                Event::Placed { x, z, .. } => self.shock(at(*x, -2.0, *z), 2.0, 24.0, 0.7, [0.3, 1.0, 0.6], 0.8),
                Event::Ready { x, z, radius, .. } => self.shock(at(*x, -2.0, *z), 2.0, *radius as f32 * 3.0, 0.7, [0.3, 1.0, 0.6], 0.8),
                Event::CaptureSite { x, z, p } => self.shock(at(*x, 0.0, *z), 4.0, 60.0, 1.0, looks[*p].mark, 1.4),
                Event::Captured { x, y, z, p } => {
                    let pos = at(*x, *y, *z);
                    self.shock(pos, 12.0, 1.0, 0.5, looks[*p].mark, 2.0);
                    self.sparks(pos, 14.0, looks[*p].mark, 16.0, 0.6, 0.18, 4.0);
                }
                Event::Intercept { x, y, z, tx, ty, tz, w } => {
                    let (from, to) = (at(*x, *y, *z), at(*tx, *ty, *tz));
                    if !self.seen(from[0], from[2]) {
                        continue;
                    }
                    let c = w.visual.color;
                    self.particle(Particle { pos: to, size: 2.0, grow: 3.0, life: 0.25, color: c, k: 3.0, ..PARTICLE });
                    for i in 1..6 {
                        let u = i as f32 / 6.0;
                        let pos = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, from[2] + (to[2] - from[2]) * u];
                        self.particle(Particle { pos, size: 0.35, life: 0.12, color: c, k: 3.0, ..PARTICLE });
                    }
                    self.sparks(to, 5.0, [1.0, 0.7, 0.3], 14.0, 0.3, 0.1, 3.0);
                }
                Event::Wall { x, y, z } => {
                    let pos = at(*x, *y, *z);
                    self.particle(Particle { pos, size: 2.5, life: 0.2, color: [0.3, 0.8, 1.0], k: 2.5, ..PARTICLE });
                    self.shock(pos, 0.5, 5.0, 0.25, [0.3, 0.8, 1.0], 0.8);
                }
                Event::Emp { x, z, radius } => {
                    self.shock(at(*x, 0.0, *z), 4.0, *radius as f32 * 1.1, 0.6, [0.8, 0.5, 1.0], 1.4);
                    self.flash(at(*x, 6.0, *z), 60.0, [0.6, 0.3, 1.0], 10.0, 0.5);
                }
                Event::Ram { x, y, z } => {
                    let pos = at(*x, *y, *z);
                    if self.seen(pos[0], pos[2]) {
                        self.sparks(pos, 16.0, [1.0, 0.7, 0.3], 30.0, 0.5, 0.18, 4.0);
                        self.flash(pos, 30.0, [1.0, 0.6, 0.3], 7.0, 0.25);
                    }
                }
                Event::Ability { effect, x, z, radius, p } => {
                    let col = looks[*p].mark;
                    let r = *radius as f32;
                    self.shock(at(*x, 0.0, *z), 3.0, r * 1.15, 0.8, col, 1.8);
                    self.shock(at(*x, 0.0, *z), r, 2.0, 0.5, col, 1.1);
                    self.flash(at(*x, 10.0, *z), r * 2.0, col, 9.0, 0.7);
                    let tint = match effect.as_str() {
                        "bloom" => [0.3, 1.0, 0.45],
                        "frenzy" => [1.0, 0.25, 0.1],
                        "silence" => [0.6, 0.35, 1.0],
                        "weaken" => [0.8, 0.2, 1.0],
                        "vanish" => [0.3, 0.8, 1.0],
                        _ => col,
                    };
                    for _ in 0..(60.0 * self.amount) as usize {
                        let a = self.rand.range(0.0, PI * 2.0);
                        let d = self.rand.next().sqrt() * r;
                        let pos = [*x as f32 + a.cos() * d, self.rand.range(-4.0, 8.0), *z as f32 + a.sin() * d];
                        let vy = self.rand.range(2.0, 9.0);
                        let size = self.rand.range(0.5, 1.4);
                        let life = self.rand.range(0.6, 1.6);
                        self.particle(Particle { pos, vel: [0.0, vy, 0.0], size, life, color: tint, k: 2.5, ..PARTICLE });
                    }
                }
                Event::Burst { x, y, z, radius } => {
                    let pos = at(*x, *y, *z);
                    if self.seen(pos[0], pos[2]) {
                        self.explode(pos, 2.6, [1.0, 0.2, 0.3], (0.0, 0.0));
                        self.shock(pos, 1.0, *radius as f32 * 1.4, 0.4, [1.0, 0.3, 0.4], 0.7);
                    }
                }
                Event::WarpIn { x, z, radius, heading, .. } => {
                    let (bx, bz) = (heading.cos() as f32, heading.sin() as f32);
                    let r = *radius as f32;
                    for _ in 0..(50.0 * self.amount) as usize {
                        let d = self.rand.range(0.0, 90.0);
                        let side = self.rand.range(-r * 0.5, r * 0.5);
                        let pos = [*x as f32 - bx * d - bz * side, self.rand.range(-3.0, 3.0), *z as f32 - bz * d + bx * side];
                        let speed = self.rand.range(20.0, 70.0);
                        let size = self.rand.range(0.5, 1.6);
                        let life = self.rand.range(0.25, 0.7);
                        self.particle(Particle { pos, vel: [bx * speed, 0.0, bz * speed], size, life, color: [0.6, 0.85, 1.0], k: 3.0, ..PARTICLE });
                    }
                    self.shock(at(*x, 0.0, *z), 2.0, r * 4.0, 0.6, [0.55, 0.8, 1.0], 0.8);
                    self.flash(at(*x, 6.0, *z), r * 9.0, [0.7, 0.85, 1.0], 12.0, 0.7);
                    self.shake = self.shake.max(0.5);
                }
                Event::Strike { x, z } => {
                    for _ in 0..16 {
                        let a = self.rand.range(0.0, PI * 2.0);
                        let d = self.rand.range(0.0, 30.0);
                        let delay = self.rand.range(0.0, 0.9);
                        let pos = [*x as f32 + a.cos() * d, self.rand.range(-3.0, 6.0), *z as f32 + a.sin() * d];
                        let r = self.rand.range(3.0, 7.0);
                        self.booms.push(Boom { delay, pos, r, color: [1.0, 0.8, 0.5] });
                    }
                    self.shock(at(*x, 0.0, *z), 5.0, 55.0, 0.8, [1.0, 0.8, 0.5], 0.6);
                    self.flash(at(*x, 20.0, *z), 170.0, [1.0, 0.85, 0.6], 18.0, 1.1);
                    self.shake = self.shake.max(1.6);
                }
                _ => {}
            }
        }
    }

    /// advance and emit everything that lives in the effects system
    pub fn update(&mut self, dt: f32, renderer: &mut Renderer) {
        self.shake = (self.shake - dt * 2.2).max(0.0);
        let mut particles = std::mem::take(&mut self.particles);
        let out = &mut renderer.sprites;
        particles.retain_mut(|p| {
            p.age += dt;
            if p.age >= p.life {
                return false;
            }
            let damp = (-p.drag * dt).exp();
            for i in 0..3 {
                p.vel[i] *= damp;
                p.pos[i] += p.vel[i] * dt;
            }
            let t = p.age / p.life;
            let fade = 1.0 - t;
            let size = p.size + p.grow * (1.0 - fade * fade);
            match p.kind {
                1 => {
                    let tail = 0.05;
                    let back = [p.pos[0] - p.vel[0] * tail, p.pos[1] - p.vel[1] * tail, p.pos[2] - p.vel[2] * tail];
                    self.line(out, p.pos, back, p.size, p.color, p.k, fade);
                }
                4 => {
                    // cools from bright orange to a dull red as it spreads
                    let cool = fade * fade;
                    sprite(out, self.max_sprites, p.pos, size, [0.0; 3], 4.0, [p.color[0] * p.k * (0.25 + cool), p.color[1] * p.k * cool, p.color[2] * p.k * cool, fade]);
                }
                _ => self.glow(out, p.pos, size, p.color, p.k, fade),
            }
            true
        });
        self.particles = particles;

        let max = self.max_sprites;
        self.rings.retain_mut(|r| {
            r.age += dt;
            if r.age >= r.life {
                return false;
            }
            let t = r.age / r.life;
            let radius = r.from + (r.to - r.from) * (1.0 - (1.0 - t).powi(3));
            sprite(out, max, r.pos, radius, [0.0; 3], 3.0, [r.color[0] * r.k, r.color[1] * r.k, r.color[2] * r.k, (1.0 - t) * (1.0 - t)]);
            true
        });

        let rock = renderer.mesh_ids.get("debris").copied();
        let mut debris = std::mem::take(&mut self.debris);
        debris.retain_mut(|d| {
            d.age += dt;
            if d.age >= d.life {
                return false;
            }
            let slow = (-0.5 * dt).exp();
            for i in 0..3 {
                d.pos[i] += d.vel[i] * dt;
                d.vel[i] *= slow;
            }
            d.rx += d.sx * dt;
            d.ry += d.sy * dt;
            let fade = ((d.life - d.age) / 0.8).min(1.0);
            let hot = (1.0 - d.age / 1.4).max(0.0);
            if let Some(rock) = rock {
                write_instance(&mut renderer.meshes[rock], d.pos, d.rx, 0.0, d.ry, d.size * fade, d.hull, 0.8, [1.0, 0.3, 0.05], hot * 4.0);
            }
            if hot > 0.0 && self.rand.next() < dt * 12.0 * self.amount {
                self.particle(Particle { pos: d.pos, size: d.size * 1.3, life: 0.45, color: [1.0, 0.35, 0.06], k: 1.4 * hot, ..PARTICLE });
            }
            true
        });
        self.debris = debris;

        let mut waiting = std::mem::take(&mut self.booms);
        let mut budget = 3;
        let mut ready = Vec::new();
        waiting.retain_mut(|b| {
            b.delay -= dt;
            if b.delay > 0.0 || budget <= 0 {
                return true;
            }
            budget -= 1;
            ready.push((b.pos, b.r, b.color));
            false
        });
        self.booms.append(&mut waiting);
        for (pos, r, color) in ready {
            self.explode(pos, r, color, (0.0, 0.0));
        }
        self.flashes.retain_mut(|f| {
            f.age += dt;
            f.age < f.life
        });
        // newest flashes win the limited light slots
        let slots = [8, 16, 32][renderer.quality.level];
        let lights = &mut renderer.frame_data[LIGHT_BASE..];
        let mut n = 0;
        for f in self.flashes.iter().rev().take(slots) {
            let k = f.power * (1.0 - f.age / f.life);
            let o = n * 8;
            lights[o..o + 8].copy_from_slice(&[f.pos[0], f.pos[1] + 1.5, f.pos[2], f.radius, f.color[0] * k, f.color[1] * k, f.color[2] * k, 0.0]);
            n += 1;
        }
        for i in n..MAX_LIGHTS {
            lights[i * 8 + 3] = 0.0;
        }
    }
}
