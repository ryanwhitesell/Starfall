//! In-game editors: weapons, ships, maps and the galaxy with its conquest mode (port of editors.js).
use crate::meshes;
use crate::data::*;
use crate::game::Match;
use crate::menu::{all_maps, arrange, panel, sort_bar, sort_mode, title, wide_button, AppAction, Screen, SortRow};
use crate::meshes::{Builder, Mesh};
use crate::render::Renderer;
use crate::scene::{Camera, PLAYER_COLORS};
use crate::sim::{Custom, Mode, PlayerSetup, Setup};
use crate::store::Store;
use egui::{pos2, vec2, Align2, Color32, FontId, Rect, RichText, Sense, Stroke};
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use std::rc::Rc;

// ---------------------------------------------------------------- cleaning
/// keeps a number in range; anything unreadable becomes the low end
fn num(v: f64, lo: f64, hi: f64) -> f64 {
    if v.is_finite() {
        v.clamp(lo, hi)
    } else {
        lo
    }
}
pub fn clean_text(text: &str) -> String {
    text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect::<String>().trim().chars().take(160).collect()
}
fn word(v: &str, fallback: &str) -> String {
    let t: String = clean_text(v).chars().take(24).collect();
    if t.is_empty() {
        fallback.into()
    } else {
        t
    }
}
fn one_of(v: &str, list: &[&str]) -> String {
    if list.contains(&v) { v } else { list[0] }.to_string()
}
fn new_id(prefix: &str) -> String {
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("{prefix}_{:x}", (n / 1000) as u64)
}
fn safe_id(id: &str, prefix: &str) -> bool {
    id.strip_prefix(prefix).and_then(|r| r.strip_prefix('_')).is_some_and(|r| (3..=24).contains(&r.len()) && r.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
}

const WEAPON_TYPES: [(WeaponType, &str); 6] = [(WeaponType::Pulse, "pulse"), (WeaponType::Plasma, "plasma"), (WeaponType::Bullet, "bullet"), (WeaponType::Beam, "beam"), (WeaponType::Missile, "missile"), (WeaponType::Bomb, "bomb")];
const DAMAGE_TYPES: [(DamageType, &str); 5] = [(DamageType::Thermal, "thermal"), (DamageType::Plasma, "plasma"), (DamageType::Kinetic, "kinetic"), (DamageType::Explosive, "explosive"), (DamageType::Ion, "ion")];

/// content that came from a file, another player or an old version is rebuilt field by field
pub fn clean_weapon(w: &Weapon) -> Weapon {
    let kind = w.kind;
    let v = &w.visual;
    let color = |c: [f32; 3]| c.map(|x| num(x as f64, 0.0, 1.0) as f32);
    let shots = kind != WeaponType::Beam;
    let effects = Effects {
        burn: if w.effects.burn != 0.0 { 6.0 } else { 0.0 },
        slow: if w.effects.slow != 0.0 { 0.45 } else { 0.0 },
        armor_shred: if w.effects.armor_shred != 0.0 { 0.3 } else { 0.0 },
        jam: if w.effects.jam != 0.0 { 0.8 } else { 0.0 },
        drain: if w.effects.drain != 0.0 { 1.35 } else { 0.0 },
        pierce: w.effects.pierce,
    };
    Weapon {
        name: word(&w.name, "New weapon"),
        kind,
        damage_type: w.damage_type,
        damage: num(w.damage, 1.0, 400.0),
        cooldown: num(w.cooldown, 0.2, 10.0),
        range: num(w.range, 30.0, 170.0),
        vs: FOCUS[focus_of(&w.vs)].1,
        arc: if w.arc == 0.0 { 3.2 } else { num(w.arc, 0.2, 3.2) },
        speed: if shots { num(w.speed, 30.0, 380.0) } else { 0.0 },
        spread: num(w.spread, 0.0, 0.6),
        burst: num(w.burst, 1.0, 8.0).round(),
        burst_gap: if w.burst_gap == 0.0 { 0.1 } else { num(w.burst_gap, 0.03, 0.5) },
        splash: num(w.splash, 0.0, 18.0),
        tracking: if kind == WeaponType::Missile { num(w.tracking, 0.2, 4.0) } else { 0.0 },
        duration: num(w.duration, 0.3, 3.0),
        effects,
        visual: Visual {
            color: color(v.color),
            trail: (kind == WeaponType::Missile).then(|| color(v.trail.unwrap_or(v.color))),
            glow: num(v.glow as f64, 1.0, 6.0) as f32,
            width: num(v.width as f64, 0.1, 3.5) as f32,
            length: num(v.length as f64, 0.5, 20.0) as f32,
            impact: num(v.impact as f64, 0.5, 12.0) as f32,
            light: 14.0,
        },
        through: w.through && shots,
    }
}

/// what a weapon is best against: multipliers for small, medium, large ships and structures
const FOCUS: [(&str, [f64; 4]); 4] = [("All-round", [1.0, 1.0, 1.0, 1.0]), ("Fighter hunter", [1.45, 1.05, 0.7, 0.6]), ("Capital breaker", [0.55, 0.9, 1.4, 1.0]), ("Siege", [0.45, 0.7, 1.0, 1.8])];
fn focus_of(vs: &[f64; 4]) -> usize {
    FOCUS.iter().position(|f| f.1 == *vs).unwrap_or(0)
}

/// a single number for how strong a weapon is: this sets the price of ships that carry it
pub fn weapon_points(w: &Weapon) -> f64 {
    let shots = if w.kind == WeaponType::Beam || w.burst == 0.0 { 1.0 } else { w.burst };
    let mut p = (w.damage * shots) / w.cooldown;
    p *= (w.range / 70.0).powf(0.7);
    if w.splash != 0.0 && w.kind != WeaponType::Beam {
        p *= 1.0 + w.splash / 9.0;
    }
    if w.kind == WeaponType::Missile {
        p *= 1.15 + w.tracking.min(1.0) * 0.15;
    }
    if w.kind == WeaponType::Beam {
        p *= 1.15;
    }
    if matches!(w.kind, WeaponType::Bullet | WeaponType::Pulse | WeaponType::Plasma) {
        p *= 1.0 - (w.spread * 0.8).min(0.3);
    }
    let e = &w.effects;
    p *= 1.0 + if e.burn != 0.0 { 0.2 } else { 0.0 } + if e.slow != 0.0 { 0.2 } else { 0.0 } + if e.armor_shred != 0.0 { 0.15 } else { 0.0 } + if e.pierce { 0.2 } else { 0.0 }
        + if e.jam != 0.0 { 0.3 } else { 0.0 } + if e.drain != 0.0 { 0.15 } else { 0.0 } + if w.through { 0.25 } else { 0.0 };
    // a gun that can only fire ahead is worth less
    let arc = if w.arc == 0.0 { 3.2 } else { w.arc.min(3.2) };
    p * (0.8 + (0.2 * arc) / 3.2)
}

// ---------------------------------------------------------------- ships
const HULLS: [&str; 15] = ["needle", "blade", "slab", "hexframe", "saucer", "dagger", "hammerhead", "manta", "catamaran", "reaper", "spindle", "wedge", "orb", "twinboom", "barge"];
const WINGS: [&str; 15] = ["swept", "forward", "delta", "ring", "spikes", "sails", "talons", "scythe", "bat", "none", "stub", "xwing", "canard", "fans", "booms"];
const WINGS2: [&str; 15] = ["none", "swept", "forward", "delta", "ring", "spikes", "sails", "talons", "scythe", "bat", "stub", "xwing", "canard", "fans", "booms"];
const TOWERS: [&str; 5] = ["none", "bridge", "spire", "dome", "array"];
const LAYOUTS: [&str; 4] = ["row", "stack", "ring", "banks"];

type Field = fn(&mut Design) -> &mut f64;
/// every size and position setting: group, label, least, most, standard, the value
const SHAPE: [(&str, &str, f64, f64, f64, Field); 23] = [
    ("Dimensions", "Overall size", 0.6, 1.6, 1.0, |d| &mut d.size),
    ("Dimensions", "Length", 0.5, 2.2, 1.0, |d| &mut d.length),
    ("Dimensions", "Width", 0.4, 2.2, 1.0, |d| &mut d.width),
    ("Dimensions", "Height", 0.4, 2.2, 1.0, |d| &mut d.height),
    ("Dimensions", "Nose thickness", 0.3, 2.2, 1.0, |d| &mut d.nose),
    ("Dimensions", "Tail thickness", 0.3, 2.2, 1.0, |d| &mut d.tail),
    ("Wings", "Wing span", 0.4, 2.0, 1.0, |d| &mut d.wing_span),
    ("Wings", "Wing length", 0.4, 2.0, 1.0, |d| &mut d.wing_chord),
    ("Wings", "Wings forward", -1.5, 1.5, 0.0, |d| &mut d.wing_pos),
    ("Wings", "Wings up", -0.8, 0.8, 0.0, |d| &mut d.wing_lift),
    ("Wings", "Sweep back", -0.8, 1.2, 0.0, |d| &mut d.sweep),
    ("Wings", "Tip angle", -0.6, 0.8, 0.0, |d| &mut d.dihedral),
    ("Second wings", "Second wing size", 0.3, 1.4, 0.6, |d| &mut d.wing2_size),
    ("Second wings", "Second wings forward", -1.8, 2.0, 1.2, |d| &mut d.wing2_pos),
    ("Second wings", "Second wings up", -1.0, 1.0, 0.0, |d| &mut d.wing2_lift),
    ("Fittings", "Prow size", 0.5, 1.8, 1.0, |d| &mut d.prow_size),
    ("Fittings", "Fin size", 0.4, 2.0, 1.0, |d| &mut d.fin_size),
    ("Fittings", "Superstructure size", 0.5, 1.8, 1.0, |d| &mut d.tower_size),
    ("Fittings", "Superstructure forward", -1.2, 1.8, 0.0, |d| &mut d.tower_pos),
    ("Side pods", "Pod size", 0.5, 1.8, 1.0, |d| &mut d.pod_size),
    ("Side pods", "Pod distance", 0.7, 1.6, 1.0, |d| &mut d.pod_spread),
    ("Engines", "Engine size", 0.5, 1.8, 1.0, |d| &mut d.engine_size),
    ("Engines", "Engine spacing", 0.4, 1.8, 1.0, |d| &mut d.engine_spread),
];
const GROUPS: [&str; 6] = ["Dimensions", "Wings", "Second wings", "Fittings", "Side pods", "Engines"];
const PROWS: [&str; 6] = ["none", "ram", "mandibles", "lance", "trident", "cannons"];
const FINS: [&str; 5] = ["none", "dorsal", "twin", "crown", "keel"];
pub const PAINTS: [(&str, &str, Option<[f32; 3]>); 7] = [("faction", "Faction colours", None), ("obsidian", "Obsidian", Some([0.022, 0.022, 0.03])), ("blood", "Blood red", Some([0.13, 0.012, 0.016])), ("bone", "Bone", Some([0.34, 0.29, 0.2])), ("steel", "Bare steel", Some([0.2, 0.23, 0.27])), ("venom", "Venom green", Some([0.03, 0.1, 0.035])), ("cobalt", "Cobalt", Some([0.022, 0.05, 0.17]))];
/// special equipment: (flag, label, how much dearer it makes the ship)
const SYSTEMS: [(&str, &str, f64); 6] = [("evade", "Evasive thrusters (dodges missiles)", 0.2), ("mend", "Self-repair", 0.15), ("lurk", "Cloaks while holding still", 0.15), ("lastStand", "Survives one killing blow", 0.25), ("intercept", "First gun shoots down missiles", 0.2), ("explode", "Explodes when destroyed", 0.1)];
const MAX_SYSTEMS: usize = 2;
fn clean_systems(list: &[String]) -> Vec<String> {
    SYSTEMS.iter().filter(|s| list.iter().any(|x| x == s.0)).take(MAX_SYSTEMS).map(|s| s.0.to_string()).collect()
}
const ROLES: [(&str, &str); 5] = [("interceptor", "Fighter"), ("bomber", "Bomber"), ("gunship", "Corvette"), ("frigate", "Frigate"), ("capital", "Capital ship")];

fn clean_design(d: &Design) -> Design {
    let mut out = Design {
        hull: one_of(&d.hull, &HULLS),
        wings: one_of(&d.wings, &WINGS),
        prow: one_of(&d.prow, &PROWS),
        fins: one_of(&d.fins, &FINS),
        paint: one_of(&d.paint, &PAINTS.map(|p| p.0)),
        wings2: one_of(&d.wings2, &WINGS2),
        tower: one_of(&d.tower, &TOWERS),
        engine_layout: one_of(&d.engine_layout, &LAYOUTS),
        engines: d.engines.clamp(1, 8),
        pods: d.pods.min(2),
        turrets: d.turrets.min(3),
        detail: d.detail.min(3),
        spikes: d.spikes.min(3),
        plates: d.plates.min(3),
        trim: d.trim.min(1),
        ..Design::default()
    };
    let mut from = d.clone();
    for (_, _, lo, hi, _, field) in SHAPE {
        *field(&mut out) = num(*field(&mut from), lo, hi);
    }
    out
}

/// where the engines sit: (across, up) in hull units
fn engine_spots(layout: &str, n: usize) -> Vec<(f64, f64)> {
    let rows: [&[f64]; 8] = [&[0.0], &[0.42, -0.42], &[0.0, 0.65, -0.65], &[0.35, -0.35, 1.0, -1.0], &[0.0, 0.45, -0.45, 1.0, -1.0], &[0.28, -0.28, 0.74, -0.74, 1.2, -1.2],
        &[0.0, 0.42, -0.42, 0.84, -0.84, 1.26, -1.26], &[0.2, -0.2, 0.6, -0.6, 1.0, -1.0, 1.4, -1.4]];
    let row = rows[n - 1];
    match layout {
        "stack" => row.iter().map(|&v| (0.0, v * 0.8)).collect(),
        "ring" if n > 1 => (0..n).map(|i| {
            let a = i as f64 / n as f64 * std::f64::consts::TAU + std::f64::consts::FRAC_PI_2;
            (a.cos() * 0.62, a.sin() * 0.62)
        }).collect(),
        "banks" if n > 1 => {
            let top = n.div_ceil(2);
            (0..n).map(|i| {
                let up = i < top;
                let (k, count) = if up { (i, top) } else { (i - top, n - top) };
                ((k as f64 - (count as f64 - 1.0) / 2.0) * 0.6, if up { 0.3 } else { -0.3 })
            }).collect()
        }
        _ => row.iter().map(|&v| (v, 0.0)).collect(),
    }
}

/// the hull of a designed ship, bolted together from parts and scaled to its class
pub fn custom_model(design: &Design, radius: f64, detail: bool) -> Mesh {
    let d = clean_design(design);
    let mut m = Builder::new(detail, radius * 0.16);
    let (l, w, h) = (d.length, d.width, d.height);
    // the whole ship: a thicker or thinner nose and tail, then stretched to its dimensions
    let whole = |p: [f64; 3]| {
        let t = (p[0] / 3.0).clamp(-1.0, 1.0);
        let k = if t > 0.0 { 1.0 + (d.nose - 1.0) * t } else { 1.0 - (d.tail - 1.0) * t };
        [p[0] * l, p[1] * k * h, p[2] * k * w]
    };
    // one part: sized about its own anchor point, then moved; wings also sweep and tilt towards their tips
    let part = |m: &mut Builder, name: String, size: [f64; 3], anchor: [f64; 3], shift: [f64; 3], wing: bool| {
        // "none" has no part of that name, so it draws nothing
        let Some(ops) = meshes::models().parts.get(&name) else { return };
        let map = |p: [f64; 3]| {
            let mut q = [0, 1, 2].map(|i| (p[i] - anchor[i]) * size[i] + anchor[i] + shift[i]);
            if wing {
                let out = (q[2].abs() - 0.4).max(0.0);
                q[0] -= d.sweep * out;
                q[1] += d.dihedral * out;
            }
            whole(q)
        };
        m.shaped(&map, (size[1] * h).min(size[2] * w), |m| m.replay(ops));
    };
    let plain = |m: &mut Builder, name: String| part(m, name, [1.0; 3], [0.0; 3], [0.0; 3], false);
    plain(&mut m, format!("hull_{}", d.hull));
    plain(&mut m, "cockpit".into());
    part(&mut m, format!("wings_{}", d.wings), [d.wing_chord, 1.0, d.wing_span], [-0.6, 0.0, 0.0], [d.wing_pos, d.wing_lift, 0.0], true);
    part(&mut m, format!("wings_{}", d.wings2), [d.wing2_size; 3], [-0.6, 0.0, 0.0], [d.wing2_pos, d.wing2_lift, 0.0], true);
    part(&mut m, format!("prow_{}", d.prow), [d.prow_size; 3], [1.6, 0.0, 0.0], [0.0; 3], false);
    part(&mut m, format!("fins_{}", d.fins), [d.fin_size; 3], [-1.5, 0.3, 0.0], [0.0; 3], false);
    part(&mut m, format!("tower_{}", d.tower), [d.tower_size; 3], [-0.6, 0.35, 0.0], [d.tower_pos, 0.0, 0.0], false);
    plain(&mut m, format!("spikes{}", d.spikes));
    plain(&mut m, format!("plates{}", d.plates));
    if d.trim > 0 {
        plain(&mut m, "trim".into());
    }
    // small copies of the hull carried out to the sides
    for i in 0..d.pods {
        let i = i as f64;
        let (k, x, at) = (0.36 * d.pod_size, -0.4 - 0.5 * i, (1.7 + 1.2 * i) * d.pod_spread);
        for side in [1.0, -1.0] {
            part(&mut m, format!("hull_{}", d.hull), [k * 1.25, k, k], [0.0; 3], [x, 0.0, at * side], false);
            m.shaped(&whole, 1.0, |m| m.bx(x, 0.0, at * side / 2.0, 0.3, 0.12, at, 3.0));
            let p = whole([x - 2.2 * k * 1.25, 0.0, at * side]);
            m.nozzle(p[0], p[1], p[2], 0.24 * d.pod_size, 0.45);
        }
    }
    let n = d.engines as usize;
    let size = [0.42, 0.3, 0.27, 0.23, 0.2, 0.18, 0.17, 0.16][n - 1] * d.engine_size;
    for (z, y) in engine_spots(&d.engine_layout, n) {
        let p = whole([-2.15, y * d.engine_spread, z * d.engine_spread]);
        m.nozzle(p[0], p[1], p[2], size, 0.7);
    }
    for i in 0..d.turrets {
        let k = i as f64;
        m.turret(0.9 - k * 0.9, 0.55 * h, if i % 2 != 0 { -0.35 } else { 0.35 } * if i > 0 { 1.0 } else { 0.0 }, 0.55, 1);
    }
    for i in 0..d.detail {
        m.greeble(300.0 + i as f64, -1.5 * l, 0.6 * l, -0.5 * w, 0.5 * w, 0.36 * h + i as f64 * 0.03, 10, 0.2);
    }
    if d.detail > 1 {
        m.antenna(-1.2, 0.45 * h, -0.25, 0.9);
    }
    // scale to the ship's size
    let mut mesh = m.done();
    let k = (radius / 2.4) as f32;
    for v in mesh.data.chunks_mut(7) {
        v[0] *= k;
        v[1] *= k;
        v[2] *= k;
    }
    for e in &mut mesh.engines {
        *e = e.map(|v| v * k);
    }
    mesh
}

/// how long, wide and tall a design comes out
fn dimensions(design: &Design, radius: f64) -> [f32; 3] {
    let mesh = custom_model(design, radius, true);
    let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
    for v in mesh.data.chunks(7) {
        for k in 0..3 {
            lo[k] = lo[k].min(v[k]);
            hi[k] = hi[k].max(v[k]);
        }
    }
    [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]]
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ShipSpec {
    pub name: String,
    pub faction: String,
    pub role: String,
    pub design: Design,
    pub tune: Tune,
    pub guns: Vec<String>,
    pub systems: Vec<String>,
    pub hardpoints: u32,
}

/// a random shape, for inspiration
fn random_design() -> Design {
    let mut seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(1, |d| d.subsec_nanos());
    let mut next = move || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as f64 / 16_777_216.0
    };
    let mut any = |list: &[&str]| list[((next() * list.len() as f64) as usize).min(list.len() - 1)].to_string();
    let (hull, wings, prow, fins, paint) = (any(&HULLS), any(&WINGS), any(&PROWS), any(&FINS), any(&PAINTS.map(|p| p.0)));
    let (second, tower, engine_layout) = (any(&WINGS2), any(&TOWERS), any(&LAYOUTS));
    let mut whole = |n: u32| ((next() * n as f64) as u32).min(n - 1);
    let mut d = Design { hull, wings, prow, fins, paint, engine_layout, engines: 1 + whole(4), turrets: whole(3), detail: 1 + whole(2), spikes: whole(4), plates: whole(4), trim: 1, ..Design::default() };
    if whole(10) < 3 {
        d.wings2 = second;
    }
    if whole(2) == 0 {
        d.tower = tower;
    }
    d.pods = u32::from(whole(4) == 0);
    // the shape settings stray up to half way to their limits
    const VARIED: [&str; 15] = ["Length", "Width", "Height", "Nose thickness", "Tail thickness", "Wing span", "Wing length", "Wings forward", "Sweep back", "Tip angle", "Second wing size", "Second wings forward", "Prow size", "Fin size", "Engine size"];
    for (_, label, lo, hi, def, field) in SHAPE {
        if VARIED.contains(&label) {
            let (a, b) = (def + (lo - def) * 0.5, def + (hi - def) * 0.5);
            *field(&mut d) = ((a + next() * (b - a)) * 20.0).round() / 20.0;
        }
    }
    clean_design(&d)
}

