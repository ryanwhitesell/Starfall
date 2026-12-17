//! Procedural meshes (port of meshes.js). Vertex = position, normal, material. Forward is +X, up is +Y.
//! Materials: 0 hull, 1 player accent, 2 engine glow, 3 dark metal, 4 glow trim, 5 glass, 6 rock
//! Every model is built twice: in detail for close views and lean for distant ones.
use crate::dmath::Rng;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::f64::consts::PI;

type V = [f64; 3];

pub struct Mesh {
    pub data: Vec<f32>,
    pub engines: Vec<[f32; 4]>,
}

/// optional settings of a loft
#[derive(Clone, Copy)]
pub struct Loft {
    pub cx: f64,
    pub cy: f64,
    pub cz: f64,
    pub power: f64,
}
pub const L: Loft = Loft { cx: 0.0, cy: 0.0, cz: 0.0, power: 1.0 };

fn sign(v: f64) -> f64 {
    if v > 0.0 {
        1.0
    } else if v < 0.0 {
        -1.0
    } else {
        0.0
    }
}

pub struct Builder {
    pub detail: bool,
    tiny: f64,
    /// sides of a lathe that does not ask for a number
    pub sides: usize,
    pub out: Vec<f32>,
    pub engines: Vec<[f64; 4]>,
}

