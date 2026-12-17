//! Game content: the same JSON files the browser game is built from, built into the program.
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WeaponType {
    #[default]
    Pulse,
    Plasma,
    Bullet,
    Beam,
    Missile,
    Bomb,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum DamageType {
    #[default]
    Thermal,
    Plasma,
    Kinetic,
    Explosive,
    Ion,
}

impl DamageType {
    /// multipliers against [shield, armour, hull]
    pub fn table(self) -> [f64; 3] {
        match self {
            DamageType::Kinetic => [0.7, 1.0, 1.3],
            DamageType::Thermal => [1.0, 1.3, 1.0],
            DamageType::Plasma => [1.25, 1.0, 0.95],
            DamageType::Explosive => [0.7, 1.3, 1.3],
            DamageType::Ion => [1.75, 0.7, 0.7],
        }
    }
}

#[derive(Clone, Copy, Default, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Effects {
    pub burn: f64,
    pub slow: f64,
    pub armor_shred: f64,
    pub jam: f64,
    pub drain: f64,
    pub pierce: bool,
}

#[derive(Clone, Default, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Visual {
    pub color: [f32; 3],
    pub trail: Option<[f32; 3]>,
    pub glow: f32,
    pub width: f32,
    pub length: f32,
    pub impact: f32,
    pub light: f32,
}

