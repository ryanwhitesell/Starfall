//! Turns the simulation into instances and sprites; the camera lives here too (port of scene.js).
use crate::data::{Data, WeaponType};
use crate::dmath::Rng;
use crate::fx::{Color, Fx, Particle, PARTICLE};
use crate::meshes;
use crate::render::{GpuMesh, Renderer, INST_FLOATS, MAX_INSTANCES, SHIELD_FLOATS};
use crate::sim::{FieldKind, Sim, STRIKE_DELAY, STRIKE_RADIUS, WARP_DELAY};
use crate::structures;
use std::collections::{HashMap, HashSet};
use std::f32::consts::PI;

/// accent paint, engine glow and screen colour of the eight players
pub struct PlayerColor {
    pub name: &'static str,
    pub accent: Color,
    pub engine: Color,
    pub css: [u8; 3],
}
pub const PLAYER_COLORS: [PlayerColor; 8] = [
    PlayerColor { name: "Azure", accent: [0.02, 0.42, 0.55], engine: [0.15, 0.72, 1.0], css: [0x4f, 0xe0, 0xff] },
    PlayerColor { name: "Crimson", accent: [0.55, 0.02, 0.05], engine: [1.0, 0.16, 0.18], css: [0xff, 0x5a, 0x66] },
    PlayerColor { name: "Amber", accent: [0.62, 0.3, 0.02], engine: [1.0, 0.6, 0.12], css: [0xff, 0xb0, 0x3a] },
    PlayerColor { name: "Emerald", accent: [0.02, 0.45, 0.14], engine: [0.2, 1.0, 0.4], css: [0x54, 0xf5, 0x8a] },
    PlayerColor { name: "Violet", accent: [0.28, 0.05, 0.6], engine: [0.62, 0.3, 1.0], css: [0xb4, 0x7a, 0xff] },
    PlayerColor { name: "Rose", accent: [0.6, 0.05, 0.34], engine: [1.0, 0.25, 0.7], css: [0xff, 0x6f, 0xc4] },
    PlayerColor { name: "Gold", accent: [0.55, 0.48, 0.03], engine: [1.0, 0.92, 0.25], css: [0xff, 0xe6, 0x4a] },
    PlayerColor { name: "Ivory", accent: [0.55, 0.58, 0.64], engine: [0.82, 0.88, 1.0], css: [0xdf, 0xe8, 0xff] },
];

/// what a player's ships look like
#[derive(Clone, Copy)]
pub struct Look {
    pub hull: Color,
    pub accent: Color,
    pub engine: Color,
    pub mark: Color,
    pub css: [u8; 3],
}

pub fn looks(sim: &Sim) -> Vec<Look> {
    sim.setup
        .players
        .iter()
        .map(|p| {
            let c = &PLAYER_COLORS[p.color.min(7)];
            Look { hull: sim.data.factions[&p.faction].hull, accent: c.accent, engine: c.engine, mark: c.engine, css: c.css }
        })
        .collect()
}

pub struct Camera {
    pub x: f64,
    pub z: f64,
    pub dist: f64,
    pub want_dist: f64,
    pub yaw: f64,
    pub pitch: f64,
    /// slides the view sideways so an editor's panel does not cover the subject
    pub shift: f64,
    /// share of the screen covered at the bottom by the command bar
    pub lift: f64,
}

impl Camera {
    pub fn new() -> Camera {
        Camera { x: 0.0, z: 0.0, dist: 210.0, want_dist: 210.0, yaw: -std::f64::consts::PI / 2.0, pitch: 0.92, shift: 0.0, lift: 0.0 }
    }
}

const FOV: f64 = 0.75;

/// the camera's frame for the current window, in the window's logical pixels
#[derive(Clone, Copy)]
pub struct View {
    pub eye: [f64; 3],
    pub f: [f64; 3],
    pub r: [f64; 3],
    pub u: [f64; 3],
    pub th: f64,
    pub aspect: f64,
    pub w: f64,
    pub h: f64,
}

impl Default for View {
    fn default() -> View {
        View { eye: [0.0, 100.0, 0.0], f: [0.0, -1.0, 0.0], r: [1.0, 0.0, 0.0], u: [0.0, 0.0, 1.0], th: (FOV / 2.0).tan(), aspect: 1.6, w: 1280.0, h: 800.0 }
    }
}

#[derive(Clone, Copy)]
pub struct Projected {
    pub x: f64,
    pub y: f64,
    /// pixels per world unit at that depth
    pub scale: f64,
}

impl View {
    pub fn project(&self, x: f64, y: f64, z: f64) -> Option<Projected> {
        let (dx, dy, dz) = (x - self.eye[0], y - self.eye[1], z - self.eye[2]);
        let depth = dx * self.f[0] + dy * self.f[1] + dz * self.f[2];
        if depth < 1.0 {
            return None;
        }
        let px = (dx * self.r[0] + dy * self.r[1] + dz * self.r[2]) / (depth * self.th * self.aspect);
        let py = (dx * self.u[0] + dy * self.u[1] + dz * self.u[2]) / (depth * self.th);
        Some(Projected { x: (px * 0.5 + 0.5) * self.w, y: (0.5 - py * 0.5) * self.h, scale: self.h / (2.0 * depth * self.th) })
    }
    /// where a screen point meets the battle plane
    pub fn ground_at(&self, sx: f64, sy: f64) -> Option<(f64, f64)> {
        let nx = (sx / self.w) * 2.0 - 1.0;
        let ny = 1.0 - (sy / self.h) * 2.0;
        let d: [f64; 3] = std::array::from_fn(|i| self.f[i] + self.r[i] * nx * self.th * self.aspect + self.u[i] * ny * self.th);
        if d[1] > -0.02 {
            return None;
        }
        let t = -self.eye[1] / d[1];
        Some((self.eye[0] + d[0] * t, self.eye[2] + d[2] * t))
    }
    pub fn on_screen(&self, p: Option<Projected>, margin: f64) -> bool {
        p.is_some_and(|p| p.x > -margin && p.x < self.w + margin && p.y > -margin && p.y < self.h + margin)
    }
}

pub fn update_camera(cam: &mut Camera, view: &mut View, renderer: &mut Renderer, fx: &mut Fx, map_size: f64, window: (f64, f64), dt: f64, time: f64) {
    cam.dist += (cam.want_dist - cam.dist) * (dt * 10.0).min(1.0);
    // rings round units and buildings help find things while the view is moving; once it holds still they fade away
    let now = [cam.x, cam.z, cam.dist, cam.yaw, cam.pitch];
    let moved = (now[0] - fx.ring_seen[0]).abs() + (now[1] - fx.ring_seen[1]).abs() + (now[2] - fx.ring_seen[2]).abs() * 0.3 + ((now[3] - fx.ring_seen[3]).abs() + (now[4] - fx.ring_seen[4]).abs()) * 40.0 > 0.12;
    if moved {
        fx.ring_seen = now;
        fx.ring_at = time;
    }
    fx.ring_k = (1.0 - (time - fx.ring_at - 2.0) / 1.0).clamp(0.0, 1.0) as f32;
    match fx.ring_mode {
        1 => fx.ring_k = 1.0,
        2 | 3 => fx.ring_k = 0.0,
        _ => {}
    }
    fx.ring_sel = if fx.ring_mode == 3 { 0.0 } else { fx.ring_k.max(0.45) };
    cam.x = cam.x.clamp(-map_size, map_size);
    cam.z = cam.z.clamp(-map_size, map_size);
    let (s, c) = cam.yaw.sin_cos();
    let (sp, cp) = cam.pitch.sin_cos();
    let shake = (fx.shake * fx.shake * 1.2) as f64;
    view.w = window.0;
    view.h = window.1;
    view.eye = [cam.x - c * cp * cam.dist + (time * 71.0).sin() * shake, sp * cam.dist + (time * 89.0).sin() * shake, cam.z - s * cp * cam.dist + (time * 63.0).cos() * shake];
    view.f = [c * cp, -sp, s * cp];
    view.r = [-s, 0.0, c];
    view.u = [c * sp, cp, s * sp];
    view.th = (FOV / 2.0).tan();
    view.aspect = view.w / view.h.max(1.0);
    let slide = cam.shift * cam.dist * view.th * view.aspect * if view.w > 700.0 { 1.0 } else { 0.0 };
    view.eye[0] += view.r[0] * slide;
    view.eye[2] += view.r[2] * slide;
    // centre the point being looked at in the space above the command bar
    let drop = cam.dist * view.th * cam.lift;
    for i in 0..3 {
        view.eye[i] -= view.u[i] * drop;
    }

    let (near, far) = (2.0f64, 6000.0f64);
    let (e, f, r, u) = (view.eye, view.f, view.r, view.u);
    let sx = 1.0 / (view.th * view.aspect);
    let sy = 1.0 / view.th;
    let k = far / (far - near);
    let dot = |v: [f64; 3]| v[0] * e[0] + v[1] * e[1] + v[2] * e[2];
    let (er, eu, ef) = (dot(r), dot(u), dot(f));
    // column-major projection * view
    let matrix = [
        r[0] * sx, u[0] * sy, f[0] * k, f[0],
        r[1] * sx, u[1] * sy, f[1] * k, f[1],
        r[2] * sx, u[2] * sy, f[2] * k, f[2],
        -er * sx, -eu * sy, -ef * k - near * k, -ef,
    ];
    let vectors = [
        e[0], e[1], e[2], time,
        r[0], r[1], r[2], view.th * view.aspect,
        u[0], u[1], u[2], view.th,
        f[0], f[1], f[2], map_size,
    ];
    for (i, v) in matrix.iter().chain(&vectors).enumerate() {
        renderer.frame_data[i] = *v as f32;
    }
    fx.focus = (cam.x as f32, cam.z as f32, (cam.dist * 1.9 + 120.0) as f32);
}