/// turn a design into the stats the simulation uses; better stats and guns cost more
pub fn make_ship(data: &Data, spec: &ShipSpec, weapons: &IndexMap<String, Weapon>) -> Unit {
    let faction = if data.factions.contains_key(&spec.faction) { spec.faction.clone() } else { "concord".into() };
    let role = one_of(&spec.role, &ROLES.map(|r| r.0));
    let role_index = ROLES.iter().position(|r| r.0 == role).unwrap_or(0);
    let base = data.ships[&data.factions[&faction].units[role_index]].clone();
    let t = |v: f64| if v == 0.0 { 1.0 } else { num(v, 0.7, 1.4) };
    let tune = Tune { armor: t(spec.tune.armor), shield: t(spec.tune.shield), speed: t(spec.tune.speed), agility: t(spec.tune.agility), sensors: t(spec.tune.sensors) };
    let systems = clean_systems(&spec.systems);
    let hardpoints = spec.hardpoints.min(2);
    let known = |id: &str| weapons.get(id).or_else(|| data.weapons.get(id));
    // extra hardpoints sit out on the wings
    let mut mounts = base.weapons.clone();
    for i in 0..hardpoints {
        mounts.push(Mount { weapon: base.weapons[0].weapon.clone(), at: [0.25 * base.radius, 0.1, if i > 0 { -0.5 } else { 0.5 } * base.radius] });
    }
    // overall size changes toughness, speed and price
    let size = clean_design(&spec.design).size;
    let rounded = |v: f64| (v * 1000.0).round() / 1000.0;
    let (tough, quick, dear) = (rounded(size.powf(1.2)), rounded(size.powf(-0.25)), rounded(size.powf(1.1)));
    let guns: Vec<Mount> = mounts.iter().enumerate().map(|(i, m)| Mount { weapon: spec.guns.get(i).filter(|g| known(g).is_some()).cloned().unwrap_or_else(|| m.weapon.clone()), at: m.at.map(|v| v * size) }).collect();
    // faction guns are stored without their faction suffix
    let points = |w: &str| known(w).or_else(|| data.weapons.get(&format!("{w}_{faction}"))).map_or(1.0, weapon_points);
    let total: f64 = guns.iter().map(|g| points(&g.weapon)).sum();
    let standard: f64 = base.weapons.iter().map(|g| points(&g.weapon)).sum();
    let equipment: f64 = SYSTEMS.iter().filter(|s| systems.iter().any(|x| x == s.0)).map(|s| s.2).sum();
    let power = (0.4 + 0.6 * (total / standard.max(0.001))) * tune.armor.powf(0.55) * tune.shield.powf(0.45) * tune.speed.powf(0.35) * tune.agility.powf(0.15) * tune.sensors.powf(0.1) * (1.0 + equipment);
    let k = (power * dear).max(0.5);
    let c = base.cost.unwrap_or_default();
    let mut u = base.clone();
    u.name = word(&spec.name, "New ship");
    u.faction = faction;
    u.role = role;
    u.radius = (base.radius * size * 100.0).round() / 100.0;
    u.hull = (base.hull * tune.armor * tough).round();
    u.armor = (base.armor * tune.armor).round();
    u.shield = (base.shield * tune.shield * tough).round();
    u.speed = (base.speed * tune.speed * quick * 10.0).round() / 10.0;
    u.turn = base.turn * tune.speed * tune.agility * quick;
    u.accel = base.accel * tune.speed * tune.agility * quick;
    u.sight = (base.sight * tune.sensors).round();
    u.systems = systems;
    u.hardpoints = hardpoints;
    u.cost = Some(Cost { alloy: ((c.alloy * k * 1.05) / 10.0).round() * 10.0, flux: ((c.flux * k) / 10.0).round() * 10.0, ..Cost::default() });
    u.build_time = (base.build_time * k).round();
    u.weapons = guns;
    u.design = Some(clean_design(&spec.design));
    u.tune = Some(tune);
    u
}