impl Builder {
    pub fn new(detail: bool, tiny: f64) -> Builder {
        Builder { detail, tiny, sides: 16, out: Vec::new(), engines: Vec::new() }
    }
    pub fn tri(&mut self, a: V, b: V, c: V, mat: f64) {
        let (ux, uy, uz) = (b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        let (vx, vy, vz) = (c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        let (mut nx, mut ny, mut nz) = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        let l = (nx * nx + ny * ny + nz * nz).sqrt();
        if l < 1e-7 {
            return;
        }
        nx /= l;
        ny /= l;
        nz /= l;
        for p in [a, b, c] {
            self.out.extend_from_slice(&[p[0] as f32, p[1] as f32, p[2] as f32, nx as f32, ny as f32, nz as f32, mat as f32]);
        }
    }
    pub fn quad(&mut self, a: V, b: V, c: V, d: V, mat: f64) {
        self.tri(a, b, c, mat);
        self.tri(a, c, d, mat);
    }
    fn lean(&self, n: usize) -> usize {
        if self.detail {
            n
        } else {
            (n >> 1).max(4)
        }
    }

    /// hull lofted through cross-sections [x, halfWidth, halfHeight, yOffset?], tail to nose
    pub fn loft(&mut self, sections: &[&[f64]], sides: usize, mat: f64, o: Loft) {
        let n = self.lean(sides);
        let list: Vec<&[f64]> = if self.detail || sections.len() <= 3 {
            sections.to_vec()
        } else {
            vec![sections[0], sections[sections.len() >> 1], sections[sections.len() - 1]]
        };
        let rings: Vec<Vec<V>> = list
            .iter()
            .map(|s| {
                let (x, w, h, y) = (s[0], s[1], s[2], s.get(3).copied().unwrap_or(0.0));
                (0..n)
                    .map(|i| {
                        let a = ((i as f64 + 0.5) / n as f64) * PI * 2.0;
                        let (sn, c) = a.sin_cos();
                        [o.cx + x, o.cy + y + sign(sn) * sn.abs().powf(o.power) * h, o.cz + sign(c) * c.abs().powf(o.power) * w]
                    })
                    .collect()
            })
            .collect();
        for k in 0..rings.len() - 1 {
            for i in 0..n {
                let j = (i + 1) % n;
                self.quad(rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j], mat);
            }
        }
        for i in 1..n - 1 {
            self.tri(rings[0][0], rings[0][i], rings[0][i + 1], mat);
            let e = &rings[rings.len() - 1];
            self.tri(e[0], e[i + 1], e[i], mat);
        }
    }

    /// flat plate: outline [x, z], extruded in y
    pub fn plate(&mut self, pts: &[[f64; 2]], y: f64, t: f64, mat: f64, dihedral: f64) {
        let mut area = 0.0;
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            area += a[0] * b[1] - b[0] * a[1];
        }
        let mut pts = pts.to_vec();
        if area < 0.0 {
            pts.reverse();
        }
        let at = |p: [f64; 2], dy: f64| [p[0], y + dy + p[1].abs() * dihedral, p[1]];
        for i in 1..pts.len() - 1 {
            self.tri(at(pts[0], t / 2.0), at(pts[i + 1], t / 2.0), at(pts[i], t / 2.0), mat);
            self.tri(at(pts[0], -t / 2.0), at(pts[i], -t / 2.0), at(pts[i + 1], -t / 2.0), mat);
        }
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            self.quad(at(a, -t / 2.0), at(a, t / 2.0), at(b, t / 2.0), at(b, -t / 2.0), mat);
        }
    }
    /// the same plate on both sides
    pub fn wings(&mut self, pts: &[[f64; 2]], y: f64, t: f64, mat: f64, dihedral: f64) {
        self.plate(pts, y, t, mat, dihedral);
        let other: Vec<[f64; 2]> = pts.iter().map(|p| [p[0], -p[1]]).collect();
        self.plate(&other, y, t, mat, dihedral);
    }
    pub fn solid(&mut self, x: f64, y: f64, z: f64, sx: f64, sy: f64, sz: f64, mat: f64) {
        let mut c = [[0.0; 3]; 8];
        let mut i = 0;
        for dx in [-0.5, 0.5] {
            for dy in [-0.5, 0.5] {
                for dz in [-0.5, 0.5] {
                    c[i] = [x + dx * sx, y + dy * sy, z + dz * sz];
                    i += 1;
                }
            }
        }
        self.quad(c[4], c[6], c[7], c[5], mat);
        self.quad(c[0], c[1], c[3], c[2], mat);
        self.quad(c[2], c[3], c[7], c[6], mat);
        self.quad(c[0], c[4], c[5], c[1], mat);
        self.quad(c[1], c[5], c[7], c[3], mat);
        self.quad(c[0], c[2], c[6], c[4], mat);
    }
    /// parts too small to see from afar are left out of the lean model
    pub fn bx(&mut self, x: f64, y: f64, z: f64, sx: f64, sy: f64, sz: f64, mat: f64) {
        if self.detail || sx.max(sy).max(sz) > self.tiny {
            self.solid(x, y, z, sx, sy, sz, mat);
        }
    }
    /// solid of revolution around the vertical axis: profile is [radius, y] from bottom to top
    pub fn lathe_at(&mut self, profile: &[[f64; 2]], mat: f64, x: f64, z: f64, n: usize) {
        let sides = self.lean(n);
        let p = |i: usize, k: usize| {
            let a = (i as f64 / sides as f64) * PI * 2.0;
            [x + a.cos() * profile[k][0], profile[k][1], z + a.sin() * profile[k][0]]
        };
        let last = profile.len() - 1;
        for i in 0..sides {
            for k in 0..last {
                self.quad(p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k), mat);
            }
            self.tri([x, profile[last][1], z], p(i + 1, last), p(i, last), mat);
            self.tri([x, profile[0][1], z], p(i, 0), p(i + 1, 0), mat);
        }
    }
    pub fn lathe(&mut self, profile: &[[f64; 2]], mat: f64) {
        self.lathe_at(profile, mat, 0.0, 0.0, self.sides);
    }
    /// ring of radius R and thickness r, flat (axis y) or upright around the ship (axis x)
    pub fn torus(&mut self, x: f64, y: f64, z: f64, big: f64, r: f64, mat: f64, n: usize, upright: bool) {
        let steps = if self.detail { n } else { (n >> 2).max(6) };
        let tube = if self.detail { 6 } else { 4 };
        let p = |u: usize, v: usize| {
            let a = (u as f64 / steps as f64) * PI * 2.0;
            let b = (v as f64 / tube as f64) * PI * 2.0;
            let ring = big + r * b.cos();
            let h = r * b.sin();
            if upright {
                [x + h, y + ring * a.sin(), z + ring * a.cos()]
            } else {
                [x + ring * a.cos(), y + h, z + ring * a.sin()]
            }
        };
        for u in 0..steps {
            for v in 0..tube {
                if upright {
                    self.quad(p(u, v), p(u + 1, v), p(u + 1, v + 1), p(u, v + 1), mat);
                } else {
                    self.quad(p(u, v), p(u, v + 1), p(u + 1, v + 1), p(u + 1, v), mat);
                }
            }
        }
    }
    /// engine nozzle: dark shell with a glowing disc at the back
    pub fn nozzle(&mut self, x: f64, y: f64, z: f64, r: f64, len: f64) {
        self.engines.push([x, y, z, r]);
        if !self.detail {
            self.solid(x + len / 2.0, y, z, len, r * 1.6, r * 1.6, 3.0);
            self.solid(x - 0.02, y, z, 0.05, r * 1.3, r * 1.3, 2.0);
            return;
        }
        let o = Loft { cx: x, cy: y, cz: z, power: 1.0 };
        self.loft(&[&[0.0, r, r], &[len * 0.3, r * 1.08, r * 1.08], &[len, r * 0.75, r * 0.75]], 10, 3.0, o);
        self.loft(&[&[-0.06, r * 0.72, r * 0.72], &[0.04, r * 0.72, r * 0.72]], 10, 2.0, o);
    }
    pub fn turret(&mut self, x: f64, y: f64, z: f64, s: f64, barrels: usize) {
        if !self.detail {
            self.solid(x, y, z, s * 1.1, s * 0.5, s * 1.1, 3.0);
            return;
        }
        self.loft(&[&[-0.55 * s, 0.6 * s, 0.24 * s], &[0.45 * s, 0.45 * s, 0.24 * s]], 8, 3.0, Loft { cx: x, cy: y, cz: z, power: 1.0 });
        for i in 0..barrels {
            let k = (i as f64 - (barrels as f64 - 1.0) / 2.0) * 0.42 * s;
            self.solid(x + 0.95 * s, y + 0.05 * s, z + k, 1.3 * s, 0.13 * s, 0.13 * s, 3.0);
        }
        self.solid(x - 0.1 * s, y + 0.3 * s, z, 0.4 * s, 0.14 * s, 0.4 * s, 1.0);
    }
    /// thin spike from a to b
    pub fn spike(&mut self, a: V, b: V, r: f64, mat: f64) {
        let base = [[a[0] + r, a[1], a[2]], [a[0], a[1] + r, a[2]], [a[0] - r, a[1], a[2]], [a[0], a[1] - r * 0.4, a[2] - r]];
        let mid: V = std::array::from_fn(|k| base.iter().fold(0.0, |v, p| v + p[k] / 4.0));
        for i in 0..4 {
            let (mut p, mut q) = (base[i], base[(i + 1) % 4]);
            let (ux, uy, uz) = (q[0] - p[0], q[1] - p[1], q[2] - p[2]);
            let (vx, vy, vz) = (b[0] - p[0], b[1] - p[1], b[2] - p[2]);
            if (uy * vz - uz * vy) * (p[0] - mid[0]) + (uz * vx - ux * vz) * (p[1] - mid[1]) + (ux * vy - uy * vx) * (p[2] - mid[2]) < 0.0 {
                std::mem::swap(&mut p, &mut q);
            }
            self.tri(p, q, b, mat);
        }
    }
    /// surface clutter: small raised boxes scattered over a rectangle
    pub fn greeble(&mut self, seed: f64, x0: f64, x1: f64, z0: f64, z1: f64, y: f64, count: usize, size: f64) {
        if !self.detail {
            return;
        }
        let mut r = Rng::new(seed);
        for _ in 0..count {
            let x = x0 + r.next() * (x1 - x0);
            let z = z0 + r.next() * (z1 - z0);
            let w = size * (0.4 + r.next());
            let h = size * (0.2 + r.next() * 0.6);
            let d = size * (0.3 + r.next() * 0.8);
            let mat = if r.next() < 0.6 { 3.0 } else if r.next() < 0.85 { 0.0 } else { 1.0 };
            self.solid(x, y + h / 2.0, z, w, h, d, mat);
        }
    }
    pub fn antenna(&mut self, x: f64, y: f64, z: f64, h: f64) {
        if self.detail {
            self.solid(x, y + h / 2.0, z, 0.08, h, 0.08, 3.0);
            self.solid(x, y + h, z, 0.2, 0.12, 0.2, 4.0);
        }
    }
    pub fn done(self) -> Mesh {
        Mesh { engines: self.engines.iter().map(|e| e.map(|v| v as f32)).collect(), data: self.out }
    }
}