// ---------------------------------------------------------------- instances
/// model matrix = translate * rotY(-yaw) * rotZ(pitch) * rotX(roll) * scale
#[allow(clippy::too_many_arguments)]
pub fn write_instance(mesh: &mut GpuMesh, pos: [f32; 3], yaw: f32, pitch: f32, roll: f32, scale: f32, hull: Color, damage: f32, accent: Color, power: f32) {
    if mesh.data.len() >= MAX_INSTANCES * INST_FLOATS {
        return;
    }
    let (sy, cy) = yaw.sin_cos();
    let (sp, cp) = if pitch != 0.0 { pitch.sin_cos() } else { (0.0, 1.0) };
    let (sr, cr) = if roll != 0.0 { roll.sin_cos() } else { (0.0, 1.0) };
    mesh.data.extend_from_slice(&[
        cy * cp * scale, sp * scale, sy * cp * scale, 0.0,
        (-cy * sp * cr - sy * sr) * scale, cp * cr * scale, (-sy * sp * cr + cy * sr) * scale, 0.0,
        (cy * sp * sr - sy * cr) * scale, -cp * sr * scale, (sy * sp * sr + cy * cr) * scale, 0.0,
        pos[0], pos[1], pos[2], 1.0,
        hull[0], hull[1], hull[2], damage,
        accent[0], accent[1], accent[2], power,
    ]);
}

/// build every mesh the game can show
pub fn load_meshes(renderer: &mut Renderer, data: &Data) {
    let add = |renderer: &mut Renderer, name: String, mesh: meshes::Mesh| renderer.add_mesh(&name, &mesh.data, mesh.engines);
    for name in meshes::ship_names().into_iter().filter(|n| !n.starts_with("kit")) {
        add_ship_model(renderer, name, data.ships.get(name).map_or(4.0, |u| u.radius));
    }
    for name in meshes::KIT_MODELS {
        add(renderer, name.to_string(), meshes::build_ship(name, true, 4.0));
        add(renderer, format!("{name}:far"), meshes::build_ship(name, false, 4.0));
    }
    for faction in data.factions.keys() {
        for name in structures::STRUCTURE_MODELS {
            add(renderer, format!("{name}_{faction}"), structures::build(name, faction, true));
            add(renderer, format!("{name}_{faction}:far"), structures::build(name, faction, false));
        }
    }
    add(renderer, "debris".into(), meshes::rock(3.0, 1));
    let depth = if renderer.quality.level > 0 { 3 } else { 2 };
    for (name, seed) in [("rockA", 11.0), ("rockB", 29.0), ("rockC", 47.0)] {
        add(renderer, name.to_string(), meshes::rock(seed, depth));
        add(renderer, format!("{name}:far"), meshes::rock(seed, 1));
    }
}
fn add_ship_model(renderer: &mut Renderer, name: &str, radius: f64) {
    for (detail, suffix) in [(true, ""), (false, ":far")] {
        let m = meshes::build_ship(name, detail, radius);
        renderer.add_mesh(&format!("{name}{suffix}"), &m.data, m.engines);
    }
}

// ---------------------------------------------------------------- scenery
struct Rock {
    mesh: usize,
    x: f64,
    y: f64,
    z: f64,
    size: f64,
    a: f32,
    b: f32,
    spin: f32,
    tone: Color,
    glow: f32,
    node: Option<usize>,
}

#[derive(Default)]
pub struct Scenery {
    rocks: Vec<Rock>,
}

pub fn make_scenery(sim: &Sim, renderer: &Renderer) -> Scenery {
    let density = renderer.quality.rocks;
    let mut r = Rng::new(77.0);
    let mut rocks = Vec::new();
    let reach = sim.size * 0.8;
    let clusters: Vec<(f64, f64)> = (0..7).map(|_| ((r.next() - 0.5) * 2.0 * reach, (r.next() - 0.5) * 2.0 * reach)).collect();
    let names = ["rockA", "rockB", "rockC"];
    let mut i = 0;
    while (i as f64) < 420.0 * density {
        let (cx, cz) = clusters[i % clusters.len()];
        let big = r.next() < 0.05;
        let x = cx + (r.next() - 0.5) * 180.0;
        let y = -115.0 - r.next() * 175.0;
        let z = cz + (r.next() - 0.5) * 180.0;
        let size = if big { 5.0 + r.next() * 5.0 } else { 0.6 + r.next() * r.next() * 3.6 };
        let (a, b) = (r.next() * 6.0, r.next() * 6.0);
        let spin = (r.next() - 0.5) * 0.1;
        let tone = [(0.032 + r.next() * 0.018) as f32, (0.03 + r.next() * 0.012) as f32, (0.029 + r.next() * 0.012) as f32];
        let glow = if r.next() < 0.1 { 1.5 } else { 0.0 };
        rocks.push(Rock { mesh: renderer.mesh(names[i % 3]).unwrap(), x, y, z, size, a: a as f32, b: b as f32, spin: spin as f32, tone, glow, node: None });
        i += 1;
    }
    let mut f = Rng::new(505.0);
    for (n, node) in sim.nodes.iter().enumerate() {
        if node.gas {
            continue;
        }
        let mut i = 0;
        while (i as f64) < 40.0 * density + 8.0 {
            let a = f.next() * std::f64::consts::PI * 2.0;
            let d = 8.0 + f.next() * 19.0;
            let y = -8.0 - f.next() * 10.0;
            let size = 0.8 + f.next() * f.next() * 4.2;
            let (ra, rb) = (f.next() * 6.0, f.next() * 6.0);
            let spin = (f.next() - 0.5) * 0.3;
            let tone = [(0.12 + f.next() * 0.06) as f32, (0.082 + f.next() * 0.025) as f32, (0.055 + f.next() * 0.02) as f32];
            rocks.push(Rock { mesh: renderer.mesh(names[i % 3]).unwrap(), x: node.x + a.cos() * d, y, z: node.z + a.sin() * d, size, a: ra as f32, b: rb as f32, spin: spin as f32, tone, glow: 2.0, node: Some(n) });
            i += 1;
        }
    }
    Scenery { rocks }
}