fn all_ones() -> [f64; 4] {
    [1.0; 4]
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Weapon {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: WeaponType,
    pub damage_type: DamageType,
    pub damage: f64,
    pub cooldown: f64,
    pub range: f64,
    #[serde(default = "all_ones")]
    pub vs: [f64; 4],
    #[serde(default)]
    pub arc: f64,
    #[serde(default)]
    pub speed: f64,
    #[serde(default)]
    pub spread: f64,
    #[serde(default)]
    pub burst: f64,
    #[serde(default)]
    pub burst_gap: f64,
    #[serde(default)]
    pub splash: f64,
    #[serde(default)]
    pub tracking: f64,
    #[serde(default)]
    pub duration: f64,
    #[serde(default)]
    pub effects: Effects,
    #[serde(default)]
    pub visual: Visual,
    #[serde(default)]
    pub through: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Mount {
    pub weapon: String,
    pub at: [f64; 3],
}

#[derive(Clone, Copy, Default, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Cost {
    pub alloy: f64,
    pub flux: f64,
    pub data: f64,
    pub favor: f64,
}

#[derive(Clone, Copy, Default, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Aura {
    pub radius: f64,
    pub recharge: f64,
    pub repair: f64,
    pub slow: f64,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Income {
    pub alloy: f64,
    pub flux: f64,
}

/// A ship or structure as written in the data files.
#[derive(Clone, Default, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Unit {
    pub name: String,
    pub role: String,
    pub kind: String,
    pub faction: String,
    pub model: String,
    pub info: String,
    pub size: String,
    pub fighter: bool,
    pub squad: f64,
    pub hull: f64,
    pub armor: f64,
    pub shield: f64,
    pub shield_regen: f64,
    pub speed: f64,
    pub turn: f64,
    pub accel: f64,
    pub radius: f64,
    pub sight: f64,
    pub cost: Option<Cost>,
    pub build_time: f64,
    pub built_at: String,
    pub weapons: Vec<Mount>,
    /// special equipment of a designed ship
    pub systems: Vec<String>,
    pub hardpoints: u32,
    pub aura: Option<Aura>,
    pub capture: Option<f64>,
    pub ram: Option<f64>,
    pub cloud: bool,
    pub stealth: bool,
    pub per: Option<f64>,
    pub power: Option<f64>,
    pub build_range: Option<f64>,
    pub income: Option<Income>,
    pub data_rate: Option<f64>,
    /// a steady income, wherever the building stands
    pub trade: Option<f64>,
    pub trade_flux: Option<f64>,
    pub limit: Option<f64>,
    pub extracts: Option<String>,
    pub rate: Option<f64>,
    pub salvage: Option<f64>,
    pub reach: Option<f64>,
    pub requires: Option<String>,
    /// only on ships made in the ship builder
    pub design: Option<Design>,
    pub tune: Option<Tune>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Design {
    pub hull: String,
    pub wings: String,
    pub engines: u32,
    pub length: f64,
    pub width: f64,
    pub turrets: u32,
    pub detail: u32,
    pub prow: String,
    pub fins: String,
    pub paint: String,
    pub height: f64,
    #[serde(rename = "engineSize")]
    pub engine_size: f64,
    pub spikes: u32,
    pub plates: u32,
    pub trim: u32,
    pub wings2: String,
    pub tower: String,
    #[serde(rename = "engineLayout")]
    pub engine_layout: String,
    pub pods: u32,
    pub size: f64,
    pub nose: f64,
    pub tail: f64,
    #[serde(rename = "wingSpan")]
    pub wing_span: f64,
    #[serde(rename = "wingChord")]
    pub wing_chord: f64,
    #[serde(rename = "wingPos")]
    pub wing_pos: f64,
    #[serde(rename = "wingLift")]
    pub wing_lift: f64,
    pub sweep: f64,
    pub dihedral: f64,
    #[serde(rename = "wing2Size")]
    pub wing2_size: f64,
    #[serde(rename = "wing2Pos")]
    pub wing2_pos: f64,
    #[serde(rename = "wing2Lift")]
    pub wing2_lift: f64,
    #[serde(rename = "prowSize")]
    pub prow_size: f64,
    #[serde(rename = "finSize")]
    pub fin_size: f64,
    #[serde(rename = "towerSize")]
    pub tower_size: f64,
    #[serde(rename = "towerPos")]
    pub tower_pos: f64,
    #[serde(rename = "podSize")]
    pub pod_size: f64,
    #[serde(rename = "podSpread")]
    pub pod_spread: f64,
    #[serde(rename = "engineSpread")]
    pub engine_spread: f64,
}
impl Default for Design {
    fn default() -> Design {
        Design { hull: "needle".into(), wings: "swept".into(), engines: 2, length: 1.0, width: 1.0, turrets: 0, detail: 1, prow: "none".into(), fins: "none".into(), paint: "faction".into(), height: 1.0, engine_size: 1.0, spikes: 0, plates: 0, trim: 1,
            wings2: "none".into(), tower: "none".into(), engine_layout: "row".into(), pods: 0, size: 1.0, nose: 1.0, tail: 1.0, wing_span: 1.0, wing_chord: 1.0, wing_pos: 0.0, wing_lift: 0.0, sweep: 0.0, dihedral: 0.0,
            wing2_size: 0.6, wing2_pos: 1.2, wing2_lift: 0.0, prow_size: 1.0, fin_size: 1.0, tower_size: 1.0, tower_pos: 0.0, pod_size: 1.0, pod_spread: 1.0, engine_spread: 1.0 }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Tune {
    pub armor: f64,
    pub shield: f64,
    pub speed: f64,
    pub agility: f64,
    pub sensors: f64,
}
impl Default for Tune {
    fn default() -> Tune {
        Tune { armor: 1.0, shield: 1.0, speed: 1.0, agility: 1.0, sensors: 1.0 }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Ability {
    pub name: String,
    pub text: String,
    pub flux: f64,
    pub cooldown: f64,
    pub radius: f64,
    pub effect: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sub {
    pub name: String,
    pub unit: String,
    pub passive: String,
    pub ability: Ability,
    #[serde(default)]
    pub durability: f64,
    #[serde(default)]
    pub fleet_durability: f64,
    #[serde(default)]
    pub salvage: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Faction {
    pub name: String,
    pub tech: String,
    pub hull: [f32; 3],
    pub color: usize,
    pub favor: String,
    pub source: String,
    pub doctrine: String,
    pub blurb: String,
    pub units: Vec<String>,
    pub weapon_color: [f32; 3],
    pub subs: IndexMap<String, Sub>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Tier {
    pub name: String,
    pub text: String,
    pub stats: IndexMap<String, f64>,
    pub add: IndexMap<String, f64>,
    pub aura: IndexMap<String, f64>,
    pub weapon: IndexMap<String, f64>,
    pub weapon_add: IndexMap<String, f64>,
    pub only: Option<WeaponType>,
    pub cost_scale: Option<f64>,
    pub flags: Vec<String>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub z: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Node {
    pub x: f64,
    pub z: f64,
    pub kind: String,
    pub amount: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Objective {
    pub x: f64,
    pub z: f64,
    pub kind: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Map {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub size: f64,
    #[serde(default)]
    pub env: String,
    #[serde(default)]
    pub seed: Option<f64>,
    pub starts: Vec<Point>,
    #[serde(default)]
    pub nodes: Vec<Node>,
    #[serde(default)]
    pub objectives: Vec<Objective>,
}

#[derive(Clone, Debug)]
pub struct Data {
    pub ships: IndexMap<String, Unit>,
    pub structures: IndexMap<String, Unit>,
    pub weapons: IndexMap<String, Weapon>,
    pub factions: IndexMap<String, Faction>,
    pub upgrades: IndexMap<String, Vec<Tier>>,
    pub maps: IndexMap<String, Map>,
}

impl Data {
    pub fn load() -> Data {
        fn read<T: serde::de::DeserializeOwned>(name: &str, text: &str) -> T {
            serde_json::from_str(text).unwrap_or_else(|e| panic!("data/{name}.json: {e}"))
        }
        Data {
            ships: read("ships", include_str!("../../data/ships.json")),
            structures: read("structures", include_str!("../../data/structures.json")),
            weapons: read("weapons", include_str!("../../data/weapons.json")),
            factions: read("factions", include_str!("../../data/factions.json")),
            upgrades: read("upgrades", include_str!("../../data/upgrades.json")),
            maps: read("maps", include_str!("../../data/maps.json")),
        }
    }

    /// the sub-faction a key names, falling back to the faction's first
    pub fn sub_key(&self, faction: &str, sub: &str) -> String {
        let subs = &self.factions[faction].subs;
        if subs.contains_key(sub) {
            sub.to_string()
        } else {
            subs.keys().next().unwrap().clone()
        }
    }
    pub fn sub(&self, faction: &str, sub: &str) -> &Sub {
        let subs = &self.factions[faction].subs;
        subs.get(sub).unwrap_or_else(|| &subs[0])
    }
}