fn spec_of(u: &Unit) -> ShipSpec {
    ShipSpec { name: u.name.clone(), faction: u.faction.clone(), role: u.role.clone(), design: u.design.clone().unwrap_or_default(), tune: u.tune.unwrap_or_default(), guns: u.weapons.iter().map(|m| m.weapon.clone()).collect(), systems: u.systems.clone(), hardpoints: u.hardpoints }
}

pub fn clean_custom(data: &Data, custom: &Custom) -> Custom {
    let mut out = Custom::default();
    for (id, w) in custom.weapons.iter().take(40) {
        if safe_id(id, "w") {
            out.weapons.insert(id.clone(), clean_weapon(w));
        }
    }
    for (id, u) in custom.ships.iter().take(24) {
        if safe_id(id, "s") {
            let mut ship = make_ship(data, &spec_of(u), &out.weapons);
            ship.model = id.clone();
            out.ships.insert(id.clone(), ship);
        }
    }
    out
}

// ---------------------------------------------------------------- maps
const ENVS: [(&str, &str); 4] = [("azure", "Azure (living world)"), ("ringed", "Ringed giant"), ("ember", "Ember (lava world)"), ("void", "Void (ice world)")];

pub fn clean_map(m: &Map) -> Map {
    let size = num(m.size, 250.0, 850.0);
    let point = |x: f64, z: f64| (num(x, -size, size).round(), num(z, -size, size).round());
    let mut starts: Vec<Point> = m.starts.iter().take(8).map(|p| {
        let (x, z) = point(p.x, p.z);
        Point { x, z }
    }).collect();
    while starts.len() < 2 {
        let (x, z) = point(if starts.is_empty() { -size * 0.7 } else { size * 0.7 }, 0.0);
        starts.push(Point { x, z });
    }
    Map {
        id: word(&m.id, "map"),
        name: word(&m.name, "Custom map"),
        size,
        env: one_of(&m.env, &ENVS.map(|e| e.0)),
        seed: Some(num(m.seed.unwrap_or(1.0), 0.0, 1e9).floor()),
        starts,
        nodes: m.nodes.iter().take(90).map(|n| {
            let (x, z) = point(n.x, n.z);
            Node { x, z, kind: one_of(&n.kind, &["alloy", "flux"]), amount: num(n.amount, 500.0, 30000.0) }
        }).collect(),
        objectives: m.objectives.iter().take(30).map(|o| {
            let (x, z) = point(o.x, o.z);
            Objective { x, z, kind: one_of(&o.kind, &["relay", "derelict"]) }
        }).collect(),
    }
}

// ---------------------------------------------------------------- galaxy
#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct StarSystem {
    name: String,
    x: f64,
    y: f64,
    owner: String,
    level: String,
    map: String,
    env: String,
}
#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Galaxy {
    id: String,
    name: String,
    faction: String,
    sub: String,
    systems: Vec<StarSystem>,
    lanes: Vec<[usize; 2]>,
}

fn clean_galaxy(data: &Data, g: &Galaxy) -> Galaxy {
    let mut owners = vec!["neutral", "player"];
    owners.extend(data.factions.keys().map(|k| k.as_str()));
    let systems: Vec<StarSystem> = g.systems.iter().take(40).enumerate().map(|(i, s)| StarSystem {
        name: word(&s.name, &format!("System {}", i + 1)),
        x: num(s.x, 0.0, 1.0),
        y: num(s.y, 0.0, 1.0),
        owner: one_of(&s.owner, &owners),
        level: one_of(&s.level, &["easy", "normal", "hard"]),
        map: word(&s.map, "duel"),
        env: one_of(&s.env, &ENVS.map(|e| e.0)),
    }).collect();
    let n = systems.len();
    Galaxy {
        id: word(&g.id, "galaxy"),
        name: word(&g.name, "Galaxy"),
        faction: if data.factions.contains_key(&g.faction) { g.faction.clone() } else { "concord".into() },
        sub: g.sub.clone(),
        lanes: g.lanes.iter().copied().filter(|l| l[0] != l[1] && l[0] < n && l[1] < n).take(100).collect(),
        systems,
    }
}

fn default_galaxy(data: &Data) -> Galaxy {
    let at = |name: &str, x, y, owner: &str, level: &str, map: &str, env: &str| StarSystem { name: name.into(), x, y, owner: owner.into(), level: level.into(), map: map.into(), env: env.into() };
    clean_galaxy(data, &Galaxy {
        id: "default".into(),
        name: "The Shattered Reach".into(),
        faction: "concord".into(),
        sub: String::new(),
        systems: vec![
            at("Haven", 0.1, 0.55, "player", "easy", "duel", "azure"),
            at("Cinder Gate", 0.3, 0.3, "corsairs", "easy", "duel", "ember"),
            at("Mirrorfall", 0.3, 0.78, "corsairs", "easy", "rings", "ringed"),
            at("Anvil", 0.52, 0.52, "corsairs", "normal", "duel", "void"),
            at("Pale Choir", 0.72, 0.28, "dominion", "normal", "rings", "void"),
            at("Scour", 0.72, 0.76, "dominion", "normal", "duel", "ember"),
            at("Hollow Throne", 0.9, 0.5, "dominion", "hard", "rings", "ringed"),
        ],
        lanes: vec![[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6], [1, 4], [2, 5]],
    })
}

/// systems next to one you hold
fn reachable(g: &Galaxy) -> Vec<usize> {
    let mut out = Vec::new();
    for &[a, b] in &g.lanes {
        if g.systems[a].owner == "player" && g.systems[b].owner != "player" {
            out.push(b);
        }
        if g.systems[b].owner == "player" && g.systems[a].owner != "player" {
            out.push(a);
        }
    }
    out
}

fn swatch(css: [u8; 3]) -> Color32 {
    Color32::from_rgb(css[0], css[1], css[2])
}

/// draw the star chart and report the pointer as chart coordinates
fn galaxy_chart(ui: &mut egui::Ui, data: &Data, g: &Galaxy, chosen: usize, marked: &[usize], height: f32) -> (egui::Response, Option<(f64, f64, Option<usize>)>) {
    let width = ui.available_width().min(height * 800.0 / 480.0);
    let (response, painter) = ui.allocate_painter(vec2(width, height), Sense::click_and_drag());
    let r = response.rect;
    painter.rect_filled(r, 6.0, Color32::from_rgb(5, 10, 22));
    let mut rng = crate::dmath::Rng::new(9.0);
    for _ in 0..200 {
        let p = pos2(r.min.x + rng.next() as f32 * r.width(), r.min.y + rng.next() as f32 * r.height());
        painter.circle_filled(p, 0.8, Color32::from_white_alpha(25 + (rng.next() * 120.0) as u8));
    }
    let at = |s: &StarSystem| pos2(r.min.x + 40.0 + s.x as f32 * (r.width() - 80.0), r.min.y + 30.0 + s.y as f32 * (r.height() - 70.0));
    for &[a, b] in &g.lanes {
        painter.line_segment([at(&g.systems[a]), at(&g.systems[b])], Stroke::new(3.0, Color32::from_rgb(43, 68, 112)));
    }
    let mine = data.factions[&g.faction].color;
    for (i, s) in g.systems.iter().enumerate() {
        let color = match s.owner.as_str() {
            "neutral" => Color32::from_rgb(138, 150, 173),
            "player" => swatch(PLAYER_COLORS[mine].css),
            f => {
                let c = data.factions[f].color;
                swatch(PLAYER_COLORS[if c == mine { 4 } else { c }].css)
            }
        };
        let p = at(s);
        painter.circle_filled(p, if s.owner == "player" { 13.0 } else { 10.0 }, color);
        if i == chosen || marked.contains(&i) {
            painter.circle_stroke(p, 18.0, Stroke::new(2.0, if i == chosen { Color32::WHITE } else { Color32::from_rgb(255, 210, 122) }));
        }
        painter.text(p + vec2(0.0, 28.0), Align2::CENTER_CENTER, &s.name, FontId::proportional(12.0), Color32::from_rgb(207, 224, 255));
    }
    let pointer = response.interact_pointer_pos().map(|p| {
        let hit = g.systems.iter().position(|s| at(s).distance(p) < 22.0);
        (((p.x - r.min.x - 40.0) / (r.width() - 80.0)).clamp(0.0, 1.0) as f64, ((p.y - r.min.y - 30.0) / (r.height() - 70.0)).clamp(0.0, 1.0) as f64, hit)
    });
    (response, pointer)
}

// ---------------------------------------------------------------- editor state
struct RangeInfo {
    last: f64,
    total: f64,
    time: f64,
}

#[derive(Clone, Copy, PartialEq)]
enum Preview {
    Weapons,
    Ships,
}