const ORE: Color = [1.0, 0.62, 0.2];
const GAS: Color = [0.55, 0.25, 1.0];
const GAS2: Color = [0.1, 0.75, 0.8];
const NEUTRAL: Color = [0.75, 0.8, 0.9];
const GHOST: Color = [0.03, 0.09, 0.14];
pub const HIDDEN: f32 = 1e9;

/// where each ship was drawn this frame; `px` is its radius on screen
#[derive(Clone, Copy)]
pub struct Seen {
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub px: f32,
}

/// mesh indices of one design, looked up once
#[derive(Clone, Copy)]
struct Models {
    near: usize,
    far: usize,
}

/// what the player is doing that shows up in the world
pub struct Markers {
    pub x: f64,
    pub z: f64,
    pub target: u32,
    pub age: f32,
    pub color: Color,
}

pub struct Stage<'a> {
    pub sim: &'a mut Sim,
    pub looks: &'a [Look],
    pub selected: &'a HashSet<u32>,
    pub inspect: Option<u32>,
    pub markers: &'a mut Vec<Markers>,
    pub dodges: &'a mut HashMap<u32, f64>,
    pub me: usize,
    /// false behind the menus: cloaked ships show and no build aids are drawn
    pub started: bool,
    pub paused: bool,
    pub speed: f64,
    pub placing: Option<usize>,
    pub aiming: bool,
    pub warping: Option<usize>,
    pub mouse: (f64, f64),
    pub tutorial_mark: Option<(f64, f64)>,
}

/// a cloaked enemy that nothing of ours has spotted
pub fn unseen(sim: &Sim, started: bool, me: usize, i: usize) -> bool {
    let s = &sim.ships[i];
    s.cloak && started && s.side != sim.players[me].side && sim.time - s.spotted > 1.0
}

/// mesh lookups cached by name, so no strings are built per ship per frame
#[derive(Default)]
pub struct ModelCache {
    ships: HashMap<usize, Models>,
    structures: HashMap<(usize, usize), (Models, Option<Models>)>,
}
impl ModelCache {
    pub fn clear(&mut self) {
        self.ships.clear();
        self.structures.clear();
    }
    fn ship(&mut self, r: &Renderer, sim: &Sim, ty: usize) -> Models {
        *self.ships.entry(ty).or_insert_with(|| {
            let name = &sim.base[ty].unit.model;
            let near = r.mesh(name).or_else(|| r.mesh("sparrow")).unwrap();
            Models { near, far: r.mesh(&format!("{name}:far")).unwrap_or(near) }
        })
    }
    fn structure(&mut self, r: &Renderer, sim: &Sim, ty: usize, p: usize) -> (Models, Option<Models>) {
        *self.structures.entry((ty, p)).or_insert_with(|| {
            let (model, faction) = (&sim.base[ty].unit.model, &sim.setup.players[p].faction);
            let pair = |name: String| r.mesh(&name).map(|near| Models { near, far: r.mesh(&format!("{name}:far")).unwrap_or(near) });
            (pair(format!("{model}_{faction}")).expect("structure mesh"), pair(format!("{model}_head_{faction}")))
        })
    }
}

fn v(x: f64, y: f64, z: f64) -> [f32; 3] {
    [x as f32, y as f32, z as f32]
}

fn draw_scenery(sim: &Sim, looks: &[Look], scenery: &Scenery, view: &View, renderer: &mut Renderer, fx: &Fx, time: f64) {
    let px_per_unit = view.h / (2.0 * view.th);
    let (half_w, half_h) = (view.th * view.aspect, view.th);
    let t = time as f32;
    for o in &scenery.rocks {
        let size = match o.node {
            Some(n) => o.size * (0.3 + 0.7 * (sim.nodes[n].amount / sim.nodes[n].max)),
            None => o.size,
        };
        let (dx, dy, dz) = (o.x - view.eye[0], o.y - view.eye[1], o.z - view.eye[2]);
        let depth = dx * view.f[0] + dy * view.f[1] + dz * view.f[2];
        if depth < 1.0 {
            continue;
        }
        let px = (size * px_per_unit) / depth;
        let reach = size + ((px + 40.0) * depth) / px_per_unit;
        if (dx * view.r[0] + dz * view.r[2]).abs() > depth * half_w + reach || (dx * view.u[0] + dy * view.u[1] + dz * view.u[2]).abs() > depth * half_h + reach {
            continue;
        }
        // the far version of a rock is the next mesh along
        let mesh = if px > 30.0 { o.mesh } else { o.mesh + 1 };
        write_instance(&mut renderer.meshes[mesh], v(o.x, o.y, o.z), o.a + t * o.spin, 0.0, o.b + t * o.spin * 0.6, size as f32, o.tone, 0.3, ORE, o.glow);
    }
    let out = &mut renderer.sprites;
    for n in &sim.nodes {
        if !view.on_screen(view.project(n.x, -8.0, n.z), 200.0) {
            continue;
        }
        let left = (n.amount / n.max) as f32;
        if n.gas {
            for i in 0..9 {
                let a = i as f64 * 2.4 + time * (0.05 + (i % 3) as f64 * 0.02);
                let d = 4.0 + (i as f64 * 2.3) % 14.0;
                fx.glow(out, v(n.x + a.cos() * d, -8.0 + (i % 4) as f64, n.z + a.sin() * d), (11 + (i % 3) * 4) as f32, if i % 2 != 0 { GAS } else { GAS2 }, 0.55, 0.25 + left * 0.35);
            }
            let mut i = 0;
            while (i as f32) < 22.0 * left {
                let a = i as f64 * 1.7 + time * (0.4 + (i % 5) as f64 * 0.08);
                let d = 5.0 + (i as f64 * 3.1) % 16.0;
                fx.glow(out, v(n.x + a.cos() * d, -5.0 + (time + i as f64).sin() * 3.0, n.z + a.sin() * d), 0.7, if i % 2 != 0 { GAS } else { GAS2 }, 3.0, 1.0);
                i += 1;
            }
        }
        if n.owner == 0 && n.amount > 0.0 {
            fx.ring(out, v(n.x, -3.0, n.z), 9.0, if n.gas { GAS } else { ORE }, 0.6, 0.55);
        }
    }
    // neutral sites
    let relay = renderer.mesh_ids.get("pylon_concord").copied();
    let hulk = renderer.mesh_ids.get("salvage_corsairs").copied();
    let wreck = renderer.mesh_ids.get("marauder").copied();
    for (id, o) in sim.objectives.iter().enumerate() {
        if !view.on_screen(view.project(o.x, 0.0, o.z), 260.0) {
            continue;
        }
        let color = if o.owner >= 0 { looks[o.owner as usize].mark } else { NEUTRAL };
        fx.ring(&mut renderer.sprites, v(o.x, -4.0, o.z), 34.0, color, 0.9, 0.45);
        if o.claim >= 0 && o.progress > 0.0 {
            fx.ring(&mut renderer.sprites, v(o.x, -4.0, o.z), (34.0 * o.progress + 2.0) as f32, looks[o.claim as usize].mark, 2.0, 0.9);
        }
        if let Some(mesh) = if o.relay { relay } else { hulk } {
            write_instance(&mut renderer.meshes[mesh], v(o.x, -13.0, o.z), t * 0.15, 0.0, if o.relay { 0.0 } else { 0.35 }, if o.relay { 1.5 } else { 1.7 }, [0.2, 0.2, 0.23], if o.relay { 0.0 } else { 0.6 }, color, 0.6);
        }
        if o.relay {
            // a beacon that pulses with its owner's colour
            fx.line(&mut renderer.sprites, v(o.x, 6.0, o.z), v(o.x, 70.0, o.z), 1.2, color, 1.1, 0.35 + 0.2 * (t * 2.0 + id as f32).sin());
            fx.glow(&mut renderer.sprites, v(o.x, 9.0, o.z), 7.0 + (t * 3.0 + id as f32).sin(), color, 2.0, 1.0);
        } else {
            // a gutted hulk with drifting lights
            if let Some(mesh) = wreck {
                write_instance(&mut renderer.meshes[mesh], v(o.x + 9.0, -12.0, o.z - 6.0), id as f32 * 1.7, 0.3, 0.9 + t * 0.02, 1.1, [0.14, 0.11, 0.09], 0.75, color, 0.1);
            }
            for i in 0..6 {
                let a = time * 0.3 + i as f64 * 1.05;
                let d = 12.0 + (i % 3) as f64 * 5.0;
                fx.glow(&mut renderer.sprites, v(o.x + a.cos() * d, -6.0 + (time * 2.0 + i as f64).sin() * 2.0, o.z + a.sin() * d), 0.9, color, 3.0, 1.0);
            }
        }
    }
}