// ------------------------------------------------------------ shared models
// Every shape is written once, in src/meshes.js and src/structures.js. tools/export_models.py
// records what they draw into models.json, and this replays it with the same builder.
#[derive(serde::Deserialize)]
pub struct StructureModel {
    pub scale: f32,
    pub ops: Vec<Value>,
}
#[derive(serde::Deserialize)]
pub struct Models {
    pub ships: HashMap<String, Vec<Value>>,
    pub structures: HashMap<String, StructureModel>,
    #[serde(default)]
    pub parts: HashMap<String, Vec<Value>>,
}
pub fn models() -> &'static Models {
    static MODELS: OnceLock<Models> = OnceLock::new();
    MODELS.get_or_init(|| serde_json::from_str(include_str!("../models.json")).expect("models.json is broken: run tools/export_models.py"))
}
pub fn ship_names() -> Vec<&'static str> {
    let mut names: Vec<&str> = models().ships.keys().map(String::as_str).collect();
    names.sort_unstable();
    names
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}
fn point(v: &Value) -> V {
    [f(&v[0]), f(&v[1]), f(&v[2])]
}
fn pairs(v: &Value) -> Vec<[f64; 2]> {
    v.as_array().map_or_else(Vec::new, |a| a.iter().map(|p| [f(&p[0]), f(&p[1])]).collect())
}
fn rows(v: &Value) -> Vec<Vec<f64>> {
    v.as_array().map_or_else(Vec::new, |a| a.iter().map(|r| r.as_array().map_or_else(Vec::new, |r| r.iter().map(f).collect())).collect())
}