pub struct Editors {
    data: Rc<Data>,
    pub store: Store,
    weapon: Option<Weapon>,
    weapon_id: Option<String>,
    ship: Option<ShipSpec>,
    ship_id: Option<String>,
    /// designs before each Random press, newest last, so a press can be taken back
    design_history: Vec<Design>,
    /// when the design on screen last changed; after 10 seconds it can be locked
    design_since: std::time::Instant,
    design_sig: String,
    design_locked: bool,
    map: Option<Map>,
    map_tool: &'static str,
    symmetry: usize,
    galaxy: Option<Galaxy>,
    galaxy_pick: usize,
    galaxy_mode: &'static str,
    dragging: Option<usize>,
    share: String,
    preview: Option<Preview>,
    /// which editor the camera was last placed for, and how far back
    framed: Option<(Preview, f64)>,
    /// the ship preview turns by itself until you take the camera
    spin: bool,
    /// the preview scene needs building again, after this long
    rebuild: Option<(Preview, f64)>,
    range: Option<RangeInfo>,
    dps: String,
    /// galaxy system being fought over, and the free Alloy for supply lines
    invading: Option<usize>,
    bonus: f64,
}

impl Editors {
    pub fn new(data: Rc<Data>, store: Store) -> Editors {
        Editors { data, store, weapon: None, weapon_id: None, ship: None, ship_id: None, design_history: Vec::new(), design_since: std::time::Instant::now(), design_sig: String::new(), design_locked: false, map: None, map_tool: "alloy", symmetry: 2, galaxy: None, galaxy_pick: 0, galaxy_mode: "move", dragging: None, share: String::new(), preview: None, framed: None, spin: true, rebuild: None, range: None, dps: String::new(), invading: None, bonus: 0.0 }
    }

    fn custom(&self) -> Custom {
        self.store.get("custom").unwrap_or_default()
    }

    // ------------------------------------------------ conquest hooks
    pub fn abandon_battle(&mut self) {
        // an abandoned conquest battle must not be won later by some other match
        self.invading = None;
        self.bonus = 0.0;
    }
    pub fn on_start(&mut self, m: &mut Match) {
        if self.bonus > 0.0 {
            m.sim.players[0].alloy += self.bonus;
            m.toast(format!("Supply lines: +{} Alloy", self.bonus), 4.0);
        }
    }
    pub fn battle_over(&mut self, won: bool) {
        if let (true, Some(i)) = (won, self.invading) {
            let mut g = self.campaign();
            if let Some(s) = g.systems.get_mut(i) {
                s.owner = "player".into();
                self.store.set("campaign", &g);
            }
            self.invading = None;
        }
    }
    fn campaign(&self) -> Galaxy {
        clean_galaxy(&self.data, &self.store.get("campaign").unwrap_or_else(|| default_galaxy(&self.data)))
    }
    fn galaxies(&self) -> IndexMap<String, Galaxy> {
        let mut all = IndexMap::new();
        all.insert("default".to_string(), default_galaxy(&self.data));
        all.extend(self.store.get::<IndexMap<String, Galaxy>>("galaxies").unwrap_or_default());
        all
    }

    // ------------------------------------------------ live previews
    /// the mouse has turned or moved the preview camera, so stop turning it
    pub fn camera_taken(&mut self) {
        self.spin = false;
    }

    pub fn previewing(&self) -> bool {
        self.preview.is_some()
    }
    fn refresh(&mut self, what: Preview, delay: f64) {
        self.rebuild = Some((what, delay));
    }
    /// keep the preview camera still or turning, and measure the firing range
    pub fn update_preview(&mut self, m: &Match, cam: &mut Camera, screen: Screen, dt: f64) {
        if screen == Screen::Ships && self.spin {
            cam.yaw += dt * 0.3;
        }
        let Some(info) = &mut self.range else { return };
        if m.sim.setup.mode != Mode::Range {
            return;
        }
        let targets: Vec<&crate::sim::Ship> = m.sim.ships.iter().filter(|s| s.p == 1).collect();
        if targets.is_empty() {
            return;
        }
        let hp: f64 = targets.iter().map(|s| s.hull).sum();
        if hp < info.last {
            info.total += info.last - hp;
        }
        info.last = hp;
        info.time += dt;
        if info.time > 1.0 {
            self.dps = format!("{} damage per second on the targets", (info.total / info.time).round());
        }
    }
    fn range_setup(custom: Custom, env: &str, data: &Data) -> Setup {
        let mut map = data.maps["duel"].clone();
        map.env = env.into();
        map.nodes.clear();
        map.objectives.clear();
        map.starts = vec![Point { x: 0.0, z: 0.0 }, Point { x: 60.0, z: 0.0 }];
        let players = (0..2).map(|i| PlayerSetup { faction: "concord".into(), sub: String::new(), team: i, color: i as usize, level: "normal".into(), control: "none".into(), name: String::new(), fleet: Default::default() }).collect();
        Setup { mode: Mode::Range, map, seed: Some(7.0), cap: 500.0, fleet_size: 0.0, custom, rules: Default::default(), balance: Default::default(), tier: 0.0, players, tutorial: false }
    }
    /// a new preview battle to show, once the sliders have settled
    pub fn take_preview(&mut self) -> Option<Setup> {
        let (what, delay) = self.rebuild?;
        if delay > 0.0 {
            self.rebuild = Some((what, delay - 1.0 / 60.0));
            return None;
        }
        self.rebuild = None;
        self.preview = Some(what);
        let data = self.data.clone();
        let mut custom = Custom { weapons: self.custom().weapons, ships: IndexMap::new() };
        match what {
            Preview::Weapons => {
                custom.weapons.insert("w_test".into(), self.weapon.clone()?);
                let mut gun = data.ships["sentinel"].clone();
                (gun.squad, gun.speed, gun.turn, gun.sight, gun.radius) = (1.0, 0.0, 3.0, 250.0, 4.4);
                gun.weapons = vec![Mount { weapon: "w_test".into(), at: [2.5, 0.8, 0.0] }];
                custom.ships.insert("s_gun".into(), gun);
                let dummy = |name: &str, size: &str, radius: f64, model: &str| {
                    let mut u = data.ships["resolve"].clone();
                    u.name = name.into();
                    u.size = size.into();
                    u.fighter = false;
                    (u.squad, u.radius, u.speed, u.turn, u.accel, u.hull, u.armor, u.shield, u.shield_regen, u.sight) = (1.0, radius, 0.0, 0.0, 0.0, 1e6, 0.0, 0.0, 0.0, 0.0);
                    u.weapons.clear();
                    u.model = model.into();
                    u
                };
                custom.ships.insert("s_big".into(), dummy("Target hulk", "large", 10.0, "marauder"));
                custom.ships.insert("s_mid".into(), dummy("Target barge", "medium", 4.4, "brawler"));
                Some(Self::range_setup(custom, "void", &data))
            }
            Preview::Ships => {
                let mut ship = make_ship(&data, self.ship.as_ref()?, &custom.weapons);
                (ship.squad, ship.speed, ship.turn) = (1.0, 0.0, 0.0);
                ship.weapons.clear();
                ship.model = "s_view".into();
                custom.ships.insert("s_view".into(), ship);
                Some(Self::range_setup(custom, "azure", &data))
            }
        }
    }
    pub fn preview_ready(&mut self, m: &mut Match, _renderer: &mut Renderer, cam: &mut Camera) {
        let pi = std::f64::consts::PI;
        match self.preview {
            Some(Preview::Weapons) => {
                let range = self.weapon.as_ref().map_or(70.0, |w| w.range);
                let reach = range * 0.7;
                for (p, kind, x, z, heading) in [(0, "s_gun", -reach / 2.0, 0.0, 0.0), (1, "s_big", reach / 2.0, 0.0, pi), (1, "s_mid", reach / 2.0 - 6.0, 16.0, pi), (1, "s_mid", reach / 2.0 - 6.0, -16.0, pi)] {
                    let ty = m.sim.type_of[kind];
                    m.sim.spawn(p, ty, x, z, heading);
                }
                self.range = Some(RangeInfo { last: 3e6, total: 0.0, time: 0.0 });
                self.dps = "Measuring…".into();
                cam.shift = -0.42;
                // the camera is placed when the editor is opened, then left where you put it
                if self.framed.map(|f| f.0) != Some(Preview::Weapons) {
                    self.spin = true;
                    (cam.x, cam.z, cam.yaw, cam.pitch) = (0.0, 0.0, -pi / 2.0, 0.7);
                    cam.dist = reach * 1.6 + 40.0;
                    cam.want_dist = cam.dist;
                }
                self.framed = Some((Preview::Weapons, 0.0));
            }
            Some(Preview::Ships) => {
                let ty = m.sim.type_of["s_view"];
                m.sim.spawn(0, ty, 0.0, 0.0, 0.0);
                let radius = m.sim.base[ty].unit.radius;
                cam.shift = -0.42;
                // long or wide designs need the camera further back
                let stretch = self.ship.as_ref().map_or(1.0, |s| (s.design.length * 0.8).max(s.design.width * 0.8).max(1.0));
                let size = radius * 6.0 * stretch + 4.0;
                match self.framed {
                    // a much bigger or smaller class of ship: same angle, pulled back or moved in to match
                    Some((Preview::Ships, before)) => {
                        if before != size {
                            cam.want_dist *= size / before;
                            cam.dist = cam.want_dist;
                        }
                    }
                    _ => {
                        self.spin = true;
                        (cam.x, cam.z, cam.yaw, cam.pitch) = (0.0, 0.0, -2.3, 0.55);
                        cam.dist = size;
                        cam.want_dist = size;
                    }
                }
                self.framed = Some((Preview::Ships, size));
                self.range = None;
            }
            None => {}
        }
    }
    /// true once when an editor with a preview has been closed
    pub fn preview_over(&mut self, screen: Screen) -> bool {
        if self.preview.is_some() && !matches!(screen, Screen::Weapons | Screen::Ships) {
            self.preview = None;
            self.rebuild = None;
            self.range = None;
            self.framed = None;
            return true;
        }
        false
    }