/// fill the renderer's buffers for this frame and record where everything was drawn
#[allow(clippy::too_many_arguments)]
pub fn build(stage: &mut Stage, scenery: &Scenery, cache: &mut ModelCache, seen: &mut Vec<Seen>, view: &View, cam_dist: f64, renderer: &mut Renderer, fx: &mut Fx, alpha: f64, dt: f64, time: f64) {
    renderer.begin();
    draw_scenery(stage.sim, stage.looks, scenery, view, renderer, fx, time);

    let quality = renderer.quality;
    let margin = 80.0;
    let busy = stage.sim.ships.len() > 700;
    let (half_w, half_h) = (view.th * view.aspect, view.th);
    let px_per_unit = view.h / (2.0 * view.th);
    let kits: [Option<Models>; 3] = std::array::from_fn(|k| renderer.mesh(meshes::KIT_MODELS[k]).map(|near| Models { near, far: renderer.mesh(&format!("{}:far", meshes::KIT_MODELS[k])).unwrap_or(near) }));
    seen.clear();
    let t = time as f32;
    let mut engines: Vec<[f32; 4]> = Vec::new();

    for n in 0..stage.sim.ships.len() {
        let hidden = unseen(stage.sim, stage.started, stage.me, n);
        let s = &stage.sim.ships[n];
        let def = s.def.clone();
        let x = s.px + (s.x - s.px) * alpha;
        let z = s.pz + (s.z - s.pz) * alpha;
        let mut at = Seen { x, y: s.y, z, px: HIDDEN };
        // cull and measure
        let (dx, dy, dz) = (x - view.eye[0], s.y - view.eye[1], z - view.eye[2]);
        let depth = dx * view.f[0] + dy * view.f[1] + dz * view.f[2];
        let reach = def.u.radius * 2.0 + margin * (depth / px_per_unit);
        if depth < 1.0 || hidden || (dx * view.r[0] + dz * view.r[2]).abs() > depth * half_w + reach || (dx * view.u[0] + dy * view.u[1] + dz * view.u[2]).abs() > depth * half_h + reach {
            seen.push(at);
            continue;
        }
        let px = ((def.u.radius * px_per_unit) / depth) as f32; // radius on screen
        at.px = px;
        let look = stage.looks[s.p];
        let selected = stage.selected.contains(&s.id);
        let radius = def.u.radius as f32;
        if stage.inspect == Some(s.id) {
            fx.ring(&mut renderer.sprites, v(s.x, s.y, s.z), radius * (1.35 + 0.08 * (time as f32 * 5.0).sin()), [1.0, 0.35, 0.3], 1.5, 0.9);
        }
        if def.structure {
            draw_structure(stage, n, cache, view, renderer, fx, px, dt, time);
        } else {
            let heading = (s.ph + crate::dmath::wrap_angle(s.heading - s.ph) * alpha) as f32;
            let bank = (s.pbank + (s.bank - s.pbank) * alpha) as f32;
            let y = s.y + (time * 0.9 + s.id as f64 * 1.7).sin() * if def.u.fighter { 0.35 } else { 0.2 };
            at.y = y;
            let health = ((s.hull + s.armor) / (def.u.hull + def.u.armor)) as f32;
            let thrust = if def.u.speed != 0.0 && !s.cloak { (s.speed / def.u.speed).clamp(0.12, 1.0) as f32 } else { 0.12 };
            let paint = s.def.u.design.as_ref().and_then(|d| crate::editors::PAINTS.iter().find(|p| p.0 == d.paint)).and_then(|p| p.2);
            let hull = if s.cloak { GHOST } else { paint.unwrap_or(look.hull) };
            let accent = if s.cloak { GHOST } else { look.accent };
            // evasive roll after a dodge
            let mut roll = bank;
            if let Some(&from) = stage.dodges.get(&s.id) {
                let k = (time - from) / 0.6;
                if k >= 1.0 {
                    stage.dodges.remove(&s.id);
                } else {
                    roll += (k * std::f64::consts::PI * 2.0) as f32;
                }
            }
            let detailed = px > quality.lod_px as f32;
            let models = cache.ship(renderer, stage.sim, s.ty);
            let mesh = if detailed { models.near } else { models.far };
            let damage = (1.0 - health).clamp(0.0, 1.0);
            let pos = v(x, y, z);
            write_instance(&mut renderer.meshes[mesh], pos, heading, 0.0, roll, 1.0, hull, damage, accent, thrust);
            if s.cloak && px > 3.0 {
                fx.ring(&mut renderer.sprites, pos, radius * (1.1 + 0.15 * (t * 4.0 + s.id as f32).sin()), [0.3, 0.8, 1.0], 0.5, 0.3);
            }
            // a green pulse while a repair is under way
            if s.repairing && px > 3.0 && stage.sim.time - s.last_hit > 3.0 {
                let g = [0.35, 1.0, 0.6];
                let id = s.id as f32;
                fx.ring(&mut renderer.sprites, pos, radius * (0.9 + 0.25 * ((t * 1.5 + id * 0.37) % 1.0)), g, 0.7, 0.5);
                // green motes rise off the hull and a plus sign floats above it
                for i in 0..4 {
                    let k = (t * 0.7 + i as f32 / 4.0 + id * 0.13) % 1.0;
                    let a = i as f32 * 1.57 + id;
                    fx.glow(&mut renderer.sprites, [x as f32 + a.cos() * radius * 0.6, y as f32 + k * radius * 1.1, z as f32 + a.sin() * radius * 0.6], (radius * 0.16).max(1.2), g, 2.4, 1.0 - k);
                }
                let top = y as f32 + radius * 1.25 + (t * 3.0 + id).sin() * radius * 0.08;
                let arm = (radius * 0.3).max(2.0);
                let pulse = 0.65 + 0.35 * (t * 5.0 + id).sin();
                let width = (radius * 0.09).max(0.8);
                fx.line(&mut renderer.sprites, [x as f32 - arm, top, z as f32], [x as f32 + arm, top, z as f32], width, g, 2.2, pulse);
                fx.line(&mut renderer.sprites, [x as f32, top - arm, z as f32], [x as f32, top + arm, z as f32], width, g, 2.2, pulse);
            }
            // upgrade tiers bolt parts onto the hull
            if def.level > 0 && px > 8.0 {
                for kit in kits.iter().take(def.level).flatten() {
                    let mesh = if detailed { kit.near } else { kit.far };
                    write_instance(&mut renderer.meshes[mesh], pos, heading, 0.0, roll, radius / if def.u.fighter { 2.0 } else { 2.6 }, hull, damage, accent, thrust);
                }
            }
            let (sn, c) = heading.sin_cos();
            if s.cloak {
                // no engine trails to give it away
            } else if px > if busy { 6.0 } else { 3.5 } {
                let (sb, cb) = roll.sin_cos();
                engines.clear();
                engines.extend_from_slice(&renderer.meshes[mesh].engines);
                let count = if detailed { engines.len() } else { engines.len().min(2) };
                for &[ex, ey, ez, size] in engines.iter().take(count) {
                    let side = ez * cb - ey * sb;
                    let up = ey * cb + ez * sb;
                    let a = [pos[0] + c * ex - sn * side, pos[1] + up, pos[2] + sn * ex + c * side];
                    let len = size * if def.u.fighter { 19.0 } else { 10.0 } * thrust * (0.92 + 0.08 * (t * 53.0 + s.id as f32).sin());
                    if detailed {
                        fx.glow(&mut renderer.sprites, a, size * 2.6, look.engine, 0.6 + thrust * 0.8, 1.0);
                    }
                    fx.line(&mut renderer.sprites, a, [a[0] - c * len, a[1], a[2] - sn * len], size, look.engine, 1.6, 0.3 + 0.6 * thrust);
                    // a white-hot core down the middle of the plume
                    if detailed && !busy && thrust > 0.2 {
                        fx.line(&mut renderer.sprites, a, [a[0] - c * len * 0.36, a[1], a[2] - sn * len * 0.36], size * 0.45, [0.85, 0.92, 1.0], 2.2, 0.75 * thrust);
                    }
                }
            } else {
                // too small to read: a single light in the player's colour
                fx.glow(&mut renderer.sprites, [pos[0] - c * radius, pos[1], pos[2] - sn * radius], (radius * 0.9).max(depth as f32 * 0.0028), look.engine, 1.3, 1.0);
            }
            // warning strobes at the wingtips and masthead of the larger ships
            if detailed && !def.u.fighter && !s.cloak && px > 16.0 {
                let beat = (time * 0.62 + s.id as f64 * 0.37) % 1.0;
                if beat < 0.05 || (beat > 0.11 && beat < 0.16) {
                    let (sr, cr) = roll.sin_cos();
                    for [tx, ty, tz] in renderer.meshes[mesh].tips {
                        let (side, up) = (tz * cr - ty * sr, ty * cr + tz * sr);
                        fx.glow(&mut renderer.sprites, [pos[0] + c * tx - sn * side, pos[1] + up, pos[2] + sn * tx + c * side], radius * 0.06 + 0.35, [1.0, 0.93, 0.85], 2.6, 1.0);
                    }
                }
            }
            // burning hulls vent fire
            if health < 0.45 && px > 8.0 && fx.rand.next() < dt as f32 * if def.u.fighter { 5.0 } else { 14.0 } * quality.particles {
                let off = fx.rand.range(-0.6, 0.6) * radius;
                let vel = [fx.rand.range(-2.0, 2.0), fx.rand.range(1.0, 4.0), fx.rand.range(-2.0, 2.0)];
                let life = fx.rand.range(0.3, 0.8);
                fx.particle(Particle { pos: [pos[0] + c * off, pos[1] + 0.6, pos[2] + sn * off], vel, size: radius * 0.2, grow: radius * 0.26, life, color: [1.0, 0.3, 0.05], k: 1.6, kind: 4, ..PARTICLE });
            }
            // team markers: always for the selection, otherwise only where they help
            let out = &mut renderer.sprites;
            let ring_k = fx.ring_k;
    let ring_sel = fx.ring_sel;
            if selected {
                fx.ring(out, v(x, y - 1.2, z), radius * 1.55, [0.4, 1.0, 0.6], 0.9, 0.6 * ring_sel);
            } else if ring_k > 0.02 && !busy && px > 5.0 && (!def.u.fighter || quality.level == 2) {
                fx.ring(out, v(x, y - 1.2, z), radius * 1.2, look.mark, 0.4, (((cam_dist - 60.0) / 300.0) as f32).clamp(0.08, 0.5) * 0.55 * ring_k);
            }
            if cam_dist > 250.0 && px > 3.5 {
                fx.glow(out, v(x, y + 0.5, z), (depth * if def.u.fighter { 0.0032 } else { 0.005 }) as f32, look.mark, 0.8, 1.0);
            }
            if let Some(aura) = def.u.aura {
                if px > 10.0 {
                    fx.ring(out, v(x, -3.0, z), aura.radius as f32, if aura.slow != 0.0 { GAS } else { look.mark }, 0.6, if selected { 0.3 * ring_sel } else { 0.1 * ring_k });
                }
            }
            if let Some(capture) = def.u.capture {
                if selected {
                    fx.ring(out, v(x, -3.0, z), capture as f32, look.mark, 0.6, 0.25 * ring_sel);
                }
            }
        }
        let s = &stage.sim.ships[n];
        if s.shield_flash > 0.0 && px > 4.0 && renderer.shields.len() < quality.shields * SHIELD_FLOATS {
            let col = look.engine;
            renderer.shields.extend_from_slice(&[
                at.x as f32, at.y as f32 + if def.structure { 2.0 } else { 0.0 }, at.z as f32, radius * 1.35,
                s.shield_dx as f32, 0.0, s.shield_dz as f32, s.shield_flash as f32,
                col[0], col[1], col[2], 1.0,
            ]);
        }
        seen.push(at);
    }

    draw_shots(stage, fx, renderer, alpha, dt, time);
    draw_beams(stage, seen, fx, renderer, dt, time);
    draw_markers(stage, fx, renderer, dt);
    draw_hazards(stage, fx, renderer, time);
    draw_build_aids(stage, cache, view, fx, renderer, time);
    if let (Some((mx, mz)), true) = (stage.tutorial_mark, stage.started) {
        let r = 16.0 + 4.0 * (t * 4.0).sin();
        fx.ring(&mut renderer.sprites, v(mx, 0.0, mz), r, [1.0, 0.85, 0.3], 2.6, 0.95);
        fx.line(&mut renderer.sprites, v(mx, 14.0, mz), v(mx, 46.0, mz), 1.1, [1.0, 0.85, 0.3], 2.0, 0.8);
    }
    fx.update(if stage.paused { 0.0 } else { (dt * stage.speed) as f32 }, renderer);
}