impl Builder {
    pub fn replay(&mut self, ops: &[Value]) {
        for op in ops {
            let a = |i: usize| f(&op[i]);
            match op[0].as_str().unwrap_or("") {
                "tri" => self.tri(point(&op[1]), point(&op[2]), point(&op[3]), a(4)),
                "quad" => self.quad(point(&op[1]), point(&op[2]), point(&op[3]), point(&op[4]), a(5)),
                "loft" => {
                    let list = rows(&op[1]);
                    let sections: Vec<&[f64]> = list.iter().map(Vec::as_slice).collect();
                    self.loft(&sections, a(2) as usize, a(3), Loft { cx: a(4), cy: a(5), cz: a(6), power: a(7) });
                }
                "armor" => self.armor(&rows(&op[1]), a(2), a(3), a(4), a(5)),
                "plate" => self.plate(&pairs(&op[1]), a(2), a(3), a(4), a(5)),
                "wings" => self.wings(&pairs(&op[1]), a(2), a(3), a(4), a(5)),
                "blade" => self.blade(&pairs(&op[1]), a(2), a(3), a(4), a(5)),
                "blades" => self.blades(&pairs(&op[1]), a(2), a(3), a(4), a(5)),
                "fin" => self.fin(&pairs(&op[1]), a(2), a(3), a(4), a(5)),
                "box" => self.bx(a(1), a(2), a(3), a(4), a(5), a(6), a(7)),
                "lathe" => self.lathe_at(&pairs(&op[1]), a(2), a(3), a(4), a(5) as usize),
                "torus" => self.torus(a(1), a(2), a(3), a(4), a(5), a(6), a(7) as usize, a(8) != 0.0),
                "nozzle" => self.nozzle(a(1), a(2), a(3), a(4), a(5)),
                "turret" => self.turret(a(1), a(2), a(3), a(4), a(5) as usize),
                "gun" => self.gun(a(1), a(2), a(3), a(4), a(5)),
                "spike" => self.spike(point(&op[1]), point(&op[2]), a(3), a(4)),
                "greeble" => self.greeble(a(1), a(2), a(3), a(4), a(5), a(6), a(7) as usize, a(8)),
                "antenna" => self.antenna(a(1), a(2), a(3), a(4)),
                "fine" => {
                    if self.detail {
                        self.replay(op[1].as_array().map_or(&[], |v| v.as_slice()));
                    }
                }
                other => debug_assert!(false, "unknown model instruction {other}"),
            }
        }
    }