    // ------------------------------------------------ shared pieces
    /// a side panel so the live preview stays visible
    fn side(ctx: &egui::Context, id: &str, add: impl FnOnce(&mut egui::Ui)) {
        let height = ctx.content_rect().height() - 40.0;
        egui::Window::new(id).id(egui::Id::new(("editor", id))).title_bar(false).resizable(false).default_height(height + 20.0).anchor(Align2::LEFT_CENTER, [8.0, 0.0]).show(ctx, |ui| {
            ui.set_width(360.0);
            egui::ScrollArea::vertical().max_height(height).min_scrolled_height(height).show(ui, |ui| {
                ui.set_width(346.0);
                add(ui);
            });
        });
    }
    /// saved items of one kind, with load and delete buttons
    fn library<'a>(ui: &mut egui::Ui, items: impl Iterator<Item = (&'a String, &'a str)>, current: Option<&str>) -> (Option<String>, Option<String>) {
        let (mut load, mut remove) = (None, None);
        let mut any = false;
        ui.horizontal_wrapped(|ui| {
            for (id, name) in items {
                any = true;
                if ui.selectable_label(current == Some(id.as_str()), name).clicked() {
                    load = Some(id.clone());
                }
                if ui.small_button("×").on_hover_text("Delete").clicked() {
                    remove = Some(id.clone());
                }
            }
        });
        if !any {
            ui.label(RichText::new("Nothing saved yet.").weak());
        }
        (load, remove)
    }
    /// export and import as text; returns text the player asked to import
    fn share_box(ui: &mut egui::Ui, share: &mut String, export: impl FnOnce() -> String) -> Option<String> {
        let mut import = None;
        ui.collapsing("Export / import as text", |ui| {
            ui.add(egui::TextEdit::multiline(share).desired_rows(3).desired_width(f32::INFINITY).hint_text("Paste here to import"));
            ui.horizontal(|ui| {
                if ui.button("Export").clicked() {
                    *share = export();
                    ui.ctx().copy_text(share.clone());
                }
                if ui.button("Import").clicked() {
                    import = Some(share.clone()).filter(|s| s.len() < 200_000);
                }
            });
        });
        import
    }

    pub fn index(&mut self, ctx: &egui::Context, screen: &mut Screen) {
        panel(ctx, "editors", 340.0, |ui| {
            title(ui, "Editors");
            ui.vertical_centered(|ui| {
                for (text, to) in [("Weapon creator", Screen::Weapons), ("Ship builder", Screen::Ships), ("Map editor", Screen::Maps), ("Galaxy editor", Screen::Galaxy), ("Back", Screen::Main)] {
                    if wide_button(ui, text) {
                        *screen = to;
                        self.share.clear();
                    }
                }
                ui.label(RichText::new("Your creations are saved beside the program. Export anything you want to keep.").weak());
            });
        });
    }

    // ------------------------------------------------ weapon creator
    pub fn weapons(&mut self, ctx: &egui::Context, screen: &mut Screen) {
        let data = self.data.clone();
        let fresh = self.weapon.is_none();
        let mut w = self.weapon.clone().unwrap_or_else(|| {
            let mut w = data.weapons.get("c_laser_concord").or_else(|| data.weapons.get("c_laser")).cloned().unwrap_or_else(|| data.weapons[0].clone());
            w.name = "New weapon".into();
            clean_weapon(&w)
        });
        if fresh || self.preview != Some(Preview::Weapons) && self.rebuild.is_none() {
            self.weapon = Some(w.clone());
            self.refresh(Preview::Weapons, 0.0);
        }
        let mut lib = self.custom();
        let before = serde_json::to_string(&w).unwrap_or_default();
        let mut load = None;
        let mut save = false;
        let dps = self.dps.clone();
        let mut share = std::mem::take(&mut self.share);
        let mut import = None;
        let mut remove = None;
        Self::side(ctx, "weapons", |ui| {
            title(ui, "Weapon creator");
            ui.label(RichText::new("Right-drag to turn and tilt, middle-drag to move, wheel to zoom.").small().weak());
            ui.horizontal_wrapped(|ui| {
                for (label, key) in [("Laser bolt", "c_laser"), ("Plasma orb", "d_caster"), ("Autocannon", "r_gun"), ("Beam", "c_lance"), ("Missiles", "r_rocket"), ("Bomb", "r_bomb")] {
                    if ui.button(label).clicked() {
                        let preset = data.weapons.get(key).or_else(|| data.weapons.iter().find(|(k, _)| k.starts_with(key)).map(|(_, v)| v));
                        if let Some(p) = preset {
                            let name = w.name.clone();
                            w = p.clone();
                            w.name = name;
                            self.weapon_id = None;
                        }
                    }
                }
            });
            ui.horizontal(|ui| {
                ui.label("Name");
                ui.add(egui::TextEdit::singleline(&mut w.name).char_limit(24));
            });
            egui::ComboBox::from_label("Weapon type").selected_text(WEAPON_TYPES.iter().find(|t| t.0 == w.kind).map_or("", |t| t.1)).show_ui(ui, |ui| {
                for (v, label) in WEAPON_TYPES {
                    ui.selectable_value(&mut w.kind, v, label);
                }
            });
            egui::ComboBox::from_label("Damage type").selected_text(DAMAGE_TYPES.iter().find(|t| t.0 == w.damage_type).map_or("", |t| t.1)).show_ui(ui, |ui| {
                for (v, label) in DAMAGE_TYPES {
                    ui.selectable_value(&mut w.damage_type, v, label);
                }
            });
            let t = w.damage_type.table().map(|v| format!("{}%", (v * 100.0).round()));
            ui.label(RichText::new(format!("Against shields / armour / hull: {} / {} / {}", t[0], t[1], t[2])).small().weak());
            let beam = w.kind == WeaponType::Beam;
            let slider = |ui: &mut egui::Ui, value: &mut f64, lo: f64, hi: f64, step: f64, label: &str| {
                ui.add(egui::Slider::new(value, lo..=hi).step_by(step).text(label));
            };
            slider(ui, &mut w.damage, 1.0, 400.0, 1.0, "Damage per hit");
            slider(ui, &mut w.cooldown, 0.2, 10.0, 0.1, "Seconds between attacks");
            slider(ui, &mut w.range, 30.0, 170.0, 1.0, "Range");
            if !beam {
                if w.speed < 30.0 {
                    w.speed = 200.0;
                }
                slider(ui, &mut w.burst, 1.0, 8.0, 1.0, "Shots per burst");
                slider(ui, &mut w.speed, 30.0, 380.0, 5.0, "Projectile speed");
                slider(ui, &mut w.spread, 0.0, 0.6, 0.01, "Spread");
            }
            if matches!(w.kind, WeaponType::Plasma | WeaponType::Bullet | WeaponType::Missile | WeaponType::Bomb) {
                slider(ui, &mut w.splash, 0.0, 18.0, 0.5, "Blast radius");
            }
            if w.kind == WeaponType::Missile {
                slider(ui, &mut w.tracking, 0.2, 4.0, 0.1, "Homing strength");
            }
            if beam {
                slider(ui, &mut w.duration, 0.3, 3.0, 0.1, "Beam duration");
            }
            if w.arc == 0.0 {
                w.arc = 3.2;
            }
            slider(ui, &mut w.arc, 0.2, 3.2, 0.1, "Firing arc");
            if !beam {
                if w.burst_gap == 0.0 {
                    w.burst_gap = 0.1;
                }
                slider(ui, &mut w.burst_gap, 0.03, 0.5, 0.01, "Seconds between shots in a burst");
            }
            egui::ComboBox::from_label("Best against").selected_text(FOCUS[focus_of(&w.vs)].0).show_ui(ui, |ui| {
                for (label, vs) in FOCUS {
                    ui.selectable_value(&mut w.vs, vs, label);
                }
            });
            crate::menu::section(ui, "Effects");
            let flag = |ui: &mut egui::Ui, value: &mut f64, on: f64, label: &str| {
                let mut b = *value != 0.0;
                if ui.checkbox(&mut b, label).changed() {
                    *value = if b { on } else { 0.0 };
                }
            };
            flag(ui, &mut w.effects.burn, 6.0, "Burn (damage over time)");
            flag(ui, &mut w.effects.slow, 0.45, "Slows the target");
            flag(ui, &mut w.effects.armor_shred, 0.3, "Strips armour");
            ui.checkbox(&mut w.effects.pierce, "Pierces armour");
            flag(ui, &mut w.effects.jam, 0.8, "Jams enemy guns briefly");
            flag(ui, &mut w.effects.drain, 1.35, "Drains shields");
            if !beam {
                ui.checkbox(&mut w.through, "Shots pass through targets");
            }
            crate::menu::section(ui, "Appearance");
            ui.horizontal(|ui| {
                ui.color_edit_button_rgb(&mut w.visual.color);
                ui.label("Colour");
                if w.kind == WeaponType::Missile {
                    let mut trail = w.visual.trail.unwrap_or(w.visual.color);
                    ui.color_edit_button_rgb(&mut trail);
                    w.visual.trail = Some(trail);
                    ui.label("Trail colour");
                }
            });
            for (value, lo, hi, step, label) in [(&mut w.visual.glow, 1.0, 6.0, 0.1, "Glow"), (&mut w.visual.width, 0.1, 3.5, 0.05, "Thickness"), (&mut w.visual.length, 0.5, 20.0, 0.5, "Length"), (&mut w.visual.impact, 0.5, 12.0, 0.5, "Impact size")] {
                ui.add(egui::Slider::new(value, lo..=hi).step_by(step).text(label));
            }
            ui.label(RichText::new(format!("Power {}", weapon_points(&clean_weapon(&w)).round())).strong());
            ui.label(RichText::new("A standard fighter gun is about 13. Stronger weapons make ships dearer.").small().weak());
            ui.label(RichText::new(dps).weak());
            ui.horizontal(|ui| {
                save = ui.button("Save weapon").clicked();
                if ui.button("Back").clicked() {
                    *screen = Screen::Editors;
                }
            });
            crate::menu::section(ui, "Your weapons");
            let rows = arrange(&self.store, "weapons", lib.weapons.iter().map(|(k, v)| SortRow { item: k, name: v.name.clone(), key: -weapon_points(v), text: String::new() }).collect());
            if rows.len() > 1 {
                sort_bar(ui, &self.store, "weapons", "Sort");
            }
            (load, remove) = Self::library(ui, rows.iter().map(|r| (r.item, r.name.as_str())), self.weapon_id.as_deref());
            import = Self::share_box(ui, &mut share, || serde_json::json!({ "weapon": w }).to_string());
        });
        self.share = share;
        w = clean_weapon(&w);
        if let Some(id) = load {
            w = clean_weapon(&lib.weapons[&id]);
            self.weapon_id = Some(id);
        }
        if let Some(text) = import {
            match serde_json::from_str::<serde_json::Value>(&text).ok().and_then(|v| serde_json::from_value::<Weapon>(v["weapon"].clone()).ok()) {
                Some(found) => {
                    w = clean_weapon(&found);
                    self.weapon_id = None;
                }
                None => self.share = "That text could not be read.".into(),
            }
        }
        if save {
            let id = self.weapon_id.clone().unwrap_or_else(|| new_id("w"));
            lib.weapons.insert(id.clone(), w.clone());
            self.weapon_id = Some(id);
            self.store.set("custom", &lib);
        }
        if let Some(id) = remove {
            lib.weapons.shift_remove(&id);
            self.store.set("custom", &clean_custom(&data, &lib));
            if self.weapon_id.as_deref() == Some(&id) {
                self.weapon_id = None;
            }
        }
        let changed = serde_json::to_string(&w).unwrap_or_default() != before;
        self.weapon = Some(w);
        if changed {
            self.refresh(Preview::Weapons, 0.25);
        }
    }

    // ------------------------------------------------ ship builder
    pub fn ships(&mut self, ctx: &egui::Context, screen: &mut Screen) {
        let data = self.data.clone();
        let fresh = self.ship.is_none();
        let mut spec = self.ship.clone().unwrap_or_else(|| ShipSpec { name: "New ship".into(), faction: "concord".into(), role: "interceptor".into(), design: Design::default(), tune: Tune::default(), guns: Vec::new(), systems: Vec::new(), hardpoints: 0 });
        if fresh || self.preview != Some(Preview::Ships) && self.rebuild.is_none() {
            self.ship = Some(spec.clone());
            self.refresh(Preview::Ships, 0.0);
        }
        let mut lib = self.custom();
        let before = serde_json::to_string(&spec).unwrap_or_default();
        let (mut load, mut remove, mut save, mut import) = (None, None, false, None);
        let mut history = std::mem::take(&mut self.design_history);
        let mut locked = self.design_locked;
        let ready = self.design_since.elapsed().as_secs_f32() >= 10.0;
        let mut share = std::mem::take(&mut self.share);
        Self::side(ctx, "ships", |ui| {
            title(ui, "Ship builder");
            ui.label(RichText::new("Right-drag to turn and tilt, middle-drag to move, wheel to zoom.").small().weak());
            ui.horizontal(|ui| {
                ui.label("Name");
                ui.add(egui::TextEdit::singleline(&mut spec.name).char_limit(24));
            });
            let old = (spec.faction.clone(), spec.role.clone());
            egui::ComboBox::from_label("Faction").selected_text(data.factions[&spec.faction].name.clone()).show_ui(ui, |ui| {
                for (id, f) in &data.factions {
                    ui.selectable_value(&mut spec.faction, id.clone(), &f.name);
                }
            });
            egui::ComboBox::from_label("Class").selected_text(ROLES.iter().find(|r| r.0 == spec.role).map_or("", |r| r.1)).show_ui(ui, |ui| {
                for (id, label) in ROLES {
                    ui.selectable_value(&mut spec.role, id.to_string(), label);
                }
            });
            if old != (spec.faction.clone(), spec.role.clone()) {
                spec.guns.clear();
            }
            crate::menu::section(ui, "Shape");
            let d = &mut spec.design;
            ui.horizontal(|ui| {
                if ui.add_enabled(!locked, egui::Button::new("Random shape")).on_hover_text(if locked { "Unlock the shape first" } else { "A random design; Undo takes it back" }).clicked() {
                    history.push(d.clone());
                    if history.len() > 30 {
                        history.remove(0);
                    }
                    *d = random_design();
                }
                if ui.add_enabled(!history.is_empty(), egui::Button::new(format!("Undo random ({})", history.len()))).clicked() {
                    if let Some(old) = history.pop() {
                        *d = old;
                    }
                }
                let label = if locked { "Locked: unlock" } else { "Lock this shape" };
                if ui.add_enabled(locked || ready, egui::Button::new(label).selected(locked)).on_hover_text("Stops Random replacing a shape you like").clicked() {
                    locked = !locked;
                }
            });
            if !locked && !ready {
                ui.label(RichText::new("You can lock a shape once you have looked at it for 10 seconds.").small().weak());
            } else if locked {
                ui.label(RichText::new("Locked: Random cannot replace this shape. You can still adjust it.").small().weak());
            }
            let choose = |ui: &mut egui::Ui, label: &str, value: &mut String, list: &[&str]| {
                egui::ComboBox::from_label(label).selected_text(value.clone()).show_ui(ui, |ui| {
                    for v in list {
                        ui.selectable_value(value, v.to_string(), *v);
                    }
                });
            };
            choose(ui, "Hull", &mut d.hull, &HULLS);
            egui::ComboBox::from_label("Hull paint").selected_text(PAINTS.iter().find(|p| p.0 == d.paint).map_or("Faction colours", |p| p.1)).show_ui(ui, |ui| {
                for (id, label, _) in PAINTS {
                    ui.selectable_value(&mut d.paint, id.to_string(), label);
                }
            });
            for group in GROUPS {
                crate::menu::section(ui, group);
                match group {
                    "Wings" => choose(ui, "Wings", &mut d.wings, &WINGS),
                    "Second wings" => choose(ui, "Second wings", &mut d.wings2, &WINGS2),
                    "Fittings" => {
                        choose(ui, "Prow", &mut d.prow, &PROWS);
                        choose(ui, "Fins", &mut d.fins, &FINS);
                        choose(ui, "Superstructure", &mut d.tower, &TOWERS);
                    }
                    "Side pods" => {
                        ui.add(egui::Slider::new(&mut d.pods, 0..=2).text("Pod pairs"));
                    }
                    "Engines" => {
                        choose(ui, "Engine layout", &mut d.engine_layout, &LAYOUTS);
                        ui.add(egui::Slider::new(&mut d.engines, 1..=8).text("Engines"));
                    }
                    _ => {}
                }
                for (of, label, lo, hi, _, field) in SHAPE {
                    if of == group {
                        ui.add(egui::Slider::new(field(d), lo..=hi).step_by(0.05).text(label));
                    }
                }
                if group == "Dimensions" {
                    let radius = data.factions.get(&spec.faction).and_then(|f| ROLES.iter().position(|r| r.0 == spec.role).map(|i| data.ships[&f.units[i]].radius)).unwrap_or(2.0);
                    let [length, width, height] = dimensions(d, radius * d.size);
                    ui.label(RichText::new(format!("Measures {length:.1} long, {width:.1} wide, {height:.1} tall. Overall size also changes toughness, speed and price; the rest is looks only.")).small().weak());
                }
            }
            crate::menu::section(ui, "Details");
            ui.add(egui::Slider::new(&mut d.spikes, 0..=3).text("Spines"));
            ui.add(egui::Slider::new(&mut d.plates, 0..=3).text("Armour plating"));
            ui.add(egui::Slider::new(&mut d.trim, 0..=1).text("Running lights"));
            ui.add(egui::Slider::new(&mut d.turrets, 0..=3).text("Turret fittings"));
            ui.add(egui::Slider::new(&mut d.detail, 0..=3).text("Surface detail"));
            crate::menu::section(ui, "Performance");
            ui.add(egui::Slider::new(&mut spec.tune.armor, 0.7..=1.4).step_by(0.05).text("Armour"));
            ui.add(egui::Slider::new(&mut spec.tune.shield, 0.7..=1.4).step_by(0.05).text("Shields"));
            ui.add(egui::Slider::new(&mut spec.tune.speed, 0.7..=1.4).step_by(0.05).text("Speed"));
            ui.add(egui::Slider::new(&mut spec.tune.agility, 0.7..=1.4).step_by(0.05).text("Agility"));
            ui.add(egui::Slider::new(&mut spec.tune.sensors, 0.7..=1.4).step_by(0.05).text("Sensor range"));
            crate::menu::section(ui, &format!("Systems (up to {MAX_SYSTEMS})"));
            for (id, label, _) in SYSTEMS {
                let mut on = spec.systems.iter().any(|x| x == id);
                let room = on || spec.systems.len() < MAX_SYSTEMS;
                if ui.add_enabled(room, egui::Checkbox::new(&mut on, label)).changed() {
                    spec.systems.retain(|x| x != id);
                    if on {
                        spec.systems.push(id.to_string());
                    }
                    spec.systems = clean_systems(&spec.systems);
                }
            }
            crate::menu::section(ui, "Weapons");
            ui.add(egui::Slider::new(&mut spec.hardpoints, 0..=2).text("Extra gun mounts"));
            let ship = make_ship(&data, &spec, &lib.weapons);
            sort_bar(ui, &self.store, "mounts", "Order weapons by");
            let by_power = sort_mode(&self.store, "mounts") == "power";
            let choices: Vec<(String, String)> = arrange(&self.store, "mounts", data
                .weapons
                .iter()
                .chain(lib.weapons.iter())
                .filter(|(id, _)| !["pd_", "heavy_", "battery_"].iter().any(|p| id.starts_with(p)))
                .map(|(id, w)| SortRow { item: (id.clone(), format!("{}{} · {}", w.name, if id.starts_with("w_") { " (yours)" } else { "" }, weapon_points(w).round())), name: w.name.clone(), key: if by_power { -weapon_points(w) } else { 0.0 }, text: String::new() })
                .collect())
                .into_iter()
                .map(|r| r.item)
                .collect();
            spec.guns.resize(ship.weapons.len(), String::new());
            for (i, mount) in ship.weapons.iter().enumerate() {
                let shown = choices.iter().find(|c| c.0 == mount.weapon).map_or_else(|| "Standard gun".to_string(), |c| c.1.clone());
                egui::ComboBox::from_label(format!("Mount {}", i + 1)).selected_text(shown).show_ui(ui, |ui| {
                    for (id, label) in &choices {
                        if ui.selectable_label(mount.weapon == *id, label).clicked() {
                            spec.guns[i] = id.clone();
                        }
                    }
                });
            }
            let c = ship.cost.unwrap_or_default();
            let flux = if c.flux > 0.0 { format!(" · {} Flux", c.flux) } else { String::new() };
            ui.label(RichText::new(format!("{} Alloy{flux} · {}s · squad of {}", c.alloy, ship.build_time, ship.squad)).strong());
            let yard = data.structures.get(&ship.built_at).map_or("", |s| s.name.as_str());
            ui.label(RichText::new(format!("Hull {} · armour {} · shield {} · speed {}. Built at the {yard}.", ship.hull, ship.armor, ship.shield, ship.speed)).small().weak());
            ui.horizontal(|ui| {
                save = ui.button("Save ship").clicked();
                if ui.button("Back").clicked() {
                    *screen = Screen::Editors;
                }
            });
            crate::menu::section(ui, "Your ships");
            let mode = sort_mode(&self.store, "ships");
            let rows = arrange(&self.store, "ships", lib.ships.iter().map(|(k, v)| {
                let (key, text) = match mode {
                    "class" => (ROLES.iter().position(|r| r.0 == v.role).unwrap_or(9) as f64, String::new()),
                    "faction" => (0.0, v.faction.clone()),
                    "cost" => (-v.cost.as_ref().map_or(0.0, |c| c.alloy), String::new()),
                    _ => (0.0, String::new()),
                };
                SortRow { item: k, name: v.name.clone(), key, text }
            }).collect());
            if rows.len() > 1 {
                sort_bar(ui, &self.store, "ships", "Sort");
            }
            (load, remove) = Self::library(ui, rows.iter().map(|r| (r.item, r.name.as_str())), self.ship_id.as_deref());
            import = Self::share_box(ui, &mut share, || serde_json::json!({ "ship": make_ship(&data, &spec, &lib.weapons), "weapons": lib.weapons }).to_string());
            ui.label(RichText::new("Saved ships appear in the build panel for that faction.").small().weak());
        });
        self.share = share;
        if let Some(id) = load {
            spec = spec_of(&lib.ships[&id]);
            self.ship_id = Some(id);
            history.clear();
            locked = false;
        }
        if let Some(text) = import {
            let found = serde_json::from_str::<serde_json::Value>(&text).ok();
            match found.as_ref().and_then(|v| serde_json::from_value::<Unit>(v["ship"].clone()).ok()) {
                Some(ship) => {
                    let weapons: IndexMap<String, Weapon> = found.and_then(|v| serde_json::from_value(v["weapons"].clone()).ok()).unwrap_or_default();
                    lib.weapons.extend(clean_custom(&data, &Custom { weapons, ships: IndexMap::new() }).weapons);
                    self.store.set("custom", &lib);
                    spec = spec_of(&make_ship(&data, &spec_of(&ship), &lib.weapons));
                    self.ship_id = None;
                    history.clear();
                    locked = false;
                }
                None => self.share = "That text could not be read.".into(),
            }
        }
        if save {
            let id = self.ship_id.clone().unwrap_or_else(|| new_id("s"));
            let mut ship = make_ship(&data, &spec, &lib.weapons);
            ship.model = id.clone();
            lib.ships.insert(id.clone(), ship);
            self.ship_id = Some(id);
            self.store.set("custom", &lib);
        }
        if let Some(id) = remove {
            lib.ships.shift_remove(&id);
            self.store.set("custom", &lib);
            if self.ship_id.as_deref() == Some(&id) {
                self.ship_id = None;
            }
        }
        let changed = serde_json::to_string(&spec).unwrap_or_default() != before;
        // the clock for the lock starts again whenever the shape changes
        let sig = serde_json::to_string(&spec.design).unwrap_or_default();
        if sig != self.design_sig {
            self.design_sig = sig;
            self.design_since = std::time::Instant::now();
        }
        self.design_history = history;
        self.design_locked = locked;
        self.ship = Some(spec);
        if changed {
            self.refresh(Preview::Ships, 0.2);
        }
    }

    // ------------------------------------------------ map editor
    fn fresh_map(&self) -> Map {
        clean_map(&Map {
            id: new_id("map"),
            name: "My map".into(),
            size: 420.0,
            env: "azure".into(),
            seed: Some((std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_micros()).unwrap_or(1)) as f64),
            starts: vec![Point { x: -300.0, z: 0.0 }, Point { x: 300.0, z: 0.0 }],
            nodes: vec![],
            objectives: vec![Objective { x: 0.0, z: 0.0, kind: "relay".into() }],
        })
    }

    /// the point and its rotated copies
    fn mirrored(&self, x: f64, z: f64) -> Vec<(f64, f64)> {
        let mut out: Vec<(f64, f64)> = Vec::new();
        for i in 0..self.symmetry {
            let a = (i as f64 / self.symmetry as f64) * std::f64::consts::PI * 2.0;
            let p = ((x * a.cos() - z * a.sin()).round(), (x * a.sin() + z * a.cos()).round());
            if !out.iter().any(|q| (q.0 - p.0).hypot(q.1 - p.1) < 30.0) {
                out.push(p);
            }
        }
        out
    }

    fn edit_map(&self, m: &mut Map, x: f64, z: f64) {
        let spots = self.mirrored(x, z);
        match self.map_tool {
            "start" => {
                if spots.len() > 1 {
                    m.starts = spots.iter().take(8).map(|p| Point { x: p.0, z: p.1 }).collect();
                } else if let Some(best) = (0..m.starts.len()).min_by(|&a, &b| (m.starts[a].x - x).hypot(m.starts[a].z - z).total_cmp(&(m.starts[b].x - x).hypot(m.starts[b].z - z))) {
                    m.starts[best] = Point { x: spots[0].0, z: spots[0].1 };
                }
            }
            "erase" => {
                let reach = m.size * 0.06;
                for p in spots {
                    m.nodes.retain(|n| (n.x - p.0).hypot(n.z - p.1) >= reach);
                    m.objectives.retain(|o| (o.x - p.0).hypot(o.z - p.1) >= reach);
                }
            }
            tool => {
                for (x, z) in spots {
                    if tool == "alloy" || tool == "flux" {
                        m.nodes.push(Node { x, z, kind: tool.into(), amount: if tool == "alloy" { 7000.0 } else { 3500.0 } });
                    } else {
                        m.objectives.push(Objective { x, z, kind: tool.into() });
                    }
                }
            }
        }
        *m = clean_map(m);
    }

    fn map_warnings(m: &Map) -> Vec<String> {
        let mut list = Vec::new();
        for (i, s) in m.starts.iter().enumerate() {
            if !m.nodes.iter().any(|n| n.kind == "alloy" && (n.x - s.x).hypot(n.z - s.z) < 150.0) {
                list.push(format!("Start {} has no Alloy within reach", i + 1));
            }
            if m.starts.iter().skip(i + 1).any(|t| (t.x - s.x).hypot(t.z - s.z) < 200.0) {
                list.push(format!("Start {} is very close to another start", i + 1));
            }
        }
        if m.objectives.is_empty() {
            list.push("No objectives: factions cannot earn their special units quickly".into());
        }
        list.truncate(4);
        list
    }

    pub fn maps(&mut self, ctx: &egui::Context, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        let data = self.data.clone();
        let mut map = self.map.take().unwrap_or_else(|| self.fresh_map());
        let mut saved: IndexMap<String, Map> = self.store.get("maps").unwrap_or_default();
        let (mut save, mut play, mut fresh) = (false, false, false);
        let (mut load, mut remove, mut import, mut copy, mut clicked) = (None, None, None, None, None);
        let mut share = std::mem::take(&mut self.share);
        let height = ctx.content_rect().height();
        let side = (height - 120.0).min(520.0);
        panel(ctx, "maps", 900.0, |ui| {
            title(ui, "Map editor");
            ui.horizontal_top(|ui| {
                let (response, painter) = ui.allocate_painter(vec2(side, side), Sense::click());
                let r = response.rect;
                painter.rect_filled(r, 6.0, Color32::from_rgb(6, 12, 24));
                let size = map.size;
                let to = |x: f64, z: f64| pos2(r.min.x + ((x + size) / (2.0 * size)) as f32 * side, r.min.y + ((z + size) / (2.0 * size)) as f32 * side);
                let mut v = -size;
                while v <= size {
                    let line = Stroke::new(1.0, Color32::from_rgb(20, 36, 63));
                    painter.line_segment([to(v, -size), to(v, size)], line);
                    painter.line_segment([to(-size, v), to(size, v)], line);
                    v += 100.0;
                }
                for n in &map.nodes {
                    painter.circle_filled(to(n.x, n.z), 7.0, if n.kind == "alloy" { Color32::from_rgb(255, 170, 70) } else { Color32::from_rgb(180, 110, 255) });
                }
                for o in &map.objectives {
                    let color = if o.kind == "relay" { Color32::from_rgb(221, 255, 255) } else { Color32::from_rgb(143, 220, 122) };
                    painter.rect_stroke(Rect::from_center_size(to(o.x, o.z), vec2(15.0, 15.0)), 0.0, Stroke::new(2.5, color), egui::StrokeKind::Middle);
                }
                for (i, s) in map.starts.iter().enumerate() {
                    painter.circle_filled(to(s.x, s.z), 12.0, swatch(PLAYER_COLORS[i].css));
                    painter.text(to(s.x, s.z), Align2::CENTER_CENTER, (i + 1).to_string(), FontId::proportional(13.0), Color32::BLACK);
                }
                if let Some(p) = response.interact_pointer_pos().filter(|_| response.clicked()) {
                    clicked = Some((((p.x - r.min.x) / side) as f64 * 2.0 * size - size, ((p.y - r.min.y) / side) as f64 * 2.0 * size - size));
                }
                ui.vertical(|ui| {
                    ui.set_width(330.0);
                    ui.horizontal(|ui| {
                        ui.label("Name");
                        ui.add(egui::TextEdit::singleline(&mut map.name).char_limit(24));
                    });
                    egui::ComboBox::from_label("Environment").selected_text(ENVS.iter().find(|e| e.0 == map.env).map_or("", |e| e.1)).show_ui(ui, |ui| {
                        for (id, label) in ENVS {
                            ui.selectable_value(&mut map.env, id.to_string(), label);
                        }
                    });
                    ui.add(egui::Slider::new(&mut map.size, 250.0..=850.0).step_by(10.0).text("Map size"));
                    egui::ComboBox::from_label("Mirror placement").selected_text(if self.symmetry == 1 { "Off".to_string() } else { format!("{}-way", self.symmetry) }).show_ui(ui, |ui| {
                        for n in [1, 2, 3, 4, 6, 8] {
                            ui.selectable_value(&mut self.symmetry, n, if n == 1 { "Off".to_string() } else { format!("{n}-way") });
                        }
                    });
                    ui.label(RichText::new("Choose a tool, then click the map. With mirroring on, “Start” places one start per copy.").small().weak());
                    ui.horizontal_wrapped(|ui| {
                        for (v, label) in [("alloy", "Asteroids"), ("flux", "Nebula"), ("relay", "Relay"), ("derelict", "Derelict"), ("start", "Start"), ("erase", "Erase")] {
                            if ui.selectable_label(self.map_tool == v, label).clicked() {
                                self.map_tool = v;
                            }
                        }
                    });
                    for warning in Self::map_warnings(&map) {
                        ui.colored_label(Color32::from_rgb(255, 154, 154), warning);
                    }
                    ui.horizontal(|ui| {
                        save = ui.button("Save").clicked();
                        play = ui.button("Save and play").clicked();
                        fresh = ui.button("New").clicked();
                        if ui.button("Back").clicked() {
                            *screen = Screen::Editors;
                        }
                    });
                    crate::menu::section(ui, "Your maps");
                    let mode = sort_mode(&self.store, "maps");
                    let rows = arrange(&self.store, "maps", saved.iter().map(|(k, v)| SortRow { item: k, name: v.name.clone(), key: match mode { "size" => -v.size, "players" => -(v.starts.len() as f64), _ => 0.0 }, text: String::new() }).collect());
                    if rows.len() > 1 {
                        sort_bar(ui, &self.store, "maps", "Sort");
                    }
                    (load, remove) = Self::library(ui, rows.iter().map(|r| (r.item, r.name.as_str())), Some(map.id.as_str()));
                    ui.horizontal_wrapped(|ui| {
                        for (id, m) in &data.maps {
                            if ui.button(format!("Copy {}", m.name)).clicked() {
                                copy = Some(id.clone());
                            }
                        }
                    });
                    import = Self::share_box(ui, &mut share, || serde_json::json!({ "map": map }).to_string());
                });
            });
        });
        self.share = share;
        if let Some((x, z)) = clicked {
            self.edit_map(&mut map, x, z);
        }
        map.size = map.size.clamp(250.0, 850.0);
        if save || play {
            saved.insert(map.id.clone(), clean_map(&map));
            self.store.set("maps", &saved);
        }
        if fresh {
            map = self.fresh_map();
        }
        if let Some(id) = load {
            map = clean_map(&saved[&id]);
        }
        if let Some(id) = remove {
            saved.shift_remove(&id);
            self.store.set("maps", &saved);
        }
        if let Some(id) = copy {
            let source = &data.maps[&id];
            let mut m = source.clone();
            m.id = new_id("map");
            m.name = format!("{} copy", source.name);
            map = clean_map(&m);
        }
        if let Some(text) = import {
            match serde_json::from_str::<serde_json::Value>(&text).ok().and_then(|v| serde_json::from_value::<Map>(v["map"].clone()).ok()) {
                Some(mut m) => {
                    m.id = new_id("map");
                    map = clean_map(&m);
                }
                None => self.share = "That text could not be read.".into(),
            }
        }
        if play {
            let mut d = crate::menu::draft(&data, &self.store, "skirmish");
            d.map = map.id.clone();
            d.slots = crate::menu::default_slots(&data, &clean_map(&map), &d.slots);
            self.store.set("setup-skirmish", &d);
            actions.push(AppAction::Start { setup: Box::new(crate::menu::make_setup(&data, &self.store, &d, Mode::War)), after: Screen::Maps });
        }
        self.map = Some(map);
    }

    // ------------------------------------------------ conquest
    fn invade(&mut self, g: &Galaxy, index: usize, actions: &mut Vec<AppAction>) {
        let data = self.data.clone();
        let s = &g.systems[index];
        let maps = all_maps(&data, &self.store);
        let mut map = maps.get(&s.map).unwrap_or(&maps["duel"]).clone();
        map.env = s.env.clone();
        let mine = &data.factions[&g.faction];
        let enemy = if s.owner == "neutral" { "corsairs".to_string() } else { s.owner.clone() };
        let their = data.factions[&enemy].color;
        // ground you already hold next door gives a head start
        let support = g.lanes.iter().filter(|l| (l[0] == index && g.systems[l[1]].owner == "player") || (l[1] == index && g.systems[l[0]].owner == "player")).count();
        let players = (0..map.starts.len())
            .map(|i| {
                let (faction, sub, team, color, level, control, name) = match i {
                    0 => (g.faction.clone(), g.sub.clone(), 0, mine.color, "normal".to_string(), "human", "You".to_string()),
                    1 => (enemy.clone(), data.factions[&enemy].subs.keys().nth(index % 3).cloned().unwrap_or_default(), 1, if their == mine.color { 4 } else { their }, s.level.clone(), "ai", s.name.clone()),
                    _ => (enemy.clone(), String::new(), i as i32, i, "normal".to_string(), "closed", String::new()),
                };
                PlayerSetup { sub: data.sub_key(&faction, &sub), faction, team, color, level, control: control.into(), name, fleet: Default::default() }
            })
            .collect();
        let custom = clean_custom(&data, &self.custom());
        let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos() % 1_000_000_000).unwrap_or(1) as f64;
        self.invading = Some(index);
        self.bonus = if support > 1 { 250.0 * (support - 1) as f64 } else { 0.0 };
        actions.push(AppAction::Start { setup: Box::new(Setup { mode: Mode::War, map, seed: Some(seed), cap: 100.0, fleet_size: 100.0, custom, rules: Default::default(), balance: crate::store::balance(), tier: 0.0, players, tutorial: false }), after: Screen::Conquest });
    }

    pub fn conquest(&mut self, ctx: &egui::Context, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        let data = self.data.clone();
        let mut g = self.campaign();
        self.galaxy_pick = self.galaxy_pick.min(g.systems.len().saturating_sub(1));
        let can = reachable(&g);
        let left = g.systems.iter().filter(|s| s.owner != "player").count();
        let galaxies = self.galaxies();
        let (mut attack, mut restart, mut changed) = (false, None, false);
        let height = (ctx.content_rect().height() - 220.0).clamp(240.0, 420.0);
        let pick = self.galaxy_pick;
        let mut new_pick = None;
        panel(ctx, "conquest", 820.0, |ui| {
            title(ui, "Galaxy conquest");
            ui.label(if left > 0 { format!("{}: take a system next to one you hold. {left} to go.", g.name) } else { "The galaxy is yours.".into() });
            let (response, pointer) = galaxy_chart(ui, &data, &g, pick, &can, height);
            if let Some((_, _, Some(hit))) = pointer.filter(|_| response.clicked()) {
                new_pick = Some(hit);
            }
            if let Some(s) = g.systems.get(pick) {
                let held = match s.owner.as_str() {
                    "player" => "yours".to_string(),
                    "neutral" => format!("unclaimed · {}", s.level),
                    f => format!("{} · {}", data.factions[f].name, s.level),
                };
                ui.label(RichText::new(format!("{}: {held}", s.name)).strong());
            }
            ui.horizontal(|ui| {
                attack = ui.add_enabled(can.contains(&pick), egui::Button::new("Attack")).clicked();
                egui::ComboBox::from_id_salt("myfaction").selected_text(data.factions[&g.faction].name.clone()).show_ui(ui, |ui| {
                    for (id, f) in &data.factions {
                        changed |= ui.selectable_value(&mut g.faction, id.clone(), &f.name).changed();
                    }
                });
                let sub = data.sub_key(&g.faction, &g.sub);
                egui::ComboBox::from_id_salt("mysub").selected_text(data.factions[&g.faction].subs[&sub].name.clone()).show_ui(ui, |ui| {
                    for (id, x) in &data.factions[&g.faction].subs {
                        if ui.selectable_label(*id == sub, &x.name).clicked() {
                            g.sub = id.clone();
                            changed = true;
                        }
                    }
                });
                let mode = sort_mode(&self.store, "galaxies");
                let ordered = arrange(&self.store, "galaxies", galaxies.iter().map(|(id, v)| SortRow { item: id, name: v.name.clone(), key: if mode == "systems" { -(v.systems.len() as f64) } else { 0.0 }, text: String::new() }).collect());
                egui::ComboBox::from_id_salt("which").selected_text(g.name.clone()).show_ui(ui, |ui| {
                    for row in &ordered {
                        if ui.selectable_label(*row.item == g.id, &row.name).clicked() {
                            restart = Some(row.item.clone());
                        }
                    }
                });
                sort_bar(ui, &self.store, "galaxies", "Order galaxies by");
                if ui.button("Start over").clicked() {
                    restart = Some(if galaxies.contains_key(&g.id) { g.id.clone() } else { "default".into() });
                }
                if ui.button("Back").clicked() {
                    *screen = Screen::Main;
                }
            });
        });
        if let Some(p) = new_pick {
            self.galaxy_pick = p;
        }
        if changed {
            self.store.set("campaign", &g);
        }
        if let Some(id) = restart {
            let mut next = galaxies[&id].clone();
            next.faction = g.faction.clone();
            next.sub = g.sub.clone();
            self.store.set("campaign", &next);
            self.galaxy_pick = 0;
        } else if attack {
            self.invade(&g, self.galaxy_pick, actions);
        }
    }

    // ------------------------------------------------ galaxy editor
    pub fn galaxy(&mut self, ctx: &egui::Context, screen: &mut Screen) {
        let data = self.data.clone();
        let mut g = self.galaxy.take().unwrap_or_else(|| {
            let mut g = default_galaxy(&data);
            g.id = new_id("galaxy");
            g.name = "My galaxy".into();
            g
        });
        self.galaxy_pick = self.galaxy_pick.min(g.systems.len().saturating_sub(1));
        let mut saved: IndexMap<String, Galaxy> = self.store.get("galaxies").unwrap_or_default();
        let maps = all_maps(&data, &self.store);
        let (mut save, mut play, mut fresh) = (false, false, false);
        let (mut load, mut remove, mut import) = (None, None, None);
        let mut share = std::mem::take(&mut self.share);
        let height = (ctx.content_rect().height() - 120.0).min(480.0);
        panel(ctx, "galaxy", 960.0, |ui| {
            title(ui, "Galaxy editor");
            ui.horizontal_top(|ui| {
                let mut shown = None;
                ui.allocate_ui(vec2(560.0, height), |ui| {
                    shown = Some(galaxy_chart(ui, &data, &g, self.galaxy_pick, &[], height));
                });
                if let Some((response, pointer)) = shown {
                    if let Some((x, y, hit)) = pointer {
                        if response.drag_started() || response.clicked() {
                            match (self.galaxy_mode, hit) {
                                ("add", None) if response.clicked() => {
                                    g.systems.push(StarSystem { name: format!("System {}", g.systems.len() + 1), x, y, owner: "neutral".into(), level: "normal".into(), map: "duel".into(), env: "azure".into() });
                                    self.galaxy_pick = g.systems.len() - 1;
                                }
                                ("lane", Some(hit)) if response.clicked() => {
                                    let a = self.galaxy_pick;
                                    match g.lanes.iter().position(|l| (l[0] == a && l[1] == hit) || (l[1] == a && l[0] == hit)) {
                                        Some(i) => {
                                            g.lanes.remove(i);
                                        }
                                        None if hit != a => g.lanes.push([a, hit]),
                                        None => {}
                                    }
                                    self.galaxy_pick = hit;
                                }
                                ("remove", Some(hit)) if response.clicked() => {
                                    g.systems.remove(hit);
                                    g.lanes.retain(|l| l[0] != hit && l[1] != hit);
                                    for v in g.lanes.iter_mut().flatten() {
                                        if *v > hit {
                                            *v -= 1;
                                        }
                                    }
                                    self.galaxy_pick = 0;
                                }
                                (_, Some(hit)) => {
                                    self.galaxy_pick = hit;
                                    if response.drag_started() && self.galaxy_mode == "move" {
                                        self.dragging = Some(hit);
                                    }
                                }
                                _ => {}
                            }
                        }
                        if let Some(s) = self.dragging.filter(|_| response.dragged()).and_then(|i| g.systems.get_mut(i)) {
                            (s.x, s.y) = (x, y);
                        }
                    }
                    if response.drag_stopped() {
                        self.dragging = None;
                    }
                }
                ui.vertical(|ui| {
                    ui.set_width(320.0);
                    ui.horizontal(|ui| {
                        ui.label("Galaxy name");
                        ui.add(egui::TextEdit::singleline(&mut g.name).char_limit(24));
                    });
                    ui.horizontal_wrapped(|ui| {
                        for (v, label) in [("move", "Select / move"), ("add", "Add system"), ("lane", "Link"), ("remove", "Remove")] {
                            if ui.selectable_label(self.galaxy_mode == v, label).clicked() {
                                self.galaxy_mode = v;
                            }
                        }
                    });
                    ui.label(RichText::new("“Link” joins the selected system to the next one you click (again to unlink).").small().weak());
                    if let Some(s) = g.systems.get_mut(self.galaxy_pick) {
                        crate::menu::section(ui, "Selected system");
                        ui.horizontal(|ui| {
                            ui.label("Name");
                            ui.add(egui::TextEdit::singleline(&mut s.name).char_limit(24));
                        });
                        let mut owners: Vec<(String, String)> = vec![("player".into(), "You".into()), ("neutral".into(), "Nobody".into())];
                        owners.extend(data.factions.iter().map(|(k, f)| (k.clone(), f.name.clone())));
                        let lists: [(&str, &mut String, Vec<(String, String)>); 4] = [
                            ("Held by", &mut s.owner, owners),
                            ("Defence", &mut s.level, ["easy", "normal", "hard"].map(|v| (v.to_string(), v.to_string())).to_vec()),
                            ("Battle map", &mut s.map, maps.iter().map(|(k, m)| (k.clone(), m.name.clone())).collect()),
                            ("Sky", &mut s.env, ENVS.map(|e| (e.0.to_string(), e.1.to_string())).to_vec()),
                        ];
                        for (label, value, choices) in lists {
                            let text = choices.iter().find(|c| c.0 == *value).map_or_else(String::new, |c| c.1.clone());
                            egui::ComboBox::from_label(label).selected_text(text).show_ui(ui, |ui| {
                                for (id, name) in choices {
                                    ui.selectable_value(value, id, name);
                                }
                            });
                        }
                    }
                    ui.horizontal(|ui| {
                        save = ui.button("Save").clicked();
                        play = ui.button("Save and conquer").clicked();
                        fresh = ui.button("New").clicked();
                        if ui.button("Back").clicked() {
                            *screen = Screen::Editors;
                        }
                    });
                    crate::menu::section(ui, "Your galaxies");
                    let mode = sort_mode(&self.store, "galaxies");
                    let rows = arrange(&self.store, "galaxies", saved.iter().map(|(k, v)| SortRow { item: k, name: v.name.clone(), key: if mode == "systems" { -(v.systems.len() as f64) } else { 0.0 }, text: String::new() }).collect());
                    if rows.len() > 1 {
                        sort_bar(ui, &self.store, "galaxies", "Sort");
                    }
                    (load, remove) = Self::library(ui, rows.iter().map(|r| (r.item, r.name.as_str())), Some(g.id.as_str()));
                    import = Self::share_box(ui, &mut share, || serde_json::json!({ "galaxy": g }).to_string());
                });
            });
        });
        self.share = share;
        if save || play {
            saved.insert(g.id.clone(), clean_galaxy(&data, &g));
            self.store.set("galaxies", &saved);
        }
        if play {
            self.store.set("campaign", &clean_galaxy(&data, &g));
            self.galaxy_pick = 0;
            *screen = Screen::Conquest;
        }
        if fresh {
            g = clean_galaxy(&data, &Galaxy { id: new_id("galaxy"), name: "New galaxy".into(), ..Galaxy::default() });
            self.galaxy_pick = 0;
            self.galaxy_mode = "add";
        }
        if let Some(id) = load {
            g = clean_galaxy(&data, &saved[&id]);
            self.galaxy_pick = 0;
        }
        if let Some(id) = remove {
            saved.shift_remove(&id);
            self.store.set("galaxies", &saved);
        }
        if let Some(text) = import {
            match serde_json::from_str::<serde_json::Value>(&text).ok().and_then(|v| serde_json::from_value::<Galaxy>(v["galaxy"].clone()).ok()) {
                Some(mut found) => {
                    found.id = new_id("galaxy");
                    g = clean_galaxy(&data, &found);
                    self.galaxy_pick = 0;
                }
                None => self.share = "That text could not be read.".into(),
            }
        }
        self.galaxy = Some(g);
    }
}