#[allow(clippy::too_many_arguments)]
fn draw_structure(stage: &Stage, n: usize, cache: &mut ModelCache, view: &View, renderer: &mut Renderer, fx: &mut Fx, px: f32, dt: f64, time: f64) {
    let sim = &*stage.sim;
    let s = &sim.ships[n];
    let def = &s.def;
    let look = stage.looks[s.p];
    let built = s.progress >= 1.0;
    let health = ((s.hull + s.armor) / (def.u.hull + def.u.armor)) as f32;
    let damage = if built { (1.0 - health).clamp(0.0, 1.0) } else { 0.0 };
    let rise = 0.35 + 0.65 * s.progress as f32;
    let (x, y, z) = (s.x, s.y, s.z);
    let radius = def.u.radius as f32;
    let t = time as f32;
    let detailed = px > 26.0;
    let yaw = sim.facing(s.p) as f32;
    let selected = stage.selected.contains(&s.id);
    let power = sim.players[s.p].power;
    // short of power, whatever draws on it sags and blinks, and everything strains
    let strain = if built && power < 1.0 { (1.0 - power) as f32 } else { 0.0 };
    let eater = def.u.power.unwrap_or(0.0) < 0.0;
    let (mut dark, mut tint) = (1.0f32, look.hull);
    if strain > 0.0 && eater {
        let blink = (t * 21.0 + s.id as f32 * 3.1).sin() + (t * 8.3 + s.id as f32 * 1.7).sin() > 1.5 - strain * 2.2;
        dark = if blink { 0.04 } else { 0.1 + 0.3 * power as f32 };
        let k = 0.5 + 0.5 * power as f32;
        tint = [look.hull[0] * k, look.hull[1] * k, look.hull[2] * k];
    }
    let (body, head) = cache.structure(renderer, sim, s.ty, s.p);
    let pick = |m: Models| if detailed { m.near } else { m.far };
    write_instance(&mut renderer.meshes[pick(body)], v(x, y, z), yaw, 0.0, 0.0, rise, tint, damage, look.accent, dark);
    if let Some(head) = head {
        write_instance(&mut renderer.meshes[pick(head)], v(x, y, z), s.heading as f32, 0.0, 0.0, rise, tint, damage, look.accent, dark);
    }
    if def.u.kind == "nexus" {
        let faction = &sim.setup.players[s.p].faction;
        let name = if detailed { format!("nexusring_{faction}") } else { format!("nexusring_{faction}:far") };
        if let Some(ring) = renderer.mesh(&name) {
            write_instance(&mut renderer.meshes[ring], v(x, y + 11.0, z), t * 0.25, 0.0, 0.0, rise, look.hull, damage, look.accent, 1.0);
        }
    }
    let out = &mut renderer.sprites;
    let ring_k = fx.ring_k;
    let ring_sel = fx.ring_sel;
    if selected {
        fx.ring(out, v(x, y - 1.0, z), radius * 1.3, [0.4, 1.0, 0.6], 0.9, 0.65 * ring_sel);
    } else if ring_k > 0.02 {
        fx.ring(out, v(x, y - 1.0, z), radius * 1.3, look.mark, 0.4, 0.18 * ring_k);
    }
    if !built {
        // welding sparks and a progress ring
        fx.ring(out, v(x, y + s.progress * 10.0, z), radius * 1.1, look.mark, 1.4, 0.8);
        if !stage.paused && px > 6.0 && fx.rand.next() < dt as f32 * 25.0 {
            let a = fx.rand.range(0.0, PI * 2.0);
            let d = radius * fx.rand.range(0.3, 0.9);
            let pos = [x as f32 + a.cos() * d, y as f32 + fx.rand.range(-2.0, 6.0), z as f32 + a.sin() * d];
            let vel = [fx.rand.range(-6.0, 6.0), fx.rand.range(2.0, 9.0), fx.rand.range(-6.0, 6.0)];
            fx.particle(Particle { pos, vel, size: 0.14, life: 0.5, color: [1.0, 0.75, 0.3], k: 5.0, kind: 1, ..PARTICLE });
        }
        return;
    }
    // a badly hurt building burns: flames and sparks, worse the nearer it is to dying
    if built && health < 0.55 && px > 5.0 {
        let sev = (0.55 - health) / 0.55;
        for i in 0..1 + (sev * 2.0).round() as i32 {
            let a = s.id as f32 * 2.4 + i as f32 * 2.1;
            let r = radius * 0.5;
            let flick = 0.7 + 0.3 * (t * (9.0 + i as f32 * 3.0) + s.id as f32).sin();
            fx.glow(out, v(x + (a.cos() * r) as f64, y + (radius * (0.4 + 0.2 * i as f32)) as f64, z + (a.sin() * r) as f64), 2.0 + sev * 2.5, [1.0, 0.42, 0.1], (1.4 + sev * 2.0) * flick, 0.8);
        }
        if !stage.paused && fx.rand.next() < dt as f32 * (3.0 + sev * 14.0) {
            let a = fx.rand.range(0.0, PI * 2.0);
            let d = radius * fx.rand.range(0.1, 0.7);
            let pos = [x as f32 + a.cos() * d, y as f32 + fx.rand.range(0.0, radius * 0.8), z as f32 + a.sin() * d];
            let color = if fx.rand.next() < 0.5 { [1.0, 0.42, 0.08] } else { [1.0, 0.2, 0.04] };
            let size = fx.rand.range(0.8, 1.6) * (1.0 + sev);
            let life = fx.rand.range(0.6, 1.1);
            let vel = [fx.rand.range(-1.0, 1.0), fx.rand.range(4.0, 9.0), fx.rand.range(-1.0, 1.0)];
            fx.particle(Particle { pos, vel, size, grow: 1.2, life, color, k: 2.0, kind: 4, ..PARTICLE });
        }
        if sev > 0.4 && !stage.paused && fx.rand.next() < dt as f32 * sev * 9.0 {
            let vel = [fx.rand.range(-10.0, 10.0), fx.rand.range(2.0, 12.0), fx.rand.range(-10.0, 10.0)];
            fx.particle(Particle { pos: [x as f32, (y + radius as f64 * 0.6) as f32, z as f32], vel, size: 0.14, life: 0.5, color: [1.0, 0.7, 0.3], k: 5.0, kind: 1, ..PARTICLE });
        }
    }
    if strain > 0.0 && px > 5.0 {
        // a red warning light, and sparks flying from the starved machinery
        let pulse = 0.5 + 0.5 * (t * 6.0 + s.id as f32).sin();
        fx.glow(out, v(x, y + radius as f64 * 1.15, z), 2.0 + strain * 2.0, [1.0, 0.25, 0.15], 1.2 + 1.8 * pulse, 0.5 + 0.5 * strain);
        if !stage.paused && fx.rand.next() < dt as f32 * strain * if eater { 7.0 } else { 12.0 } {
            let a = fx.rand.range(0.0, PI * 2.0);
            let d = radius * fx.rand.range(0.2, 1.0);
            let pos = [x as f32 + a.cos() * d, y as f32 + fx.rand.range(-1.0, radius * 0.9), z as f32 + a.sin() * d];
            let vel = [fx.rand.range(-9.0, 9.0), fx.rand.range(1.0, 10.0), fx.rand.range(-9.0, 9.0)];
            fx.particle(Particle { pos, vel, size: 0.16, life: 0.45, color: [0.75, 0.9, 1.0], k: 5.0, kind: 1, ..PARTICLE });
            fx.particle(Particle { pos, size: 1.6, life: 0.1, color: [0.7, 0.85, 1.0], k: 4.0, ..PARTICLE });
        }
    }
    // one orbiting light per upgrade tier, on its own ring
    for i in 0..def.level {
        let a = time * (0.7 + i as f64 * 0.25) * if i % 2 != 0 { -1.0 } else { 1.0 } + i as f64 * 2.1;
        let r = def.u.radius * 1.15;
        let h = y + 4.0 + i as f64 * 2.2;
        let p = v(x + a.cos() * r, h, z + a.sin() * r);
        fx.glow(out, p, 1.5, look.mark, 3.0, 1.0);
        fx.line(out, p, v(x + (a - 0.5).cos() * r, h, z + (a - 0.5).sin() * r), 0.3, look.mark, 2.0, 0.8);
    }
    if let Some(aura) = def.u.aura {
        // faint until the tower is selected
        let color = if aura.slow != 0.0 { GAS } else { look.mark };
        let show = if selected { 0.7 * ring_sel } else { 0.25 * ring_k };
        fx.ring(out, v(x, -3.0, z), aura.radius as f32, color, 0.7, (0.22 + 0.08 * (t * 2.0 + s.id as f32).sin()) * show);
        let k = (time * 0.35 + s.id as f64 * 0.37) % 1.0;
        fx.ring(out, v(x, -3.0, z), (aura.radius * if aura.slow != 0.0 { 1.0 - k } else { k } + 1.0) as f32, color, 0.8, 0.25 * (k as f32 * PI).sin() * show);
    }
    if let Some(node) = s.node {
        if sim.nodes[node].amount > 0.0 {
            if def.u.extracts.as_deref() == Some("alloy") {
                for i in 0..if def.has(crate::tech::flag::DRONE) { 4 } else { 3 } {
                    // mining drones shuttle between the platform and the rocks
                    let a = time * 0.5 + i as f64 * 2.09 + s.id as f64;
                    let swing = 0.5 + 0.5 * (time * 0.9 + i as f64 * 2.0).sin();
                    let d = 8.0 + swing * 11.0;
                    let (dx, dz, dy) = (x + a.cos() * d, z + a.sin() * d, y - 1.0 - swing * 4.0);
                    fx.glow(out, v(dx, dy, dz), 1.1, look.engine, 2.2, 1.0);
                    if swing > 0.6 {
                        fx.line(out, v(dx, dy, dz), v(dx + a.cos() * 3.0, dy - 5.0, dz + a.sin() * 3.0), 0.22, ORE, 3.0, ((swing - 0.6) * 2.5) as f32);
                    }
                }
            } else {
                for i in 0..14 {
                    let k = (time * 0.35 + i as f64 / 14.0) % 1.0;
                    let a = i as f64 * 2.4 + k * 5.0;
                    let d = 17.0 * (1.0 - k) + 1.0;
                    fx.glow(out, v(x + a.cos() * d, y - 4.0 + k * 8.0, z + a.sin() * d), 0.9, if i % 2 != 0 { GAS } else { GAS2 }, 3.0, (k as f32 * PI).sin());
                }
                fx.glow(out, v(x, y + 6.0, z), 4.0, GAS, 1.6, 1.0);
            }
        }
    }
    if let Some((wx, wz)) = s.wreck {
        fx.line(out, v(x, y + 3.0, z), v(wx, -5.0, wz), 0.35, ORE, 2.5, 0.7 + 0.3 * (t * 20.0).sin());
        fx.glow(out, v(wx, -5.0, wz), 3.0, ORE, 1.5, 1.0);
    }
    if s.queue.as_ref().is_some_and(|q| !q.is_empty()) {
        let sweep = (time * 3.0).sin() * def.u.radius * 0.6;
        for side in [-0.45, 0.45] {
            fx.line(out, v(x + sweep, y + 4.0, z + side * def.u.radius), v(x + sweep * 0.6, y - 1.0, z), 0.25, look.mark, 3.0, 0.8);
        }
        fx.glow(out, v(x + sweep * 0.6, y - 1.0, z), 3.0, look.mark, 2.5, 1.0);
    }
    if health < 0.5 && !stage.paused && fx.rand.next() < dt as f32 * 8.0 {
        let pos = [x as f32 + fx.rand.range(-0.6, 0.6) * radius, y as f32 + fx.rand.range(0.0, 4.0), z as f32 + fx.rand.range(-0.6, 0.6) * radius];
        let vy = fx.rand.range(2.0, 6.0);
        let life = fx.rand.range(0.5, 1.1);
        fx.particle(Particle { pos, vel: [0.0, vy, 0.0], size: 1.4, grow: 3.0, life, color: [1.0, 0.3, 0.05], k: 1.6, kind: 4, ..PARTICLE });
    }
    let _ = view;
}