    /// faceted armour: sections [x, halfWidth, top, bottom, y], tail to nose, with a sharp side edge
    pub fn armor(&mut self, sections: &[Vec<f64>], mat: f64, cx: f64, cy: f64, cz: f64) {
        let list: Vec<&Vec<f64>> = if self.detail || sections.len() <= 3 {
            sections.iter().collect()
        } else {
            vec![&sections[0], &sections[sections.len() >> 1], &sections[sections.len() - 1]]
        };
        let rings: Vec<[V; 8]> = list
            .iter()
            .map(|s| {
                let (x, w, up, down, y) = (cx + s[0], s[1], s[2], s[3], cy + s.get(4).copied().unwrap_or(0.0));
                let mut ring = [
                    [x, y + up, cz + w * 0.22], [x, y + up * 0.42, cz + w * 0.7], [x, y, cz + w], [x, y - down, cz + w * 0.5],
                    [x, y - down, cz - w * 0.5], [x, y, cz - w], [x, y + up * 0.42, cz - w * 0.7], [x, y + up, cz - w * 0.22],
                ];
                ring.reverse();
                ring
            })
            .collect();
        for k in 0..rings.len() - 1 {
            for i in 0..8 {
                let j = (i + 1) % 8;
                self.quad(rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j], mat);
            }
        }
        for i in 1..7 {
            self.tri(rings[0][0], rings[0][i], rings[0][i + 1], mat);
            let e = rings[rings.len() - 1];
            self.tri(e[0], e[i + 1], e[i], mat);
        }
    }

    /// a plate ground to a sharp edge all round, thickest in the middle
    pub fn blade(&mut self, pts: &[[f64; 2]], y: f64, t: f64, mat: f64, dihedral: f64) {
        let mut area = 0.0;
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            area += a[0] * b[1] - b[0] * a[1];
        }
        let mut pts = pts.to_vec();
        if area < 0.0 {
            pts.reverse();
        }
        let n = pts.len() as f64;
        let mx = pts.iter().fold(0.0, |v, p| v + p[0]) / n;
        let mz = pts.iter().fold(0.0, |v, p| v + p[1]) / n;
        let at = |p: [f64; 2], dy: f64| [p[0], y + dy + p[1].abs() * dihedral, p[1]];
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            self.tri(at([mx, mz], t / 2.0), at(b, 0.0), at(a, 0.0), mat);
            self.tri(at([mx, mz], -t / 2.0), at(a, 0.0), at(b, 0.0), mat);
        }
    }
    pub fn blades(&mut self, pts: &[[f64; 2]], y: f64, t: f64, mat: f64, dihedral: f64) {
        self.blade(pts, y, t, mat, dihedral);
        let other: Vec<[f64; 2]> = pts.iter().map(|p| [p[0], -p[1]]).collect();
        self.blade(&other, y, t, mat, dihedral);
    }
    /// an upright blade: outline [x, y], standing at z and leaning outwards as it rises
    pub fn fin(&mut self, pts: &[[f64; 2]], z: f64, t: f64, mat: f64, lean: f64) {
        let mut area = 0.0;
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            area += a[0] * b[1] - b[0] * a[1];
        }
        let mut pts = pts.to_vec();
        if area < 0.0 {
            pts.reverse();
        }
        let n = pts.len() as f64;
        let mx = pts.iter().fold(0.0, |v, p| v + p[0]) / n;
        let my = pts.iter().fold(0.0, |v, p| v + p[1]) / n;
        let at = |p: [f64; 2], dz: f64| [p[0], p[1], z + p[1] * lean + dz];
        for i in 0..pts.len() {
            let (a, b) = (pts[i], pts[(i + 1) % pts.len()]);
            self.tri(at([mx, my], t / 2.0), at(a, 0.0), at(b, 0.0), mat);
            self.tri(at([mx, my], -t / 2.0), at(b, 0.0), at(a, 0.0), mat);
        }
    }
    /// a long barrel with a muzzle brake and a hot tip; (x, y, z) is the muzzle
    pub fn gun(&mut self, x: f64, y: f64, z: f64, len: f64, r: f64) {
        self.bx(x - len * 0.55, y, z, len * 0.9, r * 1.1, r * 1.1, 3.0);
        self.bx(x - len * 0.85, y, z, len * 0.3, r * 2.2, r * 2.0, 3.0);
        self.bx(x - len * 0.09, y, z, len * 0.14, r * 1.8, r * 1.8, 3.0);
        self.bx(x, y, z, len * 0.04, r * 0.8, r * 0.8, 4.0);
    }

    /// draw something, then move every point of it through `map` (normals are worked out again)
    pub fn shaped(&mut self, map: &dyn Fn(V) -> V, grow: f64, draw: impl FnOnce(&mut Builder)) {
        let (from, engines) = (self.out.len(), self.engines.len());
        draw(self);
        for tri in self.out[from..].chunks_mut(21) {
            let p = [0, 7, 14].map(|o| map([tri[o] as f64, tri[o + 1] as f64, tri[o + 2] as f64]));
            let [a, b, c] = p;
            let (ux, uy, uz) = (b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            let (vx, vy, vz) = (c[0] - a[0], c[1] - a[1], c[2] - a[2]);
            let (nx, ny, nz) = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            let l = (nx * nx + ny * ny + nz * nz).sqrt();
            // a squashed-flat triangle has no direction of its own: let it face up rather than carry nothing
            let (nx, ny, nz) = if l < 1e-9 { (0.0, 1.0, 0.0) } else { (nx / l, ny / l, nz / l) };
            for k in 0..3 {
                let v = &mut tri[k * 7..k * 7 + 6];
                v.copy_from_slice(&[p[k][0] as f32, p[k][1] as f32, p[k][2] as f32, nx as f32, ny as f32, nz as f32]);
            }
        }
        for e in &mut self.engines[engines..] {
            let p = map([e[0], e[1], e[2]]);
            (e[0], e[1], e[2]) = (p[0], p[1], p[2]);
            e[3] *= grow;
        }
    }

    /// draw something, then stretch what was drawn
    pub fn stretched(&mut self, sx: f64, sy: f64, sz: f64, dy: f64, draw: impl FnOnce(&mut Builder)) {
        let (from, engines) = (self.out.len(), self.engines.len());
        draw(self);
        for v in self.out[from..].chunks_mut(7) {
            v[0] = (v[0] as f64 * sx) as f32;
            v[1] = (v[1] as f64 * sy + dy) as f32;
            v[2] = (v[2] as f64 * sz) as f32;
            let (nx, ny, nz) = (v[3] as f64 / sx, v[4] as f64 / sy, v[5] as f64 / sz);
            let l = (nx * nx + ny * ny + nz * nz).sqrt();
            let l = if l == 0.0 { 1.0 } else { l };
            v[3] = (nx / l) as f32;
            v[4] = (ny / l) as f32;
            v[5] = (nz / l) as f32;
        }
        for e in &mut self.engines[engines..] {
            e[0] *= sx;
            e[1] = e[1] * sy + dy;
            e[2] *= sz;
            e[3] *= sy.min(sz);
        }
    }
}