fn draw_shots(stage: &Stage, fx: &mut Fx, renderer: &mut Renderer, alpha: f64, dt: f64, time: f64) {
    let (fx0, fz0, fr) = fx.focus;
    let shots = &stage.sim.shots;
    let thin = shots.len() > 1500;
    let _ = time;
    let dt = dt as f32;
    for q in shots {
        if (q.x as f32 - fx0).abs() > fr || (q.z as f32 - fz0).abs() > fr {
            continue;
        }
        let w = &q.w;
        let vis = &w.visual;
        let p = v(q.px + (q.x - q.px) * alpha, q.py + (q.y - q.py) * alpha, q.pz + (q.z - q.pz) * alpha);
        let vel = v(q.vx, q.vy, q.vz);
        let back = |k: f32| [p[0] - vel[0] * k, p[1] - vel[1] * k, p[2] - vel[2] * k];
        let speed = if w.speed != 0.0 { w.speed as f32 } else { 1.0 };
        let out = &mut renderer.sprites;
        match w.kind {
            WeaponType::Missile => {
                let k = q.age.min(0.22) as f32;
                let trail = vis.trail.unwrap_or(vis.color);
                fx.line(out, p, back(k), vis.width, trail, 2.2, 0.8);
                fx.glow(out, p, vis.width * 4.5, vis.color, vis.glow, 1.0);
                if !stage.paused && !thin && fx.rand.next() < dt * 30.0 {
                    fx.particle(Particle { pos: p, size: vis.width, grow: vis.width * 2.0, life: 0.55, color: trail, k: 0.8, ..PARTICLE });
                }
            }
            WeaponType::Plasma => {
                let k = vis.length / speed;
                fx.orb(out, p, vis.width * 2.2, vis.color, vis.glow * 0.8, 1.0);
                fx.line(out, p, back(k * 2.5), vis.width, vis.color, 1.2, 0.5);
                if vis.width > 1.5 {
                    fx.glow(out, p, vis.width * 4.5, vis.color, 0.7, 1.0);
                    if !stage.paused && fx.rand.next() < dt * 20.0 {
                        let vel = [fx.rand.range(-6.0, 6.0), fx.rand.range(-6.0, 6.0), fx.rand.range(-6.0, 6.0)];
                        fx.particle(Particle { pos: p, vel, size: 0.5, life: 0.4, color: vis.color, k: 2.0, ..PARTICLE });
                    }
                }
            }
            WeaponType::Bomb => {
                if w.damage_type == crate::data::DamageType::Plasma {
                    fx.orb(out, p, vis.width * 2.4, vis.color, vis.glow, 1.0);
                    fx.glow(out, p, vis.width * 5.0, vis.color, 0.6, 1.0);
                } else {
                    let tail = back(0.02);
                    fx.line(out, p, tail, vis.width * 0.7, [0.35, 0.32, 0.3], 1.3, 1.0);
                    fx.glow(out, tail, vis.width * 2.0, vis.color, 1.8, 1.0);
                }
            }
            kind => {
                // laser bolts are long clean lines; bullets are short hot tracers
                fx.line(out, p, back(vis.length / speed), vis.width, vis.color, vis.glow, 1.0);
                if kind == WeaponType::Pulse && !thin {
                    fx.glow(out, p, vis.width * 3.0, vis.color, 0.9, 1.0);
                }
                if kind == WeaponType::Bullet {
                    fx.glow(out, p, vis.width * 2.0, [1.0, 0.9, 0.7], 2.0, 1.0);
                }
            }
        }
    }
}

fn draw_beams(stage: &Stage, seen: &[Seen], fx: &mut Fx, renderer: &mut Renderer, dt: f64, time: f64) {
    let t = time as f32;
    for b in &stage.sim.beams {
        let (Some(&si), Some(&ti)) = (stage.sim.index.get(&b.ship), stage.sim.index.get(&b.target)) else { continue };
        let (s, target) = (&stage.sim.ships[si], &stage.sim.ships[ti]);
        let (from, to) = (seen[si], seen[ti]);
        let vis = &b.w.visual;
        let (sn, c) = s.heading.sin_cos();
        let a = v(from.x + c * b.at[0] - sn * b.at[2], from.y + b.at[1], from.z + sn * b.at[0] + c * b.at[2]);
        let env = (b.time * 7.0).min((b.w.duration - b.time) * 4.0).min(1.0) as f32;
        let wob = 1.0 + (t * 60.0).sin() * 0.12;
        let r = target.def.u.radius * 0.25;
        let end = v(to.x + (time * 9.0 + b.ship as f64).sin() * r, to.y, to.z + (time * 7.0).cos() * r);
        let out = &mut renderer.sprites;
        fx.line(out, a, end, vis.width * wob * env, vis.color, vis.glow, 1.0);
        fx.line(out, a, end, vis.width * 3.0 * env, vis.color, 0.35, 1.0);
        fx.glow(out, a, vis.width * 4.0 * env, vis.color, vis.glow, 1.0);
        fx.glow(out, end, vis.impact * 2.0 * env * wob, vis.color, vis.glow, 1.0);
        if !stage.paused && fx.rand.next() < dt as f32 * 30.0 {
            let vel = [fx.rand.range(-16.0, 16.0), fx.rand.range(-6.0, 12.0), fx.rand.range(-16.0, 16.0)];
            fx.particle(Particle { pos: end, vel, size: 0.14, life: 0.35, color: vis.color, k: 4.0, kind: 1, ..PARTICLE });
        }
    }
}

fn draw_markers(stage: &mut Stage, fx: &Fx, renderer: &mut Renderer, dt: f64) {
    stage.markers.retain_mut(|m| {
        m.age += dt as f32;
        m.age <= 0.8
    });
    for m in stage.markers.iter() {
        let target = stage.sim.get(m.target).map(|i| &stage.sim.ships[i]);
        let k = 1.0 - m.age / 0.8;
        let (x, y, z, r) = target.map_or((m.x, 0.0, m.z, 3.0), |t| (t.x, t.y, t.z, t.def.u.radius as f32 * 1.6));
        fx.ring(&mut renderer.sprites, v(x, y, z), r + k * 6.0, m.color, 2.0, k);
    }
}