pub const KIT_MODELS: [&str; 3] = ["kit1", "kit2", "kit3"];

pub fn build_ship(name: &str, detail: bool, radius: f64) -> Mesh {
    let mut m = Builder::new(detail, radius * 0.16);
    if let Some(ops) = models().ships.get(name) {
        m.replay(ops);
    }
    m.done()
}

/// lumpy rock, radius 1
pub fn rock(seed: f64, depth: u32) -> Mesh {
    let mut rnd = Rng::new(seed);
    let mut m = Builder::new(true, 0.0);
    let t = (1.0 + 5f64.sqrt()) / 2.0;
    let base: [V; 12] = [[-1.0, t, 0.0], [1.0, t, 0.0], [-1.0, -t, 0.0], [1.0, -t, 0.0], [0.0, -1.0, t], [0.0, 1.0, t], [0.0, -1.0, -t], [0.0, 1.0, -t], [t, 0.0, -1.0], [t, 0.0, 1.0], [-t, 0.0, -1.0], [-t, 0.0, 1.0]];
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    let bumps: Vec<(V, f64, f64)> = (0..11)
        .map(|_| {
            let d = [rnd.next() - 0.5, rnd.next() - 0.5, rnd.next() - 0.5];
            let a = rnd.next() * 0.95 - 0.38;
            let k = 3.0 + rnd.next() * 6.0;
            (d, a, k)
        })
        .collect();
    let mut cache: HashMap<String, V> = HashMap::new();
    let squash = [1.0 + rnd.next() * 0.35, 0.7 + rnd.next() * 0.3, 1.0];
    let length = |p: V| (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]).sqrt();
    let mut shape = |p: V, rnd: &mut Rng| -> V {
        let l = length(p);
        let n = p.map(|v| v / l);
        let key = format!("{:.4},{:.4},{:.4}", n[0], n[1], n[2]);
        if let Some(v) = cache.get(&key) {
            return *v;
        }
        let mut r = 1.0;
        for &(d, a, k) in &bumps {
            let mut bl = length(d);
            if bl == 0.0 {
                bl = 1.0;
            }
            r += a * (((n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / bl).max(0.0)).powf(k);
        }
        r *= 0.9 + rnd.next() * 0.2;
        let v = [n[0] * r * squash[0], n[1] * r * squash[1], n[2] * r * squash[2]];
        cache.insert(key, v);
        v
    };
    let unit = |p: V| {
        let l = length(p);
        p.map(|v| (v / l) * 1.902)
    };
    let mid = |p: V, q: V| unit([(p[0] + q[0]) / 2.0, (p[1] + q[1]) / 2.0, (p[2] + q[2]) / 2.0]);
    let mut stack: Vec<(V, V, V, u32)> = faces.iter().rev().map(|&[a, b, c]| (base[a], base[b], base[c], depth)).collect();
    while let Some((a, b, c, d)) = stack.pop() {
        if d == 0 {
            let (sa, sb, sc) = (shape(a, &mut rnd), shape(b, &mut rnd), shape(c, &mut rnd));
            m.tri(sa, sb, sc, 6.0);
            continue;
        }
        let (ab, bc, ca) = (mid(a, b), mid(b, c), mid(c, a));
        // pushed in reverse so they are visited in order
        stack.push((ab, bc, ca, d - 1));
        stack.push((ca, bc, c, d - 1));
        stack.push((ab, b, bc, d - 1));
        stack.push((a, ab, ca, d - 1));
    }
    m.done()
}

/// unit sphere for shield ripples (positions only)
pub fn sphere() -> Vec<f32> {
    const U: usize = 20;
    const VN: usize = 12;
    let p = |u: usize, v: usize| {
        let a = (u as f64 / U as f64) * PI * 2.0;
        let b = (v as f64 / VN as f64) * PI;
        [(b.sin() * a.cos()) as f32, b.cos() as f32, (b.sin() * a.sin()) as f32]
    };
    let mut out = Vec::new();
    for u in 0..U {
        for v in 0..VN {
            for q in [p(u, v), p(u + 1, v), p(u + 1, v + 1), p(u, v), p(u + 1, v + 1), p(u, v + 1)] {
                out.extend_from_slice(&q);
            }
        }
    }
    out
}