/// wrecks, barriers, lingering fields and incoming strikes
fn draw_hazards(stage: &Stage, fx: &mut Fx, renderer: &mut Renderer, time: f64) {
    let sim = &*stage.sim;
    let t = time as f32;
    if let Some(debris) = renderer.mesh("debris") {
        let (fx0, fz0, fr) = fx.focus;
        for (i, w) in sim.wrecks.iter().enumerate() {
            if (w.x as f32 - fx0).abs() > fr || (w.z as f32 - fz0).abs() > fr {
                continue;
            }
            for k in 0..2 {
                let a = (w.x * 3.0 + w.z + k as f64 * 2.4 + i as f64) as f32;
                let d = (1 + k) as f32;
                write_instance(&mut renderer.meshes[debris], [w.x as f32 + a.cos() * d, -5.0 - k as f32, w.z as f32 + a.sin() * d], a + t * 0.2, 0.0, a * 2.0 + t * 0.15, 0.55 + k as f32 * 0.3, [0.09, 0.08, 0.08], 0.6, ORE, 0.6);
            }
        }
    }
    let out = &mut renderer.sprites;
    for w in &sim.walls {
        let color = stage.looks[w.p].mark;
        for y in [-1.0, 3.0, 7.0] {
            fx.line(out, v(w.ax, y, w.az), v(w.bx, y, w.bz), 0.3, color, 1.6, 0.45 + 0.2 * (t * 5.0 + y as f32).sin());
        }
    }
    for f in &sim.fields {
        let color = stage.looks[f.p].mark;
        let fade = f.time.min(1.0) as f32;
        let radius = f.radius as f32;
        fx.ring(out, v(f.x, -2.0, f.z), radius, color, 2.2, 0.85 * fade);
        if f.kind != FieldKind::Dome {
            fx.ring(out, v(f.x, -2.0, f.z), (f.radius * (0.3 + 0.7 * ((time * 0.8) % 1.0))) as f32, [1.0, 0.45, 0.3], 1.6, 0.4 * fade);
            continue;
        }
        for k in [0.45f64, 0.75, 0.93] {
            fx.ring(out, v(f.x, f.radius * k * 0.8, f.z), radius * (1.0 - k * k).sqrt() as f32, color, 1.4, 0.45 * fade);
        }
        for i in 0..12 {
            let a = (i as f64 / 12.0) * std::f64::consts::PI * 2.0 + time * 0.3;
            let (ca, sa) = (a.cos() * f.radius, a.sin() * f.radius);
            fx.line(out, v(f.x + ca, -2.0, f.z + sa), v(f.x + ca * 0.55, f.radius * 0.66, f.z + sa * 0.55), 0.25, color, 1.4, 0.35 * fade);
        }
    }
    for z in &sim.zones {
        let color = if z.damage_type == crate::data::DamageType::Ion { [0.75, 0.2, 1.0] } else { [1.0, 0.25, 0.7] };
        fx.glow(out, v(z.x, -1.0, z.z), (z.radius * 1.2) as f32, color, 0.9, (z.time * 0.3).min(0.5) as f32);
    }
    for w in &sim.warps {
        // the tunnel opens: a closing ring and a streak that reaches in from behind
        let near = (1.0 - w.time / WARP_DELAY) as f32;
        let h = sim.facing(w.p);
        let (bx, bz) = (h.cos(), h.sin());
        let r = sim.base[w.ty].unit.radius as f32;
        fx.ring(out, v(w.x, 0.0, w.z), r * (3.0 - 2.0 * near) + 2.0, [0.45, 0.75, 1.0], 2.0, 0.5 + near * 0.4);
        let tail = 500.0 * (1.0 - near as f64) + 30.0;
        fx.line(out, v(w.x - bx * tail, 0.0, w.z - bz * tail), v(w.x - bx * tail * 0.1, 0.0, w.z - bz * tail * 0.1), 0.3 + near * near * 4.0, [0.6, 0.85, 1.0], 3.0, 0.25 + near * 0.6);
    }
    for s in &sim.strikes {
        let near = (1.0 - s.time / STRIKE_DELAY) as f32;
        let r = STRIKE_RADIUS as f32;
        fx.ring(out, v(s.x, 0.0, s.z), r, [1.0, 0.35, 0.2], 2.5, 0.9);
        fx.ring(out, v(s.x, 0.0, s.z), r * (1.0 - near) + 2.0, [1.0, 0.8, 0.4], 2.5, 0.9);
        fx.line(out, v(s.x, 500.0, s.z), v(s.x, 0.0, s.z), 0.4 + near * near * 6.0, [1.0, 0.8, 0.5], 3.0, 0.3 + near * 0.7);
    }
}

/// rally point, strike reticle and the ghost of a structure being placed
fn draw_build_aids(stage: &mut Stage, cache: &mut ModelCache, view: &View, fx: &Fx, renderer: &mut Renderer, time: f64) {
    if !stage.started {
        return;
    }
    let t = time as f32;
    let me = stage.me;
    let yard = stage.selected.iter().filter_map(|&id| stage.sim.get(id)).find(|&i| stage.sim.ships[i].p == me && stage.sim.ships[i].queue.is_some());
    if let Some(i) = yard {
        let y = &stage.sim.ships[i];
        if let Some((rx, rz)) = y.rally {
            fx.ring(&mut renderer.sprites, v(rx, 0.0, rz), 4.0 + (t * 4.0).sin(), [0.4, 1.0, 0.6], 1.6, 1.0);
            fx.line(&mut renderer.sprites, v(y.x, 0.0, y.z), v(rx, 0.0, rz), 0.25, [0.4, 1.0, 0.6], 0.8, 0.5);
        }
    }
    let pointed = view.ground_at(stage.mouse.0, stage.mouse.1);
    if stage.aiming {
        if let Some((x, z)) = pointed {
            fx.ring(&mut renderer.sprites, v(x, 0.0, z), STRIKE_RADIUS as f32, [1.0, 0.5, 0.2], 2.0, 0.9);
        }
    }
    if let (Some(ty), Some((x, z))) = (stage.warping, pointed) {
        let (x, z, ok) = stage.sim.warp_spot(me, x, z);
        let r = stage.sim.base[ty].unit.radius as f32 + 4.0;
        let color = if ok { [0.4, 0.8, 1.0] } else { [1.0, 0.3, 0.2] };
        fx.ring(&mut renderer.sprites, v(x, 0.0, z), r, color, 2.0, 0.9);
        fx.ring(&mut renderer.sprites, v(x, 0.0, z), r * 0.5, color, 1.0, 0.6);
    }
    let Some(ty) = stage.placing else { return };
    let def = stage.sim.def(me, ty);
    for s in &stage.sim.ships {
        if s.p == me && s.def.structure && s.progress >= 1.0 {
            fx.ring(&mut renderer.sprites, v(s.x, -3.0, s.z), s.def.u.build_range.unwrap_or(0.0) as f32, [0.2, 0.7, 1.0], 0.5, 0.5);
        }
    }
    let Some((gx, gz)) = pointed else { return };
    let at = stage.sim.placement(me, ty, gx, gz);
    let tint = if at.ok { [0.15, 0.9, 0.4] } else { [1.0, 0.15, 0.1] };
    let yaw = stage.sim.facing(me) as f32;
    let (body, head) = cache.structure(renderer, stage.sim, ty, me);
    write_instance(&mut renderer.meshes[body.near], v(at.x, -5.0, at.z), yaw, 0.0, 0.0, 1.0, tint, 0.0, tint, 1.0);
    if let Some(head) = head {
        write_instance(&mut renderer.meshes[head.near], v(at.x, -5.0, at.z), yaw, 0.0, 0.0, 1.0, tint, 0.0, tint, 1.0);
    }
    fx.ring(&mut renderer.sprites, v(at.x, -2.0, at.z), def.u.radius as f32 * 1.3, tint, 2.0, 1.0);
    let reach = def.guns.first().map(|g| g.w.range).or(def.u.aura.map(|a| a.radius)).or(def.u.reach);
    if let Some(reach) = reach {
        fx.ring(&mut renderer.sprites, v(at.x, -2.0, at.z), reach as f32, tint, 0.8, 0.6);
    }
}
