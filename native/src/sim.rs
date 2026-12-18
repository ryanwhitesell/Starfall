//! Game rules only: fixed 30 Hz step, no window, no drawing.
//! A line-for-line port of the browser game's sim.js, so the same setup and commands
//! produce the same battle in both.
use crate::ai::Commander;
use crate::data::*;
use crate::dmath::*;
use crate::powers;
use crate::tech::{self, flag, Base, Def, Has, Levels, DOCTRINE_COST, TIERS};
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::rc::Rc;

pub const DT: f64 = 1.0 / 30.0;
pub const STRIKE_FLUX: f64 = 200.0;
pub const STRIKE_COOLDOWN: f64 = 90.0;
pub const STRIKE_DELAY: f64 = 2.5;
/// large ships are not launched by the yard: they wait in hyperspace until their owner drops them in
pub const WARP_DELAY: f64 = 2.5;
pub const WARP_KEEP_OUT: f64 = 150.0;
/// repairs, ordered by the player: a share of a thing's health comes back each second, for alloy
/// selling a finished building returns this share of what it cost; headquarters cannot be sold
pub const SELL: f64 = 0.5;
const REPAIR_RATE: f64 = 0.035;
const REPAIR_SHARE: f64 = 0.3;
const REPAIR_BASE: f64 = 0.05;
const REPAIR_QUIET: f64 = 3.0;
pub const WARP_CHARGE: f64 = 1.5;
pub const STRIKE_RADIUS: f64 = 34.0;
const STRIKE_DAMAGE: f64 = 900.0;
const CELL: f64 = 40.0;
const FX_BUDGET: i32 = 240;
pub const DETECT: f64 = 30.0;

// ---------------------------------------------------------------- setup and commands
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PlayerSetup {
    pub faction: String,
    #[serde(default)]
    pub sub: String,
    pub team: i32,
    #[serde(default)]
    pub color: usize,
    #[serde(default)]
    pub level: String,
    pub control: String,
    #[serde(default)]
    pub name: String,
    /// fleet battles: squads of each ship type; empty for the standard mix
    #[serde(default)]
    pub fleet: std::collections::BTreeMap<String, f64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    War,
    Fleet,
    Range,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Custom {
    pub weapons: IndexMap<String, Weapon>,
    pub ships: IndexMap<String, Unit>,
}

/// the browser sends `null` when no balance file is loaded
fn nullable<'de, D: serde::Deserializer<'de>>(d: D) -> Result<tech::Balance, D::Error> {
    Ok(Option::<tech::Balance>::deserialize(d)?.unwrap_or_default())
}

/// match rules chosen on the setup screen; `bonus` is one percentage per player
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Rules {
    pub alloy: f64,
    pub flux: f64,
    pub data: f64,
    pub income: f64,
    pub richness: f64,
    pub build: f64,
    pub research: f64,
    pub squads: f64,
    pub tier: f64,
    /// 1 lets players build off their allies' buildings, 0 does not
    pub allies: f64,
    /// 1 ends the game when the headquarters falls; 0 needs every building that is not a defence destroyed
    pub short: f64,
    pub bonus: Vec<f64>,
}
impl Default for Rules {
    fn default() -> Rules {
        Rules { alloy: 600.0, flux: 150.0, data: 0.0, income: 100.0, richness: 100.0, build: 100.0, research: 100.0, squads: 1.0, tier: 0.0, allies: 1.0, short: 0.0, bonus: vec![100.0; 8] }
    }
}
impl Rules {
    /// least, most and standard value of each setting, in the order of the fields above
    pub const LIMITS: [(f64, f64); 11] = [(0.0, 20000.0), (0.0, 10000.0), (0.0, 5000.0), (25.0, 400.0), (25.0, 400.0), (50.0, 400.0), (50.0, 400.0), (1.0, 6.0), (0.0, 3.0), (0.0, 1.0), (0.0, 1.0)];
    pub fn clean(&self) -> Rules {
        let standard = Rules::default();
        let one = |v: f64, d: f64, (lo, hi): (f64, f64)| (if v.is_finite() { v } else { d }).floor().clamp(lo, hi);
        let l = Rules::LIMITS;
        Rules {
            alloy: one(self.alloy, standard.alloy, l[0]),
            flux: one(self.flux, standard.flux, l[1]),
            data: one(self.data, standard.data, l[2]),
            income: one(self.income, standard.income, l[3]),
            richness: one(self.richness, standard.richness, l[4]),
            build: one(self.build, standard.build, l[5]),
            research: one(self.research, standard.research, l[6]),
            squads: one(self.squads, standard.squads, l[7]),
            tier: one(self.tier, standard.tier, l[8]),
            allies: one(self.allies, standard.allies, l[9]),
            short: one(self.short, standard.short, l[10]),
            bonus: (0..8).map(|i| self.bonus.get(i).filter(|v| v.is_finite()).map_or(100.0, |v| v.round().clamp(50.0, 200.0))).collect(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    #[serde(default)]
    pub mode: Mode,
    pub map: Map,
    #[serde(default)]
    pub seed: Option<f64>,
    #[serde(default)]
    pub cap: f64,
    #[serde(default)]
    pub fleet_size: f64,
    #[serde(default)]
    pub custom: Custom,
    #[serde(default, deserialize_with = "nullable")]
    pub balance: tech::Balance,
    pub players: Vec<PlayerSetup>,
    #[serde(default)]
    pub tutorial: bool,
    /// fleet battles: the upgrade level every ship starts with
    #[serde(default)]
    pub tier: f64,
    #[serde(default)]
    pub rules: Rules,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum OrderKind {
    Idle,
    Move,
    AttackMove,
    Attack,
}

#[derive(Clone, Copy, Debug)]
pub struct Order {
    pub kind: OrderKind,
    pub x: f64,
    pub z: f64,
    pub target: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum Action {
    Move { ids: Vec<u32>, x: f64, z: f64 },
    AttackMove { ids: Vec<u32>, x: f64, z: f64 },
    Attack { ids: Vec<u32>, target: u32 },
    Stop { ids: Vec<u32> },
    Rally { ids: Vec<u32>, x: f64, z: f64 },
    Build { kind: String, x: f64, z: f64 },
    Produce { id: u32, unit: String },
    Unqueue { id: u32 },
    Cancel { id: u32 },
    Sell { ids: Vec<u32> },
    Research { key: String },
    Unresearch { key: String },
    Strike { x: f64, z: f64 },
    Ability { x: f64, z: f64 },
    Warpin { unit: String, x: f64, z: f64 },
    Resign,
    Repair { ids: Vec<u32>, on: bool },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Command {
    pub p: usize,
    pub action: Action,
}

// ---------------------------------------------------------------- things in the world
#[derive(Clone)]
pub struct ShipGun {
    pub w: Rc<Weapon>,
    pub at: [f64; 3],
    pub cd: f64,
    pub burst: i32,
    pub gap: f64,
    pub target: u32,
}

#[derive(Clone)]
pub struct QueueItem {
    pub ty: usize,
    pub n: f64,
    pub cost: Cost,
}

pub struct Ship {
    pub id: u32,
    pub p: usize,
    pub side: i32,
    pub ty: usize,
    pub def: Rc<Def>,
    pub squad: u32,
    pub alive: bool,
    pub x: f64,
    pub z: f64,
    pub y: f64,
    pub heading: f64,
    pub progress: f64,
    pub queue: Option<Vec<QueueItem>>,
    pub work: f64,
    pub work2: f64,
    pub rally: Option<(f64, f64)>,
    pub node: Option<usize>,
    pub wreck: Option<(f64, f64)>,
    pub px: f64,
    pub pz: f64,
    pub ph: f64,
    pub speed: f64,
    pub bank: f64,
    pub pbank: f64,
    pub hull: f64,
    pub armor: f64,
    pub shield: f64,
    pub off_x: f64,
    pub off_z: f64,
    pub order: Order,
    pub target: u32,
    pub scan: f64,
    pub break_time: f64,
    pub break_dir: f64,
    pub last_hit: f64,
    pub repairing: bool,
    pub shield_flash: f64,
    pub shield_dx: f64,
    pub shield_dz: f64,
    pub cloak: bool,
    pub cloak_time: f64,
    pub fired: f64,
    pub spotted: f64,
    pub group: bool,
    pub frenzy: f64,
    pub weak: f64,
    pub marked: f64,
    pub jam_at: f64,
    pub ram_cd: f64,
    pub stood: bool,
    pub life: f64,
    pub temporary: bool,
    pub burn: f64,
    pub burn_time: f64,
    pub burn_by: i32,
    pub slow: f64,
    pub slow_time: f64,
    pub shred: f64,
    pub stun: f64,
    pub pulse: f64,
    pub guns: Vec<ShipGun>,
}

pub struct Squad {
    pub p: usize,
    pub ty: usize,
    pub members: Vec<u32>,
}

pub struct Player {
    pub id: usize,
    pub faction: String,
    pub sub: String,
    pub roster: Vec<usize>,
    pub ability_ready: f64,
    pub side: i32,
    pub control: String,
    pub level: String,
    pub alive: bool,
    pub alloy: f64,
    pub flux: f64,
    pub data: f64,
    pub favor: f64,
    pub alloy_rate: f64,
    pub flux_rate: f64,
    pub data_rate: f64,
    pub favor_rate: f64,
    pub supply: f64,
    pub draw: f64,
    pub power: f64,
    pub boost: f64,
    pub boost_ready: f64,
    pub strike_ready: f64,
    pub income: f64,
    /// income from the match rules and this player's bonus
    pub econ: f64,
    pub last_alert: f64,
    pub units: f64,
    pub queued: f64,
    pub kills: u32,
    pub lost: u32,
    pub levels: Levels,
    pub projects: Vec<Project>,
    pub has: Has,
    pub defs: Vec<Option<Rc<Def>>>,
    /// finished large ships waiting in hyperspace: (type, ships)
    pub reserve: Vec<(usize, f64)>,
}

pub struct Project {
    pub key: String,
    pub level: usize,
    pub work: f64,
    pub time: f64,
    pub cost: Cost,
}

pub struct Shot {
    pub k: f64,
    pub cloud: bool,
    pub w: Rc<Weapon>,
    pub p: usize,
    pub side: i32,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub px: f64,
    pub py: f64,
    pub pz: f64,
    pub vx: f64,
    pub vy: f64,
    pub vz: f64,
    pub life: f64,
    pub target: u32,
    pub age: f64,
    pub dead: bool,
    pub passed: Vec<u32>,
    pub homing: bool,
}

pub struct Beam {
    pub k: f64,
    pub w: Rc<Weapon>,
    pub ship: u32,
    pub p: usize,
    pub side: i32,
    pub target: u32,
    pub at: [f64; 3],
    pub time: f64,
    pub tick: u32,
}

pub struct Zone {
    pub p: usize,
    pub side: i32,
    pub x: f64,
    pub z: f64,
    pub radius: f64,
    pub dps: f64,
    pub time: f64,
    pub damage_type: DamageType,
}

pub struct Wreck {
    pub x: f64,
    pub z: f64,
    pub alloy: f64,
    pub age: f64,
    pub ty: Option<usize>,
}

pub struct Strike {
    pub p: usize,
    pub side: i32,
    pub x: f64,
    pub z: f64,
    pub time: f64,
}

/// a ship on its way out of light speed
pub struct Warp {
    pub p: usize,
    pub ty: usize,
    pub n: f64,
    pub x: f64,
    pub z: f64,
    pub time: f64,
}

pub struct Wall {
    pub p: usize,
    pub side: i32,
    pub ax: f64,
    pub az: f64,
    pub bx: f64,
    pub bz: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum FieldKind {
    Dome,
    Mark,
}

pub struct Field {
    pub kind: FieldKind,
    pub p: usize,
    pub side: i32,
    pub x: f64,
    pub z: f64,
    pub radius: f64,
    pub time: f64,
}

pub struct MapNode {
    pub x: f64,
    pub z: f64,
    pub gas: bool,
    pub amount: f64,
    pub max: f64,
    pub owner: u32,
}

pub struct MapObjective {
    pub x: f64,
    pub z: f64,
    pub relay: bool,
    pub owner: i32,
    pub claim: i32,
    pub progress: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Layer {
    Shield,
    Armor,
    Hull,
}

/// Things that happened, for effects, sound and messages.
pub enum Event {
    Fire { x: f64, y: f64, z: f64, angle: f64, w: Rc<Weapon> },
    Beam { x: f64, y: f64, z: f64, w: Rc<Weapon> },
    Hit { layer: Layer, x: f64, y: f64, z: f64, w: Rc<Weapon>, big: bool },
    Splash { x: f64, y: f64, z: f64, w: Rc<Weapon> },
    Death { x: f64, y: f64, z: f64, radius: f64, p: usize, cls: usize, heading: f64, speed: f64, model: String },
    Captured { x: f64, y: f64, z: f64, p: usize },
    Burst { x: f64, y: f64, z: f64, radius: f64 },
    Placed { x: f64, z: f64, p: usize },
    Ready { x: f64, z: f64, p: usize, radius: f64 },
    Research { p: usize, key: String, level: usize },
    StrikeWarn { x: f64, z: f64, p: usize },
    Reserve { p: usize, ty: usize },
    WarpWarn { x: f64, z: f64, p: usize, radius: f64 },
    WarpIn { x: f64, z: f64, p: usize, radius: f64, heading: f64 },
    Strike { x: f64, z: f64 },
    Eliminated { p: usize },
    CaptureSite { x: f64, z: f64, p: usize },
    Alert { p: usize, x: f64, z: f64 },
    Intercept { x: f64, y: f64, z: f64, tx: f64, ty: f64, tz: f64, w: Rc<Weapon> },
    Wall { x: f64, y: f64, z: f64 },
    Dodge { ship: u32 },
    Emp { x: f64, z: f64, radius: f64 },
    Ram { x: f64, y: f64, z: f64 },
    Ability { effect: String, x: f64, z: f64, radius: f64, p: usize },
}

/// what is doing the damage
struct Hit<'a> {
    damage_type: DamageType,
    vs: Option<[f64; 4]>,
    effects: Option<&'a Effects>,
    weapon: Option<&'a Rc<Weapon>>,
}

impl<'a> Hit<'a> {
    fn of(w: &'a Rc<Weapon>) -> Self {
        Hit { damage_type: w.damage_type, vs: Some(w.vs), effects: Some(&w.effects), weapon: Some(w) }
    }
    fn plain(damage_type: DamageType) -> Self {
        Hit { damage_type, vs: None, effects: None, weapon: None }
    }
}

/// what a yard would build
pub struct Offer {
    pub locked: String,
    pub n: f64,
    pub cost: Cost,
}

pub struct Placement {
    pub ok: bool,
    pub reason: String,
    pub x: f64,
    pub z: f64,
}

pub struct Sim {
    pub data: Rc<Data>,
    pub custom_weapons: Vec<(String, Weapon)>,
    pub balance: tech::Balance,
    pub base: Vec<Base>,
    pub type_of: HashMap<String, usize>,
    pub setup: Setup,
    pub war: bool,
    pub size: f64,
    pub cap: f64,
    pub time: f64,
    pub tick: u64,
    pub winner: i32,
    pub ships: Vec<Ship>,
    pub index: HashMap<u32, usize>,
    pub squads: HashMap<u32, Squad>,
    pub shots: Vec<Shot>,
    pub beams: Vec<Beam>,
    pub zones: Vec<Zone>,
    pub wrecks: Vec<Wreck>,
    pub strikes: Vec<Strike>,
    pub warps: Vec<Warp>,
    pub walls: Vec<Wall>,
    pub fields: Vec<Field>,
    pub events: Vec<Event>,
    pub nodes: Vec<MapNode>,
    pub objectives: Vec<MapObjective>,
    pub players: Vec<Player>,
    pub rnd: Rng,
    next_id: u32,
    next_squad: u32,
    fx_left: i32,
    half: f64,
    gw: usize,
    cells: Vec<Vec<u32>>,
    masks: Vec<u32>,
    used: Vec<usize>,
    captors: Vec<u32>,
    missiles: Vec<usize>,
    fleet_timer: f64,
    scavengers: bool,
    build_k: f64,
    research_k: f64,
    ally_build: bool,
    short_game: bool,
    commanders: Vec<Commander>,
}

impl Sim {
    pub fn new(data: Rc<Data>, setup: Setup) -> Sim {
        let custom_weapons: Vec<(String, Weapon)> = setup.custom.weapons.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        let custom_ships: Vec<(String, Unit)> = setup.custom.ships.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        let base = tech::base_defs(&data, &custom_ships);
        let type_of: HashMap<String, usize> = base.iter().enumerate().map(|(i, b)| (b.id.clone(), i)).collect();
        let war = setup.mode != Mode::Fleet;
        let balance = setup.balance.clean();
        let rules = setup.rules.clean();
        let tier = if setup.mode == Mode::Fleet { if setup.tier.is_finite() { setup.tier.floor().clamp(0.0, 3.0) as usize } else { 0 } } else { rules.tier as usize };
        let map = &setup.map;
        let cap = if setup.cap > 0.0 { setup.cap } else { 100.0 };
        let nodes = if war { map.nodes.iter().map(|n| { let amount = n.amount * rules.richness / 100.0; MapNode { x: n.x, z: n.z, gas: n.kind == "flux", amount, max: amount, owner: 0 } }).collect() } else { Vec::new() };
        let objectives = if war { map.objectives.iter().map(|o| MapObjective { x: o.x, z: o.z, relay: o.kind == "relay", owner: -1, claim: -1, progress: 0.0 }).collect() } else { Vec::new() };
        let players: Vec<Player> = setup
            .players
            .iter()
            .enumerate()
            .map(|(i, p)| {
                let sub = data.sub_key(&p.faction, &p.sub);
                let mut roster: Vec<usize> = data.factions[&p.faction].units.iter().map(|u| type_of[u]).collect();
                roster.push(type_of[&data.sub(&p.faction, &sub).unit]);
                Player {
                    id: i,
                    faction: p.faction.clone(),
                    sub,
                    roster,
                    ability_ready: 40.0,
                    side: p.team,
                    control: p.control.clone(),
                    level: if p.level.is_empty() { "normal".into() } else { p.level.clone() },
                    alive: p.control != "closed",
                    alloy: if war { (rules.alloy * rules.bonus[i] / 100.0).round() } else { 0.0 },
                    flux: if war { (rules.flux * rules.bonus[i] / 100.0).round() } else { 0.0 },
                    data: if war { (rules.data * rules.bonus[i] / 100.0).round() } else { 0.0 },
                    favor: 0.0,
                    alloy_rate: 0.0,
                    flux_rate: 0.0,
                    data_rate: 0.0,
                    favor_rate: 0.0,
                    supply: 0.0,
                    draw: 0.0,
                    power: 1.0,
                    boost: 0.0,
                    boost_ready: 0.0,
                    strike_ready: 0.0,
                    income: 1.0,
                    econ: rules.income * rules.bonus[i] / 10000.0,
                    last_alert: -9.0,
                    units: 0.0,
                    queued: 0.0,
                    kills: 0,
                    lost: 0,
                    levels: if tier > 0 { base.iter().filter(|b| !b.structure).map(|b| (b.id.clone(), tier)).collect() } else { Levels::new() },
                    projects: Vec::new(),
                    has: Has { types: vec![false; base.len()], ..Has::default() },
                    defs: vec![None; base.len()],
                    reserve: Vec::new(),
                }
            })
            .collect();
        let seed = setup.seed.or(map.seed).unwrap_or(1.0);
        let half = map.size + 80.0;
        let gw = ((half * 2.0) / CELL).ceil() as usize;
        let scavengers = players.iter().any(|p| p.sub == "barons");
        let size = map.size;
        let mut sim = Sim {
            data,
            custom_weapons,
            balance,
            base,
            type_of,
            war,
            size,
            cap,
            time: 0.0,
            tick: 0,
            winner: -1,
            ships: Vec::new(),
            index: HashMap::new(),
            squads: HashMap::new(),
            shots: Vec::new(),
            beams: Vec::new(),
            zones: Vec::new(),
            wrecks: Vec::new(),
            strikes: Vec::new(),
            warps: Vec::new(),
            walls: Vec::new(),
            fields: Vec::new(),
            events: Vec::new(),
            nodes,
            objectives,
            players,
            rnd: Rng::new(seed),
            next_id: 1,
            next_squad: 1,
            fx_left: FX_BUDGET,
            half,
            gw,
            cells: vec![Vec::new(); gw * gw],
            masks: vec![0; gw * gw],
            used: Vec::new(),
            captors: Vec::new(),
            missiles: Vec::new(),
            fleet_timer: 3.0,
            scavengers,
            build_k: rules.build / 100.0,
            ally_build: rules.allies >= 1.0,
            short_game: rules.short >= 1.0,
            research_k: rules.research / 100.0,
            commanders: Vec::new(),
            setup,
        };

        for p in 0..sim.players.len() {
            if !sim.players[p].alive || sim.setup.mode == Mode::Range {
                continue;
            }
            if !war {
                let size = if sim.setup.fleet_size > 0.0 { sim.setup.fleet_size } else { sim.cap };
                sim.fleet(p, size);
                continue;
            }
            let at = sim.setup.map.starts[p];
            let heading = sim.facing(p);
            let nexus = sim.type_of["nexus"];
            sim.add_squad(p, nexus, at.x, at.z, heading, 0.0, false);
            let first = sim.type_of[&sim.data.factions[&sim.players[p].faction].units[0]];
            // the first squad stands in front of the base; any more line up beside it
            for i in 0..rules.squads as usize {
                let side = if i % 2 != 0 { 1.0 } else { -1.0 };
                let off = if i > 0 { (i as f64 / 2.0).ceil() * 36.0 * side } else { 0.0 };
                sim.add_squad(p, first, at.x + dcos(heading) * 55.0 - dsin(heading) * off, at.z + dsin(heading) * 55.0 + dcos(heading) * off, heading, 0.0, false);
            }
        }
        if war {
            for p in 0..sim.players.len() {
                if sim.players[p].control == "ai" {
                    let c = Commander::new(&mut sim, p);
                    sim.commanders.push(c);
                }
            }
            sim.survey();
        }
        sim.rebuild_grid();
        sim
    }

    // ------------------------------------------------------------ small helpers
    pub fn facing(&self, p: usize) -> f64 {
        let s = self.setup.map.starts[p];
        datan2(-s.z, -s.x)
    }
    pub fn get(&self, id: u32) -> Option<usize> {
        self.index.get(&id).copied().filter(|&i| self.ships[i].alive)
    }
    pub fn type_id(&self, name: &str) -> Option<usize> {
        self.type_of.get(name).copied()
    }
    pub fn def(&mut self, p: usize, ty: usize) -> Rc<Def> {
        if let Some(d) = &self.players[p].defs[ty] {
            return d.clone();
        }
        let pl = &self.players[p];
        let d = Rc::new(tech::effective_def(&self.data, &self.base[ty], ty, &pl.faction, &pl.levels, &pl.has, &pl.sub, !self.war, &self.custom_weapons, &self.balance));
        self.players[p].defs[ty] = Some(d.clone());
        d
    }

    // ------------------------------------------------------------ spatial grid
    #[inline]
    fn cell_at(&self, v: f64) -> usize {
        clamp(((v + self.half) / CELL).trunc(), 0.0, (self.gw - 1) as f64) as usize
    }
    fn rebuild_grid(&mut self) {
        for &k in &self.used {
            self.cells[k].clear();
            self.masks[k] = 0;
        }
        self.used.clear();
        for i in 0..self.ships.len() {
            let (x, z, side) = (self.ships[i].x, self.ships[i].z, self.ships[i].side);
            let k = self.cell_at(z) * self.gw + self.cell_at(x);
            if self.cells[k].is_empty() {
                self.used.push(k);
            }
            self.cells[k].push(i as u32);
            self.masks[k] |= 1u32 << side;
        }
    }
    /// every ship within reach cells; `skip` leaves out cells holding only those sides
    pub fn near(&self, x: f64, z: f64, r: f64, skip: u32) -> Vec<u32> {
        let (x0, x1, z0, z1) = (self.cell_at(x - r), self.cell_at(x + r), self.cell_at(z - r), self.cell_at(z + r));
        let mut out = Vec::new();
        for cz in z0..=z1 {
            for cx in x0..=x1 {
                let k = cz * self.gw + cx;
                if self.masks[k] & !skip != 0 {
                    out.extend_from_slice(&self.cells[k]);
                }
            }
        }
        out
    }

    // ------------------------------------------------------------ tech
    fn refresh_tech(&mut self, p: usize) {
        self.players[p].defs.iter_mut().for_each(|d| *d = None);
        for i in 0..self.ships.len() {
            if self.ships[i].p != p {
                continue;
            }
            let ty = self.ships[i].ty;
            let def = self.def(p, ty);
            let s = &mut self.ships[i];
            let old = s.def.clone();
            s.hull *= def.u.hull / old.u.hull;
            s.armor *= def.u.armor / if old.u.armor == 0.0 { 1.0 } else { old.u.armor };
            s.shield *= def.u.shield / if old.u.shield == 0.0 { 1.0 } else { old.u.shield };
            for (i, g) in s.guns.iter_mut().enumerate() {
                g.w = def.guns[i].w.clone();
            }
            s.def = def;
        }
    }

    // ------------------------------------------------------------ creation
    #[allow(clippy::too_many_arguments)]
    pub fn add_squad(&mut self, p: usize, ty: usize, x: f64, z: f64, heading: f64, count: f64, temporary: bool) -> u32 {
        let def = self.def(p, ty);
        let squad = self.next_squad;
        self.next_squad += 1;
        let mut members = Vec::new();
        let (c, sn) = (dcos(heading), dsin(heading));
        let n = if count != 0.0 { count } else { def.u.squad };
        let mut i = 0.0;
        while i < n {
            // wedge formation; a single ship sits on the point itself
            let row = (i / 2.0f64).ceil();
            let side = if i as i64 % 2 != 0 { 1.0 } else { -1.0 };
            let gap = def.u.radius * 2.6;
            let fx = if n == 1.0 { 0.0 } else { -row * gap + gap * 1.5 };
            let fz = if n == 1.0 { 0.0 } else if i != 0.0 { side * row * gap } else { 0.0 };
            let sx = x + fx * c - fz * sn;
            let sz = z + fx * sn + fz * c;
            let height = (self.rnd.next() - 0.5) * if def.u.fighter { 7.0 } else { 3.0 };
            let y = if def.structure { -5.0 } else if def.u.role == "capital" { -2.0 } else { height };
            let id = self.next_id;
            self.next_id += 1;
            let scan = self.rnd.next() * 0.4;
            let break_dir = if self.rnd.next() < 0.5 { -1.0 } else { 1.0 };
            let pulse = self.rnd.next() * 6.0;
            let guns = def.guns.iter().map(|g| ShipGun { w: g.w.clone(), at: g.at, cd: 0.4 + self.rnd.next(), burst: 0, gap: 0.0, target: 0 }).collect();
            let queue = if def.structure && self.base[ty].unit.kind == "production" { Some(Vec::new()) } else { None };
            let ship = Ship {
                id,
                p,
                side: self.players[p].side,
                ty,
                def: def.clone(),
                squad,
                alive: true,
                x: sx,
                z: sz,
                y,
                heading,
                progress: 1.0,
                queue,
                work: 0.0,
                work2: 0.0,
                rally: None,
                node: None,
                wreck: None,
                px: sx,
                pz: sz,
                ph: heading,
                speed: 0.0,
                bank: 0.0,
                pbank: 0.0,
                hull: def.u.hull,
                armor: def.u.armor,
                shield: def.u.shield,
                off_x: fx,
                off_z: fz,
                order: Order { kind: OrderKind::Idle, x: sx, z: sz, target: 0 },
                target: 0,
                scan,
                break_time: 0.0,
                break_dir,
                last_hit: -99.0,
                repairing: false,
                shield_flash: 0.0,
                shield_dx: 0.0,
                shield_dz: 0.0,
                cloak: false,
                cloak_time: 0.0,
                fired: -99.0,
                spotted: -99.0,
                group: false,
                frenzy: 0.0,
                weak: 0.0,
                marked: 0.0,
                jam_at: 0.0,
                ram_cd: 0.0,
                stood: false,
                life: 0.0,
                temporary,
                burn: 0.0,
                burn_time: 0.0,
                burn_by: -1,
                slow: 0.0,
                slow_time: 0.0,
                shred: 0.0,
                stun: 0.0,
                pulse,
                guns,
            };
            self.index.insert(id, self.ships.len());
            self.ships.push(ship);
            members.push(id);
            if !def.structure && !temporary {
                self.players[p].units += 1.0;
            }
            i += 1.0;
        }
        self.squads.insert(squad, Squad { p, ty, members });
        squad
    }
    /// index of the first ship of a squad just made
    pub fn only(&self, squad: u32) -> usize {
        self.index[&self.squads[&squad].members[0]]
    }

    fn claim_node(&mut self, i: usize) {
        let s = &self.ships[i];
        let Some(extracts) = &s.def.u.extracts else { return };
        let gas = extracts == "flux";
        let (x, z, id) = (s.x, s.z, s.id);
        if let Some(n) = self.nodes.iter().position(|n| n.owner == 0 && n.gas == gas && dlen(n.x - x, n.z - z) < 1.0) {
            self.nodes[n].owner = id;
            self.ships[i].node = Some(n);
        }
    }

    /// a mixed battle group of about `size` ships, for fleet battles
    /// the ships the player chose, as (type, squads, most ships of that type); None for the standard mix
    fn chosen_fleet(&mut self, p: usize) -> Option<Vec<(usize, f64, f64)>> {
        if self.setup.players[p].fleet.is_empty() {
            return None;
        }
        let pick = self.setup.players[p].fleet.clone();
        let faction = self.players[p].faction.clone();
        let mut own: Vec<String> = self.setup.custom.ships.iter().filter(|(_, u)| u.faction == faction).map(|(id, _)| id.clone()).collect();
        own.sort_unstable();
        let mut all = self.players[p].roster.clone();
        all.extend(own.iter().filter_map(|id| self.type_id(id)));
        all.sort_by_key(|&ty| self.base[ty].unit.role != "capital");
        let mut plan = Vec::new();
        for ty in all {
            let squads = pick.get(&self.base[ty].id).map_or(0.0, |n| if n.is_finite() { n.floor().min(500.0) } else { 0.0 });
            if squads < 1.0 {
                continue;
            }
            let def = self.def(p, ty);
            plan.push((ty, squads, self.limit_of(&def)));
        }
        (!plan.is_empty()).then_some(plan)
    }

    fn fleet(&mut self, p: usize, size: f64) {
        let ids = self.players[p].roster.clone();
        let start = self.setup.map.starts[p];
        let heading = self.facing(p);
        let (c, s) = (dcos(heading), dsin(heading));
        let plan = match self.chosen_fleet(p) {
            Some(plan) => plan,
            None => {
                let mut plan = Vec::new();
                let share = [0.46, 0.18, 0.2, 0.13];
                let capitals = jround(size / 110.0).max(1.0);
                plan.push((ids[4], capitals, f64::INFINITY));
                for role in 0..4 {
                    let squad = self.def(p, ids[role]).u.squad;
                    plan.push((ids[role], jround((size * share[role]) / squad).max(1.0), f64::INFINITY));
                }
                if size >= 100.0 {
                    plan.push((ids[5], 1.0, f64::INFINITY));
                }
                plan
            }
        };
        let mut left = size.min(self.cap);
        let mut slot: f64 = 0.0;
        let per_row = (size / 4.0).sqrt().ceil() + 2.0;
        for (ty, squads, most) in plan {
            let mut i = 0.0;
            let mut have = 0.0;
            while i < squads && left > 0.0 && have < most {
                let def = self.def(p, ty);
                let n = def.u.squad.min(left).min(most - have);
                have += n;
                let row = (slot / per_row).floor();
                let col = slot % per_row;
                let fx = -row * 34.0;
                let fz = (col - (per_row - 1.0) / 2.0) * 34.0;
                slot += if def.u.role == "capital" { 2.0 } else { 1.0 };
                self.add_squad(p, ty, start.x * 0.82 + fx * c - fz * s, start.z * 0.82 + fx * s + fz * c, heading, n, false);
                left -= n;
                i += 1.0;
            }
        }
    }

    /// place one ship of a type (tutorial, firing range)
    pub fn spawn(&mut self, p: usize, ty: usize, x: f64, z: f64, heading: f64) {
        self.add_squad(p, ty, x, z, heading, 1.0, false);
    }

    // ------------------------------------------------------------ targeting
    /// nearest enemy worth shooting, searching outwards ring by ring
    fn find_target(&mut self, s: usize, range: f64, w: Option<&Weapon>, except: u32) -> Option<usize> {
        let (mut best, mut best_score, mut seen) = (None, f64::INFINITY, 0);
        let (sx, sz, side) = (self.ships[s].x, self.ships[s].z, self.ships[s].side);
        let keep = 1u32 << side;
        let cx = self.cell_at(sx) as i64;
        let cz = self.cell_at(sz) as i64;
        let rings = ((range + 24.0) / CELL).ceil() as i64;
        let gw = self.gw as i64;
        let time = self.time;
        for r in 0..=rings {
            for dz in -r..=r {
                let z = cz + dz;
                if z < 0 || z >= gw {
                    continue;
                }
                let step = if dz == -r || dz == r { 1 } else if r * 2 != 0 { r * 2 } else { 1 };
                let mut dx = -r;
                while dx <= r {
                    let x = cx + dx;
                    dx += step;
                    if x < 0 || x >= gw {
                        continue;
                    }
                    let k = (z * gw + x) as usize;
                    if self.masks[k] & !keep == 0 {
                        continue;
                    }
                    for n in 0..self.cells[k].len() {
                        let oi = self.cells[k][n] as usize;
                        let o = &mut self.ships[oi];
                        if o.side == side || !o.alive || o.id == except {
                            continue;
                        }
                        let (ox, oz) = (o.x - sx, o.z - sz);
                        let d = (ox * ox + oz * oz).sqrt();
                        if d > range + o.def.u.radius {
                            continue;
                        }
                        if o.cloak {
                            if d > DETECT + o.def.u.radius {
                                continue;
                            }
                            o.spotted = time;
                        }
                        seen += 1;
                        // prefer what this weapon is good against
                        let score = (d + 20.0) / (0.35 + w.map_or(1.0, |w| w.vs[o.def.cls])) * if o.def.structure && o.def.u.weapons.is_empty() { 1.8 } else { 1.0 };
                        if score < best_score {
                            best_score = score;
                            best = Some(oi);
                        }
                    }
                }
            }
            if best.is_some() && (seen > 40 || r >= 2) {
                break;
            }
        }
        best
    }

    // ------------------------------------------------------------ damage
    #[allow(clippy::too_many_arguments)]
    fn damage(&mut self, i: usize, amount: f64, hit: &Hit, from_x: f64, from_z: f64, x: f64, y: f64, z: f64, by: i32, quiet: bool) {
        let time = self.time;
        let s = &mut self.ships[i];
        if !s.alive {
            return;
        }
        let mult = hit.damage_type.table();
        let effects = hit.effects;
        let mut left = amount * hit.vs.map_or(1.0, |v| v[s.def.cls]) * if s.marked > 0.0 { 1.3 } else { 1.0 };
        let mut layer = Layer::Hull;
        s.last_hit = time;
        if s.shield > 0.0 {
            let vs_shield = mult[0] * effects.map_or(1.0, |e| if e.drain != 0.0 { e.drain } else { 1.0 });
            let dealt = left * vs_shield;
            if dealt <= s.shield {
                s.shield -= dealt;
                left = 0.0;
            } else {
                left -= s.shield / vs_shield;
                s.shield = 0.0;
            }
            layer = Layer::Shield;
            let mut d = dlen(from_x - s.x, from_z - s.z);
            if d == 0.0 {
                d = 1.0;
            }
            s.shield_flash = 1.0;
            s.shield_dx = (from_x - s.x) / d;
            s.shield_dz = (from_z - s.z) / d;
        }
        if left > 0.0 && effects.is_some_and(|e| e.pierce) {
            s.hull -= left * 0.5 * mult[2];
            left *= 0.5;
        }
        if left > 0.0 && s.armor > 0.0 {
            let m = mult[1] * (1.0 + s.shred);
            let dealt = left * m;
            if dealt <= s.armor {
                s.armor -= dealt;
                left = 0.0;
            } else {
                left -= s.armor / m;
                s.armor = 0.0;
            }
            layer = Layer::Armor;
        }
        if left > 0.0 {
            s.hull -= left * mult[2];
            layer = Layer::Hull;
        }
        if let Some(e) = effects {
            if e.armor_shred != 0.0 {
                s.shred = s.shred.max(e.armor_shred);
            }
            if e.slow != 0.0 {
                s.slow = e.slow;
                s.slow_time = 1.5;
            }
            if e.burn != 0.0 && layer != Layer::Shield {
                s.burn = e.burn;
                s.burn_time = 4.0;
                s.burn_by = by;
            }
            if e.jam != 0.0 && time >= s.jam_at {
                s.stun = s.stun.max(e.jam);
                s.jam_at = time + 2.5;
            }
        }
        if !quiet && self.fx_left > 0 {
            if let Some(w) = hit.weapon {
                self.fx_left -= 1;
                let big = s.def.cls > 0;
                self.events.push(Event::Hit { layer, x, y, z, w: w.clone(), big });
            }
        }
        let s = &self.ships[i];
        if s.def.structure {
            let (p, sx, sz) = (s.p, s.x, s.z);
            let pl = &mut self.players[p];
            if time - pl.last_alert > 1.0 {
                pl.last_alert = time;
                self.events.push(Event::Alert { p, x: sx, z: sz });
            }
            let pl = &mut self.players[p];
            if pl.has.flags & flag::OVERCHARGE != 0 && time >= pl.boost_ready {
                pl.boost = 10.0;
                pl.boost_ready = time + 60.0;
            }
        }
        let s = &mut self.ships[i];
        if s.hull <= 0.0 {
            if s.def.has(flag::LAST_STAND) && !s.stood {
                s.stood = true;
                s.hull = s.def.u.hull * 0.3;
            } else {
                self.kill(i, by);
            }
        }
    }

    /// damage every enemy of `side` in a circle, weaker towards the edge
    #[allow(clippy::too_many_arguments)]
    fn blast(&mut self, by: usize, side: i32, x: f64, z: f64, radius: f64, amount: f64, hit: &Hit, skip: Option<usize>) {
        for oi in self.near(x, z, radius + 24.0, 1u32 << side) {
            let oi = oi as usize;
            let o = &self.ships[oi];
            if !o.alive || o.side == side || Some(oi) == skip {
                continue;
            }
            let d = dlen(o.x - x, o.z - z) - o.def.u.radius;
            if d < radius {
                let (ox, oy, oz) = (o.x, o.y, o.z);
                self.damage(oi, amount * (1.0 - 0.6 * d.max(0.0) / radius), hit, x, z, ox, oy, oz, by as i32, true);
            }
        }
    }

    fn kill(&mut self, i: usize, by: i32) {
        let s = &mut self.ships[i];
        if !s.alive {
            return;
        }
        s.alive = false;
        let def = s.def.clone();
        let (p, side, x, y, z, heading, speed, ty, temporary, node) = (s.p, s.side, s.x, s.y, s.z, s.heading, s.speed, s.ty, s.temporary, s.node);
        let queued: f64 = s.queue.as_ref().map_or(0.0, |q| q.iter().map(|q| q.n).sum());
        if let Some(n) = node {
            self.nodes[n].owner = 0;
        }
        if !def.structure && !temporary {
            self.players[p].units -= 1.0;
            self.players[p].lost += 1;
        }
        self.players[p].queued -= queued;
        let model = if def.structure { format!("{}_{}", def.u.model, self.players[p].faction) } else { def.u.model.clone() };
        self.events.push(Event::Death { x, y, z, radius: def.u.radius, p, cls: def.cls, heading, speed, model });
        let value = def.u.cost.map_or(200.0, |c| c.alloy / def.u.squad);
        if by >= 0 && self.players[by as usize].side != side {
            let kills_source = self.data.factions[&self.players[by as usize].faction].source == "kills";
            let killer = &mut self.players[by as usize];
            killer.kills += 1;
            if kills_source {
                killer.favor += value / 45.0;
            }
        }
        if self.war && !def.structure && !temporary {
            self.wrecks.push(Wreck { x, z, alloy: value * 0.3, age: 0.0, ty: if def.cls < 2 { Some(ty) } else { None } });
            if self.wrecks.len() > 160 {
                self.wrecks.remove(0);
            }
            // salvage pirates sometimes take the ship instead of the scrap
            if def.cls < 2 {
                for n in 0..self.captors.len() {
                    let Some(&ci) = self.index.get(&self.captors[n]) else { continue };
                    let c = &self.ships[ci];
                    let reach = c.def.u.capture.unwrap_or(0.0);
                    if !c.alive || c.side == side || dlen(c.x - x, c.z - z) > reach {
                        continue;
                    }
                    let (owner, heist) = (c.p, c.def.has(flag::HEIST));
                    let pl = &self.players[owner];
                    if pl.units + pl.queued >= self.cap || self.rnd.next() > if heist { 0.3 } else { 0.12 } {
                        continue;
                    }
                    let squad = self.add_squad(owner, ty, x, z, heading, 1.0, false);
                    let prize = self.only(squad);
                    self.ships[prize].hull = self.ships[prize].def.u.hull * 0.6;
                    self.ships[prize].shield = 0.0;
                    self.events.push(Event::Captured { x, y, z, p: owner });
                    break;
                }
            }
        }
        if def.has(flag::EXPLODE) {
            self.events.push(Event::Burst { x, y, z, radius: 12.0 });
            self.blast(p, side, x, z, 12.0, 20.0, &Hit::plain(DamageType::Explosive), None);
        }
    }

    // ------------------------------------------------------------ economy, construction, research
    fn cost_of(def: &Def) -> Cost {
        def.u.cost.unwrap_or_default()
    }
    pub fn affords(&self, p: usize, c: &Cost) -> bool {
        let t = &self.players[p];
        t.alloy >= c.alloy && t.flux >= c.flux && t.data >= c.data && t.favor >= c.favor
    }
    /// alloy per point of health restored
    fn repair_price(u: &Unit) -> f64 {
        let alloy = u.cost.as_ref().map_or(0.0, |c| c.alloy);
        if alloy != 0.0 { alloy * REPAIR_SHARE / (u.hull + u.armor) } else { REPAIR_BASE }
    }

    /// what mending these would cost in all, how many need it and how many are being mended
    pub fn repair_quote(&self, ids: &[u32], p: usize) -> (f64, u32, u32) {
        let (mut alloy, mut hurt, mut going) = (0.0, 0, 0);
        for &id in ids {
            let Some(i) = self.get(id) else { continue };
            let s = &self.ships[i];
            if s.p != p || s.progress < 1.0 {
                continue;
            }
            let gap = s.def.u.hull - s.hull + (s.def.u.armor - s.armor);
            if gap > 0.5 {
                hurt += 1;
                alloy += gap * Self::repair_price(&s.def.u);
            }
            if s.repairing {
                going += 1;
            }
        }
        (alloy.round(), hurt, going)
    }

    fn pay(&mut self, p: usize, c: &Cost, k: f64) {
        let t = &mut self.players[p];
        t.alloy += c.alloy * k;
        t.flux += c.flux * k;
        t.data += c.data * k;
        t.favor += c.favor * k;
    }

    /// where may this structure go? extractors snap to a free resource field
    pub fn placement(&mut self, p: usize, ty: usize, mut x: f64, mut z: f64) -> Placement {
        let no = |reason: String, x: f64, z: f64| Placement { ok: false, reason, x, z };
        if !self.base[ty].structure || self.base[ty].id == "nexus" {
            return no("Cannot be built".into(), x, z);
        }
        let def = self.def(p, ty);
        let side = self.players[p].side;
        let extracts = def.u.extracts.clone();
        if let Some(kind) = &extracts {
            let gas = kind == "flux";
            let mut best = 34.0;
            let mut node = None;
            for (i, n) in self.nodes.iter().enumerate() {
                let d = dlen(n.x - x, n.z - z);
                if n.gas == gas && d < best {
                    best = d;
                    node = Some(i);
                }
            }
            let Some(node) = node else {
                return no(if gas { "Needs a nebula cloud" } else { "Needs an asteroid field" }.into(), x, z);
            };
            x = self.nodes[node].x;
            z = self.nodes[node].z;
            if self.nodes[node].owner != 0 {
                return no("Field already taken".into(), x, z);
            }
        }
        if x.abs() > self.size || z.abs() > self.size {
            return no("Outside the battle area".into(), x, z);
        }
        if let Some(limit) = def.u.limit.filter(|l| *l != 0.0) {
            let have = self.ships.iter().filter(|s| s.p == p && s.ty == ty).count() as f64;
            if have >= limit {
                return no(format!("Limit of {limit} reached"), x, z);
            }
        }
        let requires = def.u.requires.as_ref().and_then(|r| self.type_id(r));
        let mut supplied = false;
        let mut needs = def.u.requires.is_none();
        let extracting = extracts.is_some();
        for s in &self.ships {
            if !s.alive {
                continue;
            }
            if s.p == p && Some(s.ty) == requires && s.progress >= 1.0 {
                needs = true;
            }
            if !s.def.structure && !extracting {
                continue;
            }
            let d = dlen(s.x - x, s.z - z);
            if s.p == p {
                if s.def.structure && s.progress >= 1.0 && d < s.def.u.build_range.unwrap_or(0.0) {
                    supplied = true;
                } else if extracting && !s.def.structure && d < 45.0 {
                    supplied = true;
                }
            } else if self.ally_build && s.side == side && s.def.structure && s.progress >= 1.0 && d < s.def.u.build_range.unwrap_or(0.0) {
                supplied = true;
            } else if s.def.structure && s.side != side && d < 90.0 {
                return no("Too close to the enemy".into(), x, z);
            }
            if s.def.structure && d < s.def.u.radius + def.u.radius + 4.0 {
                return no("Blocked".into(), x, z);
            }
        }
        if !needs {
            return no(format!("Needs a {}", self.base[requires.unwrap_or(ty)].unit.name), x, z);
        }
        if !supplied {
            return no(if extracting { "Too far: send ships to the field" } else { "Too far from your base" }.into(), x, z);
        }
        if !extracting && self.nodes.iter().any(|n| dlen(n.x - x, n.z - z) < def.u.radius + 16.0) {
            return no("Blocked by a resource field".into(), x, z);
        }
        if !extracting && self.objectives.iter().any(|n| dlen(n.x - x, n.z - z) < def.u.radius + 20.0) {
            return no("Blocked by an objective".into(), x, z);
        }
        if !self.affords(p, &Self::cost_of(&def)) {
            return no("Not enough resources".into(), x, z);
        }
        Placement { ok: true, reason: String::new(), x, z }
    }

    fn build(&mut self, p: usize, ty: usize, x: f64, z: f64) {
        let at = self.placement(p, ty, x, z);
        if !at.ok {
            return;
        }
        let def = self.def(p, ty);
        self.pay(p, &Self::cost_of(&def), -1.0);
        let heading = self.facing(p);
        let squad = self.add_squad(p, ty, at.x, at.z, heading, 0.0, false);
        let i = self.only(squad);
        self.ships[i].progress = 0.0;
        self.ships[i].hull = def.u.hull * 0.25;
        self.ships[i].shield = 0.0;
        self.claim_node(i);
        self.events.push(Event::Placed { x: at.x, z: at.z, p });
    }

    /// how many of a type this player has, alive or on order
    fn owned(&self, p: usize, ty: usize) -> f64 {
        let mut n = 0.0;
        for s in &self.ships {
            if s.p != p {
                continue;
            }
            if s.ty == ty {
                n += 1.0;
            }
            if let Some(q) = &s.queue {
                n += q.iter().filter(|q| q.ty == ty).map(|q| q.n).sum::<f64>();
            }
        }
        n += self.players[p].reserve.iter().filter(|r| r.0 == ty).map(|r| r.1).sum::<f64>();
        n += self.warps.iter().filter(|w| w.p == p && w.ty == ty).map(|w| w.n).sum::<f64>();
        n
    }
    pub fn limit_of(&self, def: &Def) -> f64 {
        let per = if def.u.role == "capital" { Some(80.0) } else { def.u.per };
        match per {
            Some(per) if per != 0.0 => (self.cap / per).floor().max(1.0),
            _ => f64::INFINITY,
        }
    }

    pub fn offer(&mut self, yard: usize, ty: usize) -> Offer {
        let p = self.ships[yard].p;
        let def = self.def(p, ty);
        let locked = |why: String| Offer { locked: why, n: 0.0, cost: Cost::default() };
        let pl = &self.players[p];
        let custom = self.setup.custom.ships.contains_key(&self.base[ty].id) && def.u.faction == pl.faction;
        let yard_type = &self.base[self.ships[yard].ty].id;
        if (!pl.roster.contains(&ty) && !custom) || def.u.built_at != *yard_type {
            return locked("Cannot be built here".into());
        }
        if def.u.role == "capital" && !self.ships[yard].def.has(flag::UNLOCK_CAPITAL) {
            return locked("Needs Drydock Mk II".into());
        }
        let limit = self.limit_of(&def);
        if limit < f64::INFINITY && self.owned(p, ty) >= limit {
            return locked(format!("Limit of {limit} reached"));
        }
        let pl = &self.players[p];
        let free = self.cap - pl.units - pl.queued;
        if free <= 0.0 {
            return locked(format!("Unit cap {} reached", self.cap));
        }
        let n = def.u.squad.min(free);
        let k = n / def.u.squad;
        let c = Self::cost_of(&def);
        Offer { locked: String::new(), n, cost: Cost { alloy: jround(c.alloy * k), flux: jround(c.flux * k), data: 0.0, favor: c.favor } }
    }

    fn produce(&mut self, yard: usize, ty: usize) {
        let s = &self.ships[yard];
        if s.progress < 1.0 || s.queue.as_ref().is_none_or(|q| q.len() >= 6) {
            return;
        }
        let p = s.p;
        let o = self.offer(yard, ty);
        if !o.locked.is_empty() || !self.affords(p, &o.cost) {
            return;
        }
        self.pay(p, &o.cost, -1.0);
        self.players[p].queued += o.n;
        if let Some(q) = &mut self.ships[yard].queue {
            q.push(QueueItem { ty, n: o.n, cost: o.cost });
        }
    }

    fn labs(&self, p: usize) -> Vec<usize> {
        let lab = self.type_of["lab"];
        (0..self.ships.len()).filter(|&i| self.ships[i].alive && self.ships[i].p == p && self.ships[i].ty == lab && self.ships[i].progress >= 1.0).collect()
    }
    pub fn slots(&self, p: usize) -> usize {
        self.labs(p).iter().map(|&i| if self.ships[i].def.has(flag::SLOT2) { 2 } else { 1 }).sum()
    }
    /// cost and research time of tier `level` of a unit type or doctrine
    pub fn tier_cost(&self, key: &str, level: usize) -> (Cost, f64) {
        if key.starts_with("doctrine_") {
            return (Cost { favor: DOCTRINE_COST[level], ..Cost::default() }, 0.0);
        }
        let base = &self.base[self.type_of[key]];
        let (alloy, data, time) = TIERS[level];
        let k = [1.0, 1.2, 1.5, 0.8][base.cls] * if base.unit.role == "capital" { 1.4 } else { 1.0 };
        (Cost { alloy: jround(alloy * k), data: jround(data * k), ..Cost::default() }, time)
    }
    /// the next tier that can be started (level, cost, time, reason it cannot)
    pub fn next_research(&self, p: usize, key: &str) -> (usize, Cost, f64, String) {
        let pl = &self.players[p];
        let level = *pl.levels.get(key).unwrap_or(&0);
        if level >= 3 {
            return (level, Cost::default(), 0.0, "Complete".into());
        }
        let (cost, time) = self.tier_cost(key, level);
        let reason = if key.starts_with("doctrine_") {
            if self.affords(p, &cost) { "" } else { "Not enough resources" }
        } else if pl.projects.iter().any(|q| q.key == key) {
            "In progress"
        } else {
            let slots = self.slots(p);
            if slots == 0 {
                "Needs a Laboratory"
            } else if pl.projects.len() >= slots {
                "Laboratories busy"
            } else if !self.affords(p, &cost) {
                "Not enough resources"
            } else {
                ""
            }
        };
        (level, cost, time, reason.into())
    }
    fn research(&mut self, p: usize, key: &str) {
        if !self.data.upgrades.contains_key(key) {
            return;
        }
        if key.starts_with("doctrine_") && key != format!("doctrine_{}", self.players[p].faction) {
            return;
        }
        // custom ships have no upgrade tracks, so every other key is a known type
        let (level, cost, time, reason) = self.next_research(p, key);
        if !reason.is_empty() {
            return;
        }
        self.pay(p, &cost, -1.0);
        if time == 0.0 {
            return self.finish_research(p, key.to_string(), level);
        }
        self.players[p].projects.push(Project { key: key.to_string(), level, work: 0.0, time, cost });
    }
    fn finish_research(&mut self, p: usize, key: String, level: usize) {
        self.players[p].levels.insert(key.clone(), level + 1);
        self.events.push(Event::Research { p, key, level: level + 1 });
        self.refresh_tech(p);
    }

    fn strike(&mut self, p: usize, x: f64, z: f64) {
        let pl = &mut self.players[p];
        if pl.has.flags & flag::STRIKE == 0 || self.time < pl.strike_ready || pl.flux < STRIKE_FLUX {
            return;
        }
        pl.flux -= STRIKE_FLUX;
        pl.strike_ready = self.time + STRIKE_COOLDOWN;
        let side = pl.side;
        self.strikes.push(Strike { p, side, x, z, time: STRIKE_DELAY });
        self.events.push(Event::StrikeWarn { x, z, p });
    }

    pub fn warps_in(&mut self, p: usize, ty: usize) -> bool {
        let def = self.def(p, ty);
        self.war && self.players[p].control != "ai" && def.cls == 2 && !def.structure
    }

    /// ships may drop out of light speed anywhere except on top of an enemy base:
    /// the point inside the map, and whether it is allowed
    pub fn warp_spot(&self, p: usize, x: f64, z: f64) -> (f64, f64, bool) {
        let edge = self.size - 10.0;
        let (x, z) = (x.min(edge).max(-edge), z.min(edge).max(-edge));
        let side = self.players[p].side;
        let near = self.ships.iter().any(|s| s.alive && s.def.structure && s.side != side && dlen(s.x - x, s.z - z) < WARP_KEEP_OUT);
        (x, z, !near)
    }

    fn warpin(&mut self, p: usize, ty: usize, x: f64, z: f64) {
        let Some(i) = self.players[p].reserve.iter().position(|r| r.0 == ty) else { return };
        let (x, z, ok) = self.warp_spot(p, x, z);
        if !ok {
            return;
        }
        let (_, n) = self.players[p].reserve.remove(i);
        self.warps.push(Warp { p, ty, n, x, z, time: WARP_DELAY });
        let radius = self.def(p, ty).u.radius;
        self.events.push(Event::WarpWarn { x, z, p, radius });
    }

    fn arrive(&mut self, k: usize) {
        let w = &self.warps[k];
        let (p, ty, n, x, z) = (w.p, w.ty, w.n, w.x, w.z);
        if !self.players[p].alive {
            return;
        }
        self.players[p].queued -= n;
        let heading = self.facing(p);
        let squad = self.add_squad(p, ty, x, z, heading, n, false);
        for id in self.squads[&squad].members.clone() {
            if let Some(&i) = self.index.get(&id) {
                for g in &mut self.ships[i].guns {
                    g.cd += WARP_CHARGE;
                }
            }
        }
        let radius = self.def(p, ty).u.radius;
        self.events.push(Event::WarpIn { x, z, p, radius, heading });
    }

    fn eliminate(&mut self, p: usize) {
        self.players[p].alive = false;
        self.players[p].reserve.clear();
        let mut i = 0;
        while i < self.ships.len() {
            if self.ships[i].p == p {
                self.kill(i, -1);
            }
            i += 1;
        }
        self.events.push(Event::Eliminated { p });
    }

    /// which tech does each player currently have, and is it powered?
    fn survey(&mut self) {
        let n = self.players.len();
        let mut has: Vec<Has> = (0..n).map(|_| Has { types: vec![false; self.base.len()], ..Has::default() }).collect();
        let (mut supply, mut draw, mut alive) = (vec![0.0; n], vec![0.0; n], vec![false; n]);
        let (forge, bay) = (self.type_of["forge"], self.type_of["bay"]);
        for s in &self.ships {
            if !s.def.structure {
                continue;
            }
            // a short game ends with the headquarters; otherwise every building that is not a defence must fall
            if if self.short_game { s.def.u.kind == "nexus" } else { s.def.u.kind != "defence" } {
                alive[s.p] = true;
            }
            if s.progress < 1.0 {
                continue;
            }
            let h = &mut has[s.p];
            h.types[s.ty] = true;
            h.flags |= s.def.flags;
            if s.ty == forge {
                h.forge = true;
            }
            if s.ty == bay {
                h.bay = true;
            }
            let power = s.def.u.power.unwrap_or(0.0);
            if power > 0.0 {
                supply[s.p] += power;
            } else {
                draw[s.p] -= power;
            }
        }
        for (p, h) in has.into_iter().enumerate() {
            if !self.players[p].alive {
                continue;
            }
            if self.war && !alive[p] {
                self.eliminate(p);
                continue;
            }
            let pl = &mut self.players[p];
            let changed = h.forge != pl.has.forge || h.bay != pl.has.bay;
            pl.has = h;
            pl.supply = supply[p];
            pl.draw = draw[p];
            pl.power = if draw[p] > supply[p] { supply[p] / draw[p] } else { 1.0 };
            if changed {
                self.refresh_tech(p);
            }
        }
    }

    /// neutral sites: whoever has ships there alone takes them over
    fn contest(&mut self, dt: f64) {
        for o in 0..self.objectives.len() {
            let (ox, oz) = (self.objectives[o].x, self.objectives[o].z);
            let mut count = vec![0u32; self.players.len()];
            for si in self.near(ox, oz, 34.0, 0) {
                let s = &self.ships[si as usize];
                if s.alive && !s.def.structure && dlen(s.x - ox, s.z - oz) < 34.0 {
                    count[s.p] += 1;
                }
            }
            let mut best: Option<usize> = None;
            let mut sides = 0u32;
            for (p, &n) in count.iter().enumerate() {
                if n == 0 {
                    continue;
                }
                sides |= 1u32 << self.players[p].side;
                if best.is_none_or(|b| n > count[b]) {
                    best = Some(p);
                }
            }
            let Some(best) = best else { continue };
            if sides & sides.wrapping_sub(1) != 0 {
                continue; // contested
            }
            let best_side = self.players[best].side;
            let owner = self.objectives[o].owner;
            if owner >= 0 && self.players[owner as usize].side == best_side {
                self.objectives[o].progress = 0.0;
                continue;
            }
            let ob = &mut self.objectives[o];
            if ob.claim != best as i32 {
                ob.claim = best as i32;
                ob.progress = 0.0;
            }
            ob.progress += dt / 6.0;
            if ob.progress >= 1.0 {
                ob.owner = best as i32;
                ob.progress = 0.0;
                self.events.push(Event::CaptureSite { x: ox, z: oz, p: best });
            }
        }
    }

    fn economy(&mut self) {
        let build_k = self.build_k;
        for t in &mut self.players {
            t.alloy_rate = 0.0;
            t.flux_rate = 0.0;
            t.data_rate = 0.0;
            t.favor_rate = 0.0;
        }
        fn alloy(t: &mut Player, rate: f64) {
            t.alloy += rate * DT * t.income * t.econ;
            t.alloy_rate += rate * t.income * t.econ;
        }
        fn flux(t: &mut Player, rate: f64) {
            t.flux += rate * DT * t.income * t.econ;
            t.flux_rate += rate * t.income * t.econ;
        }
        fn data(t: &mut Player, rate: f64) {
            t.data += rate * DT * t.income * t.econ;
            t.data_rate += rate * t.income * t.econ;
        }
        fn favor(t: &mut Player, rate: f64) {
            t.favor += rate * DT * t.income * t.econ;
            t.favor_rate += rate * t.income * t.econ;
        }
        for o in &self.objectives {
            if o.owner < 0 || !self.players[o.owner as usize].alive {
                continue;
            }
            let t = &mut self.players[o.owner as usize];
            let source = self.data.factions[&t.faction].source.as_str();
            let kind = if o.relay { "relay" } else { "derelict" };
            if o.relay {
                data(t, 1.2);
            } else {
                alloy(t, 3.0);
            }
            favor(t, if source == kind { 1.3 } else if source == "kills" { 0.25 } else { 0.0 });
        }
        let mut i = 0;
        while i < self.ships.len() {
            let n = i;
            i += 1;
            let s = &mut self.ships[n];
            if !s.alive || !s.def.structure {
                continue;
            }
            let def = s.def.clone();
            let p = s.p;
            if s.progress < 1.0 {
                let step = DT * build_k / def.u.build_time;
                s.progress = (s.progress + step).min(1.0);
                s.hull = (s.hull + def.u.hull * 0.75 * step).min(def.u.hull);
                if s.progress >= 1.0 {
                    let ev = Event::Ready { x: s.x, z: s.z, p, radius: def.u.radius };
                    self.events.push(ev);
                }
                continue;
            }
            let t = &mut self.players[p];
            if let Some(income) = def.u.income {
                alloy(t, income.alloy);
                flux(t, income.flux);
                favor(t, 0.1);
            }
            if let Some(rate) = def.u.data_rate {
                if rate != 0.0 {
                    data(t, rate);
                }
            }
            // a trade hub pays the same wherever it stands
            if let Some(rate) = def.u.trade.filter(|r| *r != 0.0) {
                alloy(t, rate);
            }
            if let Some(rate) = def.u.trade_flux.filter(|r| *r != 0.0) {
                flux(t, rate);
            }
            if let Some(node) = s.node {
                let rate = def.u.rate.unwrap_or(0.0);
                let node = &mut self.nodes[node];
                if def.has(flag::REGROW) {
                    node.amount = (node.amount + 1.2 * DT).min(node.max);
                }
                if node.amount > 0.0 {
                    node.amount = (node.amount - if def.has(flag::REFINE) { rate / 1.4 } else { rate } * DT).max(0.0);
                    if def.u.extracts.as_deref() == Some("flux") {
                        flux(t, rate);
                    } else {
                        alloy(t, rate);
                    }
                }
            }
            if let Some(salvage) = def.u.salvage.filter(|&v| v != 0.0) {
                let (sx, sz) = (s.x, s.z);
                let mut best = None;
                let mut best_d = def.u.reach.unwrap_or(0.0);
                for (w, wr) in self.wrecks.iter().enumerate() {
                    let d = dlen(wr.x - sx, wr.z - sz);
                    if wr.alloy > 0.0 && d < best_d {
                        best = Some(w);
                        best_d = d;
                    }
                }
                s.wreck = best.map(|w| (self.wrecks[w].x, self.wrecks[w].z));
                if let Some(w) = best {
                    let take = self.wrecks[w].alloy.min(salvage * DT);
                    self.wrecks[w].alloy -= take;
                    alloy(t, take / DT);
                    if def.has(flag::DATA) {
                        data(t, (take / DT) * 0.2);
                    }
                }
            }
            if s.queue.as_ref().is_some_and(|q| !q.is_empty()) {
                // a parallel queue works on the first two orders at once
                let len = s.queue.as_ref().map_or(0, |q| q.len());
                let slots = if def.has(flag::PARALLEL) { len.min(2) } else { 1 };
                for k in (0..slots).rev() {
                    let ty = self.ships[n].queue.as_ref().unwrap()[k].ty;
                    let unit = self.def(p, ty);
                    let add = DT * def.build_speed * self.players[p].power * self.build_k;
                    let s = &mut self.ships[n];
                    let work = if k != 0 { &mut s.work2 } else { &mut s.work };
                    *work += add;
                    if *work < unit.u.build_time {
                        continue;
                    }
                    *work = 0.0;
                    if k == 0 {
                        s.work = s.work2;
                        s.work2 = 0.0;
                    }
                    let item = s.queue.as_mut().unwrap().remove(k);
                    let (sx, sz, rally) = (s.x, s.z, s.rally);
                    if self.warps_in(p, item.ty) {
                        // still counts towards the unit cap while it waits
                        self.players[p].reserve.push((item.ty, item.n));
                        self.events.push(Event::Reserve { p, ty: item.ty });
                        continue;
                    }
                    self.players[p].queued -= item.n;
                    let heading = self.facing(p);
                    let squad = self.add_squad(p, item.ty, sx + dcos(heading) * def.u.radius * 0.6, sz + dsin(heading) * def.u.radius * 0.6, heading, item.n, false);
                    let (rx, rz) = rally.unwrap_or((sx + dcos(heading) * (def.u.radius + 34.0), sz + dsin(heading) * (def.u.radius + 34.0)));
                    let ids = self.squads[&squad].members.clone();
                    self.command(p, Action::Move { ids, x: rx, z: rz });
                }
            }
        }
        for p in 0..self.players.len() {
            if self.players[p].projects.is_empty() {
                continue;
            }
            let speed = self.labs(p).iter().fold(0.0f64, |v, &i| v.max(self.ships[i].def.research_speed)) * self.players[p].power * self.research_k;
            let slots = self.slots(p);
            let t = &mut self.players[p];
            let count = slots.min(t.projects.len());
            for q in t.projects.iter_mut().take(count) {
                q.work += DT * speed;
            }
            if !t.projects.iter().any(|q| q.work >= q.time) {
                continue;
            }
            let (done, rest): (Vec<_>, Vec<_>) = std::mem::take(&mut t.projects).into_iter().partition(|q| q.work >= q.time);
            t.projects = rest;
            for q in done {
                self.finish_research(p, q.key, q.level);
            }
        }
        for w in &mut self.wrecks {
            w.age += DT;
        }
        self.wrecks.retain(|w| w.alloy > 0.01 && w.age < 90.0);
    }

    // ------------------------------------------------------------ commands
    /// every command names its player, and may only move that player's things
    pub fn command(&mut self, p: usize, action: Action) {
        if p >= self.players.len() || !self.players[p].alive {
            return;
        }
        let (ids, goal, kind, attack): (Vec<u32>, (f64, f64), Option<OrderKind>, u32) = match action {
            Action::Build { kind, x, z } => {
                if let Some(ty) = self.type_id(&kind) {
                    self.build(p, ty, x, z);
                }
                return;
            }
            Action::Research { key } => return self.research(p, &key),
            Action::Strike { x, z } => return self.strike(p, x, z),
            Action::Warpin { unit, x, z } => {
                if let Some(ty) = self.type_id(&unit) {
                    self.warpin(p, ty, x, z);
                }
                return;
            }
            Action::Ability { x, z } => {
                if self.war {
                    powers::cast(self, p, x, z);
                }
                return;
            }
            Action::Resign => return self.eliminate(p),
            Action::Sell { ids } => {
                if !self.war {
                    return;
                }
                for &id in ids.iter().take(100) {
                    let Some(i) = self.get(id) else { continue };
                    if !self.sellable(i, p) {
                        continue;
                    }
                    let def = self.ships[i].def.clone();
                    let queue: Vec<Cost> = self.ships[i].queue.as_ref().map_or_else(Vec::new, |q| q.iter().map(|q| q.cost.clone()).collect());
                    for c in queue {
                        self.pay(p, &c, 1.0);
                    }
                    self.pay(p, &Self::cost_of(&def), SELL);
                    self.kill(i, -1);
                }
                return;
            }
            Action::Repair { ids, on } => {
                for &id in ids.iter().take(700) {
                    if let Some(i) = self.get(id) {
                        if self.ships[i].p == p {
                            self.ships[i].repairing = on && self.ships[i].progress >= 1.0;
                        }
                    }
                }
                return;
            }
            Action::Unresearch { key } => {
                if let Some(i) = self.players[p].projects.iter().position(|q| q.key == key) {
                    let q = self.players[p].projects.remove(i);
                    self.pay(p, &q.cost, 1.0);
                }
                return;
            }
            Action::Produce { id, unit } => {
                if let (Some(s), Some(ty)) = (self.own_structure(p, id), self.type_id(&unit)) {
                    self.produce(s, ty);
                }
                return;
            }
            Action::Unqueue { id } => {
                if let Some(i) = self.own_structure(p, id) {
                    let s = &mut self.ships[i];
                    if let Some(q) = &mut s.queue {
                        if let Some(item) = q.pop() {
                            if q.is_empty() {
                                s.work = 0.0;
                            }
                            if q.len() < 2 {
                                s.work2 = 0.0;
                            }
                            self.pay(p, &item.cost, 1.0);
                            self.players[p].queued -= item.n;
                        }
                    }
                }
                return;
            }
            Action::Cancel { id } => {
                if let Some(i) = self.own_structure(p, id) {
                    if self.ships[i].progress < 1.0 {
                        let def = self.ships[i].def.clone();
                        self.pay(p, &Self::cost_of(&def), 0.75);
                        self.ships[i].alive = false;
                        if let Some(n) = self.ships[i].node {
                            self.nodes[n].owner = 0;
                        }
                    }
                }
                return;
            }
            Action::Move { ids, x, z } => (ids, (x, z), Some(OrderKind::Move), 0),
            Action::AttackMove { ids, x, z } => (ids, (x, z), Some(OrderKind::AttackMove), 0),
            Action::Attack { ids, target } => (ids, (0.0, 0.0), Some(OrderKind::Attack), target),
            Action::Stop { ids } => (ids, (0.0, 0.0), Some(OrderKind::Idle), 0),
            Action::Rally { ids, x, z } => (ids, (x, z), None, 0),
        };
        let mut list: Vec<usize> = ids.iter().filter_map(|&id| self.get(id)).filter(|&i| self.ships[i].p == p).collect();
        let Some(kind) = kind else {
            for i in list {
                if self.ships[i].queue.is_some() {
                    self.ships[i].rally = Some(goal);
                }
            }
            return;
        };
        // buildings can be told what to shoot, but not where to go
        if kind != OrderKind::Attack {
            list.retain(|&i| !self.ships[i].def.structure);
        }
        if list.is_empty() {
            return;
        }
        if kind == OrderKind::Idle {
            for i in list {
                let s = &mut self.ships[i];
                s.order = Order { kind: OrderKind::Idle, x: s.x, z: s.z, target: 0 };
                s.target = 0;
            }
            return;
        }
        if kind == OrderKind::Attack {
            for i in list {
                let s = &mut self.ships[i];
                s.order = Order { kind: OrderKind::Attack, x: s.x, z: s.z, target: attack };
                s.target = attack;
            }
            return;
        }
        // move: keep each squad's formation and set the squads out in ranks
        let mut squads: IndexMap<u32, Vec<usize>> = IndexMap::new();
        let (mut ax, mut az) = (0.0, 0.0);
        for &i in &list {
            ax += self.ships[i].x;
            az += self.ships[i].z;
            squads.entry(self.ships[i].squad).or_default().push(i);
        }
        ax /= list.len() as f64;
        az /= list.len() as f64;
        let heading = datan2(goal.1 - az, goal.0 - ax);
        let (c, sn) = (dcos(heading), dsin(heading));
        struct Group {
            members: Vec<usize>,
            lateral: f64,
            width: f64,
            depth: f64,
            radius: f64,
        }
        let mut groups: Vec<Group> = squads
            .into_values()
            .map(|members| {
                let m = &self.ships[members[0]];
                let radius = m.def.u.radius;
                Group {
                    lateral: -(m.x - ax) * sn + (m.z - az) * c,
                    width: radius * if members.len() > 1 { 4.0 + m.def.u.squad * 1.6 } else { 2.4 } + 8.0,
                    depth: radius * 2.4 + 18.0,
                    radius,
                    members,
                }
            })
            .collect();
        // big ships lead, small ones follow on the flanks
        groups.sort_by(|a, b| b.radius.total_cmp(&a.radius).then(a.lateral.total_cmp(&b.lateral)));
        let per_rank = ((groups.len() as f64 * 2.0).sqrt().ceil() as usize).max(4);
        let mut back = 0.0;
        for row in groups.chunks_mut(per_rank) {
            row.sort_by(|a, b| a.lateral.total_cmp(&b.lateral));
            let total: f64 = row.iter().fold(0.0, |a, g| a + g.width);
            let mut cursor = -total / 2.0;
            for g in row.iter() {
                let lat = cursor + g.width / 2.0;
                cursor += g.width;
                for &i in &g.members {
                    let lim = self.size;
                    let s = &mut self.ships[i];
                    let fx = s.off_x - back;
                    let fz = s.off_z + lat;
                    s.order = Order { kind, x: clamp(goal.0 + fx * c - fz * sn, -lim, lim), z: clamp(goal.1 + fx * sn + fz * c, -lim, lim), target: 0 };
                    s.target = 0;
                }
            }
            back += row.iter().fold(0.0f64, |a, g| a.max(g.depth));
        }
    }
    /// a finished building of ours that is not the headquarters
    fn sellable(&self, i: usize, p: usize) -> bool {
        let s = &self.ships[i];
        s.alive && s.p == p && s.def.structure && s.progress >= 1.0 && s.def.u.kind != "nexus"
    }
    /// how many of these buildings could be sold, and the refund: alloy, flux, data
    pub fn sell_quote(&self, ids: &[u32], p: usize) -> (usize, [f64; 3]) {
        let (mut n, mut back) = (0, [0.0; 3]);
        for &id in ids {
            let Some(i) = self.get(id) else { continue };
            if !self.sellable(i, p) {
                continue;
            }
            n += 1;
            let c = Self::cost_of(&self.ships[i].def);
            back[0] += (c.alloy * SELL).floor();
            back[1] += (c.flux * SELL).floor();
            back[2] += (c.data * SELL).floor();
        }
        (n, back)
    }
    fn own_structure(&self, p: usize, id: u32) -> Option<usize> {
        self.get(id).filter(|&i| self.ships[i].p == p && self.ships[i].def.structure)
    }

    // ------------------------------------------------------------ movement
    fn steer(s: &mut Ship, want_heading: f64, mut want_speed: f64) {
        let def = &s.def.u;
        let diff = wrap_angle(want_heading - s.heading);
        let max_turn = def.turn * DT;
        let turn = clamp(diff, -max_turn, max_turn);
        s.heading = wrap_angle(s.heading + turn);
        let top = def.speed * if s.slow_time > 0.0 { 1.0 - s.slow } else { 1.0 };
        if want_speed > top {
            want_speed = top;
        }
        s.speed += clamp(want_speed - s.speed, -def.accel * DT, def.accel * DT);
        let ratio = turn / max_turn;
        let lean = clamp(if ratio.is_nan() { 0.0 } else { ratio }, -1.0, 1.0) * if def.fighter { 0.85 } else { 0.12 };
        s.bank += (lean - s.bank) * 0.12;
    }

    fn movement(&mut self, i: usize) {
        let order = self.ships[i].order;
        let mut target = if self.ships[i].target != 0 { self.get(self.ships[i].target) } else { None };
        let attack_gone = order.kind == OrderKind::Attack && self.get(order.target).is_none();
        if self.ships[i].def.structure {
            // only the gun head turns
            let goal = target.map(|t| (self.ships[t].x, self.ships[t].z));
            let s = &mut self.ships[i];
            if attack_gone {
                s.order = Order { kind: OrderKind::Idle, x: s.x, z: s.z, target: 0 };
            }
            if let Some((tx, tz)) = goal {
                let turn = s.def.u.turn;
                if turn != 0.0 && s.progress >= 1.0 {
                    let diff = wrap_angle(datan2(tz - s.z, tx - s.x) - s.heading);
                    s.heading = wrap_angle(s.heading + clamp(diff, -turn * DT, turn * DT));
                }
            }
            return;
        }
        // idle ships don't chase far from where they were left
        {
            let s = &mut self.ships[i];
            if target.is_some() && order.kind == OrderKind::Idle && (s.x - order.x).abs() + (s.z - order.z).abs() > 140.0 {
                s.target = 0;
                s.scan = 2.5;
                target = None;
            }
            if attack_gone {
                s.order = Order { kind: OrderKind::Idle, x: s.x, z: s.z, target: 0 };
            }
        }
        if let Some(t) = target.filter(|_| order.kind != OrderKind::Move) {
            let (tx, tz, tr) = (self.ships[t].x, self.ships[t].z, self.ships[t].def.u.radius);
            let s = &self.ships[i];
            let (dx, dz) = (tx - s.x, tz - s.z);
            let d = (dx * dx + dz * dz).sqrt();
            let bearing = datan2(dz, dx);
            if s.def.u.fighter {
                // attack runs: close in, peel off, come round again
                let too_close = 9.0 + tr * 1.4;
                let speed = s.def.u.speed;
                if s.break_time > 0.0 {
                    let s = &mut self.ships[i];
                    s.break_time -= DT;
                    let h = bearing + std::f64::consts::PI + s.break_dir * 0.9;
                    Self::steer(s, h, speed);
                } else {
                    if d < too_close {
                        let time = 0.7 + self.rnd.next() * 0.9;
                        let dir = if self.rnd.next() < 0.5 { -1.0 } else { 1.0 };
                        self.ships[i].break_time = time;
                        self.ships[i].break_dir = dir;
                    }
                    Self::steer(&mut self.ships[i], bearing, speed * if d < 30.0 { 0.75 } else { 1.0 });
                }
            } else {
                let reach = if s.guns.is_empty() { 60.0 } else { s.guns[0].w.range * 0.75 } + tr * 0.5;
                let (speed, radius, rams) = (s.def.u.speed, s.def.u.radius, s.def.u.ram.is_some_and(|r| r != 0.0));
                let want = if rams {
                    if d > radius + tr { speed } else { speed * 0.25 }
                } else if d > reach {
                    speed
                } else {
                    0.0
                };
                Self::steer(&mut self.ships[i], bearing, want);
            }
            return;
        }
        let s = &mut self.ships[i];
        let (dx, dz) = (order.x - s.x, order.z - s.z);
        let d = (dx * dx + dz * dz).sqrt();
        if d > 3.0 {
            let bearing = datan2(dz, dx);
            let facing = dcos(wrap_angle(bearing - s.heading)).max(0.25);
            let want = (2.0 * s.def.u.accel * 0.6 * d).sqrt() * facing;
            Self::steer(s, bearing, want);
        } else {
            let h = s.heading;
            Self::steer(s, h, 0.0);
            if order.kind != OrderKind::Idle {
                s.order = Order { kind: OrderKind::Idle, x: order.x, z: order.z, target: 0 };
            }
        }
    }

    /// ships of a similar size push each other apart
    fn separate(&mut self, i: usize) {
        let s = &self.ships[i];
        let (r, fighter, id) = (s.def.u.radius, s.def.u.fighter, s.id);
        let reach = r * 2.3;
        let (mut x, mut z) = (s.x, s.z);
        let (x0, x1, z0, z1) = (self.cell_at(x - reach), self.cell_at(x + reach), self.cell_at(z - reach), self.cell_at(z + reach));
        let mut touched = 0;
        'all: for cz in z0..=z1 {
            for cx in x0..=x1 {
                for &oi in &self.cells[cz * self.gw + cx] {
                    let oi = oi as usize;
                    let o = &self.ships[oi];
                    if oi == i || !o.alive || o.def.u.fighter != fighter {
                        continue;
                    }
                    let (mut dx, mut dz) = (x - o.x, z - o.z);
                    let want = (r + o.def.u.radius) * 1.12;
                    let mut d = dx * dx + dz * dz;
                    if d >= want * want {
                        continue;
                    }
                    d = d.sqrt();
                    if d < 0.01 {
                        dx = if id < o.id { 1.0 } else { -1.0 };
                        dz = 0.0;
                        d = 1.0;
                    }
                    let push = ((want - d) / d) * 0.22;
                    x += dx * push;
                    z += dz * push;
                    touched += 1;
                    if touched >= 6 {
                        break 'all;
                    }
                }
            }
        }
        self.ships[i].x = x;
        self.ships[i].z = z;
    }

    // ------------------------------------------------------------ weapons
    fn mount(s: &Ship, at: [f64; 3]) -> (f64, f64) {
        (s.x + dcos(s.heading) * at[0] - dsin(s.heading) * at[2], s.z + dsin(s.heading) * at[0] + dcos(s.heading) * at[2])
    }

    fn in_sights(&self, s: usize, w: &Weapon, o: usize) -> bool {
        let (s, o) = (&self.ships[s], &self.ships[o]);
        let (dx, dz) = (o.x - s.x, o.z - s.z);
        let reach = w.range + o.def.u.radius;
        if dx * dx + dz * dz > reach * reach {
            return false;
        }
        w.arc >= 3.14 || wrap_angle(datan2(dz, dx) - s.heading).abs() <= w.arc
    }

    /// how hard this ship hits right now
    fn strength(s: &Ship) -> f64 {
        (if s.group { 1.1 } else { 1.0 }) * if s.weak > 0.0 { 0.5 } else { 1.0 }
    }

    fn fire_shot(&mut self, si: usize, gun: usize, ti: usize) {
        let s = &self.ships[si];
        let w = s.guns[gun].w.clone();
        let at = s.guns[gun].at;
        let (x, z) = Self::mount(s, at);
        let y = s.y + at[1];
        let t = &self.ships[ti];
        let dist = dlen(t.x - x, t.z - z);
        let homing = w.kind == WeaponType::Missile;
        let lead = if homing { 0.0 } else { dist / w.speed };
        let tx = t.x + dcos(t.heading) * t.speed * lead;
        let tz = t.z + dsin(t.heading) * t.speed * lead;
        let (ty, target) = (t.y, t.id);
        let angle = datan2(tz - z, tx - x) + (self.rnd.next() - 0.5) * 2.0 * w.spread;
        let mut flat = dlen(tx - x, tz - z);
        if flat == 0.0 {
            flat = 1.0;
        }
        let vy = if homing { (self.rnd.next() * 0.4 + 0.2) * w.speed * 0.4 } else { ((ty - y) / flat) * w.speed };
        let time = self.time;
        let s = &mut self.ships[si];
        s.fired = time;
        let shot = Shot {
            k: Self::strength(s),
            cloud: s.def.u.cloud,
            p: s.p,
            side: s.side,
            x,
            y,
            z,
            px: x,
            py: y,
            pz: z,
            vx: dcos(angle) * w.speed,
            vy,
            vz: dsin(angle) * w.speed,
            // bombs fall where they were aimed
            life: if w.kind == WeaponType::Bomb { (flat + 2.0) / w.speed } else { (w.range / w.speed) * if homing { 2.2 } else { 1.25 } },
            target,
            age: 0.0,
            dead: false,
            passed: Vec::new(),
            homing,
            w: w.clone(),
        };
        self.shots.push(shot);
        if self.fx_left > 0 {
            self.fx_left -= 1;
            self.events.push(Event::Fire { x, y, z, angle, w });
        }
    }

    /// point defence: swat the nearest incoming missile
    fn intercept(&mut self, si: usize, gun: usize) -> bool {
        let s = &self.ships[si];
        let mut best = None;
        let mut best_d = s.guns[gun].w.range;
        for &m in &self.missiles {
            let q = &self.shots[m];
            if q.dead || q.side == s.side {
                continue;
            }
            let d = (q.x - s.x).abs() + (q.z - s.z).abs();
            if d < best_d {
                best = Some(m);
                best_d = d;
            }
        }
        let Some(m) = best else { return false };
        self.shots[m].dead = true;
        let at = s.guns[gun].at;
        let (x, z) = Self::mount(s, at);
        let q = &self.shots[m];
        self.events.push(Event::Intercept { x, y: s.y + at[1], z, tx: q.x, ty: q.y, tz: q.z, w: s.guns[gun].w.clone() });
        self.ships[si].guns[gun].cd = 0.5;
        true
    }

    fn fire_beam(&mut self, si: usize, gun: usize, ti: usize) {
        let target = self.ships[ti].id;
        let time = self.time;
        let s = &mut self.ships[si];
        s.fired = time;
        let b = Beam { k: Self::strength(s), w: s.guns[gun].w.clone(), ship: s.id, p: s.p, side: s.side, target, at: s.guns[gun].at, time: 0.0, tick: 0 };
        self.beams.push(b);
    }

    fn weapons(&mut self, si: usize) {
        let s = &self.ships[si];
        let order = s.order;
        let pl = &self.players[s.p];
        // towers are limited by Power and helped by an overcharged reactor
        let rate = (if s.def.structure { pl.power.max(0.25) * if pl.boost > 0.0 { 1.5 } else { 1.0 } } else { 1.0 }) * if s.frenzy > 0.0 { 1.6 } else { 1.0 };
        let mut main: Option<Option<usize>> = None;
        for i in 0..self.ships[si].guns.len() {
            let w = self.ships[si].guns[i].w.clone();
            self.ships[si].guns[i].cd -= DT * rate;
            if self.ships[si].guns[i].burst > 0 {
                self.ships[si].guns[i].gap -= DT;
                if self.ships[si].guns[i].gap <= 0.0 {
                    if let Some(t) = self.get(self.ships[si].guns[i].target) {
                        self.fire_shot(si, i, t);
                    }
                    let g = &mut self.ships[si].guns[i];
                    g.burst -= 1;
                    g.gap = if w.burst_gap != 0.0 { w.burst_gap } else { 0.1 };
                }
                continue;
            }
            if self.ships[si].guns[i].cd > 0.0 {
                continue;
            }
            if i == 0 && self.ships[si].def.has(flag::INTERCEPT) && !self.missiles.is_empty() && self.intercept(si, i) {
                continue;
            }
            // main target first, otherwise anything this turret can reach
            let main_target = *main.get_or_insert_with(|| {
                let s = &self.ships[si];
                self.get(s.target).or_else(|| if order.kind == OrderKind::Attack { self.get(order.target) } else { None })
            });
            let mut t = main_target.filter(|&t| !self.hidden(si, t));
            if t.is_none_or(|t| !self.in_sights(si, &w, t)) {
                t = if w.arc > 1.0 { self.find_target(si, w.range, Some(&w), 0) } else { None };
            }
            let Some(t) = t.filter(|&t| self.in_sights(si, &w, t)) else {
                self.ships[si].guns[i].cd = if w.arc > 1.0 { 0.3 } else { 0.1 };
                continue;
            };
            self.ships[si].guns[i].cd = w.cooldown * (0.9 + self.rnd.next() * 0.2);
            if w.kind == WeaponType::Beam {
                self.fire_beam(si, i, t);
                if self.ships[si].def.has(flag::SPLIT) && i == 0 {
                    let except = self.ships[t].id;
                    if let Some(second) = self.find_target(si, w.range, Some(&w), except) {
                        self.fire_beam(si, i, second);
                    }
                }
                let s = &self.ships[si];
                let at = s.guns[i].at;
                let (x, z) = Self::mount(s, at);
                self.events.push(Event::Beam { x, y: s.y + at[1], z, w: w.clone() });
            } else {
                let id = self.ships[t].id;
                let g = &mut self.ships[si].guns[i];
                g.target = id;
                g.burst = if w.burst != 0.0 { w.burst as i32 } else { 1 };
                g.gap = 0.0;
            }
        }
    }

    /// does the path of a shot cross a pylon barrier of the other side?
    fn hits_wall(&self, q: &Shot) -> bool {
        self.walls.iter().any(|wall| {
            if wall.side == q.side {
                return false;
            }
            let (ax, az, bx, bz) = (wall.ax, wall.az, wall.bx, wall.bz);
            let side_of = |x: f64, z: f64| (bx - ax) * (z - az) - (bz - az) * (x - ax);
            let seg = |x: f64, z: f64| (q.x - q.px) * (z - q.pz) - (q.z - q.pz) * (x - q.px);
            side_of(q.px, q.pz) * side_of(q.x, q.z) < 0.0 && seg(ax, az) * seg(bx, bz) < 0.0
        })
    }

    fn add_zone(&mut self, p: usize, side: i32, x: f64, z: f64, radius: f64, dps: f64, time: f64, damage_type: DamageType) {
        if self.zones.len() < 60 {
            self.zones.push(Zone { p, side, x, z, radius, dps, time, damage_type });
        }
    }

    fn update_shots(&mut self) {
        self.missiles.clear();
        let count = self.shots.len();
        let mut n = 0;
        // shots fired while resolving hits do not exist, so the length stays fixed
        while n < count {
            let qi = n;
            n += 1;
            let q = &mut self.shots[qi];
            if q.dead {
                continue;
            }
            let w = q.w.clone();
            q.px = q.x;
            q.py = q.y;
            q.pz = q.z;
            q.age += DT;
            q.life -= DT;
            if q.homing {
                self.missiles.push(qi);
                let (qx, qz, qside, target) = (q.x, q.z, q.side, q.target);
                let mut t = self.get(target).filter(|&t| !self.shots[qi].passed.contains(&self.ships[t].id));
                if t.is_none() {
                    let mut best = f64::INFINITY;
                    for oi in self.near(qx, qz, 45.0, 1u32 << qside) {
                        let o = &self.ships[oi as usize];
                        let d = (o.x - qx).abs() + (o.z - qz).abs();
                        if o.alive && o.side != qside && !self.shots[qi].passed.contains(&o.id) && d < best {
                            best = d;
                            t = Some(oi as usize);
                            self.shots[qi].target = o.id;
                        }
                    }
                }
                if let Some(t) = t {
                    let (ox, oy, oz) = (self.ships[t].x, self.ships[t].y, self.ships[t].z);
                    let q = &mut self.shots[qi];
                    if q.age > 0.35 {
                        let (dx, dy, dz) = (ox - q.x, oy - q.y, oz - q.z);
                        let mut d = (dx * dx + dy * dy + dz * dz).sqrt();
                        if d == 0.0 {
                            d = 1.0;
                        }
                        let speed = w.speed * (0.6 + q.age * 0.45).min(1.6);
                        let k = (w.tracking * DT * (1.0 + q.age)).min(1.0);
                        q.vx += ((dx / d) * speed - q.vx) * k;
                        q.vy += ((dy / d) * speed - q.vy) * k;
                        q.vz += ((dz / d) * speed - q.vz) * k;
                    }
                }
            }
            let q = &mut self.shots[qi];
            q.x += q.vx * DT;
            q.y += q.vy * DT;
            q.z += q.vz * DT;

            let q = &self.shots[qi];
            if (!self.walls.is_empty() && self.hits_wall(q)) || (!self.fields.is_empty() && powers::dome_blocks(&self.fields, q.side, q.px, q.pz, q.x, q.z)) {
                let ev = Event::Wall { x: q.x, y: q.y, z: q.z };
                self.shots[qi].dead = true;
                self.events.push(ev);
                continue;
            }
            // swept hit test against enemies near the path
            let (ex, ez) = (q.x - q.px, q.z - q.pz);
            let mut len2 = ex * ex + ez * ez;
            if len2 == 0.0 {
                len2 = 1e-6;
            }
            let mut hit: Option<usize> = None;
            let mut hit_u = 2.0;
            let (mx, mz) = ((q.x + q.px) / 2.0, (q.z + q.pz) / 2.0);
            let keep = 1u32 << q.side;
            let (x0, x1, z0, z1) = (self.cell_at(mx - 22.0), self.cell_at(mx + 22.0), self.cell_at(mz - 22.0), self.cell_at(mz + 22.0));
            for cz in z0..=z1 {
                for cx in x0..=x1 {
                    let k = cz * self.gw + cx;
                    if self.masks[k] & !keep == 0 {
                        continue;
                    }
                    for &oi in &self.cells[k] {
                        let o = &self.ships[oi as usize];
                        if o.side == q.side || !o.alive {
                            continue;
                        }
                        let r = o.def.u.radius * if o.def.u.fighter { 0.95 } else { 0.75 };
                        let u = clamp(((o.x - q.px) * ex + (o.z - q.pz) * ez) / len2, 0.0, 1.0);
                        let (ox, oz) = (o.x - q.px - ex * u, o.z - q.pz - ez * u);
                        if ox * ox + oz * oz < r * r && (o.y - q.y).abs() < o.def.u.radius + 3.5 && u < hit_u && !q.passed.contains(&o.id) {
                            hit = Some(oi as usize);
                            hit_u = u;
                        }
                    }
                }
            }
            let homing = q.homing;
            if let Some(h) = hit {
                if homing && self.ships[h].def.has(flag::EVADE) && self.rnd.next() < 0.5 {
                    let id = self.ships[h].id;
                    self.shots[qi].passed.push(id);
                    self.events.push(Event::Dodge { ship: id });
                    hit = None;
                }
            }
            let q = &mut self.shots[qi];
            if let Some(h) = hit {
                if w.through {
                    q.passed.push(self.ships[h].id);
                } else {
                    q.dead = true;
                }
                let (hx, hz) = (q.px + ex * hit_u, q.pz + ez * hit_u);
                let (p, side, y, k, cloud, px, pz) = (q.p, q.side, q.y, q.k, q.cloud, q.px, q.pz);
                if w.splash != 0.0 {
                    if self.fx_left > 0 {
                        self.fx_left -= 1;
                        self.events.push(Event::Splash { x: hx, y, z: hz, w: w.clone() });
                    }
                    self.blast(p, side, hx, hz, w.splash, w.damage * k * 0.5, &Hit::of(&w), Some(h));
                }
                if cloud {
                    self.add_zone(p, side, hx, hz, w.splash, w.damage * 0.3, 3.0, DamageType::Plasma);
                }
                self.damage(h, w.damage * k, &Hit::of(&w), px, pz, hx, y, hz, p as i32, false);
            } else if q.life <= 0.0 {
                q.dead = true;
                let (p, side, x, y, z, k, cloud) = (q.p, q.side, q.x, q.y, q.z, q.k, q.cloud);
                if w.splash != 0.0 {
                    if self.fx_left > 0 {
                        self.fx_left -= 1;
                        self.events.push(Event::Splash { x, y, z, w: w.clone() });
                    }
                    if w.kind == WeaponType::Bomb {
                        self.blast(p, side, x, z, w.splash, w.damage * k * 0.6, &Hit::of(&w), None);
                    }
                    if cloud {
                        self.add_zone(p, side, x, z, w.splash, w.damage * 0.3, 3.0, DamageType::Plasma);
                    }
                }
            }
        }
        self.shots.retain(|q| !q.dead);
        // point defence picks from this list next step, so it must index the compacted shots
        let shots = &self.shots;
        self.missiles.clear();
        self.missiles.extend((0..shots.len()).filter(|&i| shots[i].homing));
    }

    fn update_beams(&mut self) {
        let mut beams = std::mem::take(&mut self.beams);
        let mut kept = Vec::with_capacity(beams.len());
        for mut b in beams.drain(..) {
            let (s, t) = (self.get(b.ship), self.get(b.target));
            b.time += DT;
            let (Some(s), Some(t)) = (s, t) else { continue };
            let (sx, sz) = (self.ships[s].x, self.ships[s].z);
            let (tx, ty, tz) = (self.ships[t].x, self.ships[t].y, self.ships[t].z);
            if b.time > b.w.duration || dlen(tx - sx, tz - sz) > b.w.range * 1.2 {
                continue;
            }
            b.tick += 1;
            // damage is applied every step; a visible hit event only a few times a second
            if !(!self.fields.is_empty() && powers::dome_blocks(&self.fields, b.side, sx, sz, tx, tz)) {
                let w = b.w.clone();
                self.damage(t, (w.damage * b.k / w.duration) * DT, &Hit::of(&w), sx, sz, tx, ty, tz, b.p as i32, b.tick % 5 != 1);
                if self.ships[s].def.has(flag::TRAIL) && b.tick % 12 == 1 {
                    let (p, side) = (self.ships[s].p, self.ships[s].side);
                    self.add_zone(p, side, tx, tz, 9.0, 13.0, 4.0, w.damage_type);
                }
            }
            kept.push(b);
        }
        self.beams = kept;
    }

    /// lingering fields, barriers, auras, carriers and orbital strikes
    fn hazards(&mut self) {
        for z in 0..self.zones.len() {
            self.zones[z].time -= DT;
            if self.tick & 3 == 0 {
                let zone = &self.zones[z];
                let (p, side, x, zz, radius, amount, damage_type) = (zone.p, zone.side, zone.x, zone.z, zone.radius, zone.dps * DT * 4.0, zone.damage_type);
                self.blast(p, side, x, zz, radius, amount, &Hit::plain(damage_type), None);
            }
        }
        self.zones.retain(|z| z.time > 0.0);

        for k in 0..self.strikes.len() {
            self.strikes[k].time -= DT;
            if self.strikes[k].time > 0.0 {
                continue;
            }
            let s = &self.strikes[k];
            let (p, side, x, z) = (s.p, s.side, s.x, s.z);
            let hit = Hit { damage_type: DamageType::Thermal, vs: Some([1.0, 1.0, 1.0, 0.8]), effects: None, weapon: None };
            self.blast(p, side, x, z, STRIKE_RADIUS, STRIKE_DAMAGE, &hit, None);
            self.events.push(Event::Strike { x, z });
        }
        self.strikes.retain(|k| k.time > 0.0);

        for k in 0..self.warps.len() {
            self.warps[k].time -= DT;
            if self.warps[k].time <= 0.0 {
                self.arrive(k);
            }
        }
        self.warps.retain(|w| w.time > 0.0);

        for f in 0..self.fields.len() {
            self.fields[f].time -= DT;
            let field = &self.fields[f];
            if field.kind != FieldKind::Mark || self.tick & 3 != 0 {
                continue;
            }
            let (x, z, radius, side) = (field.x, field.z, field.radius, field.side);
            for oi in self.near(x, z, radius + 24.0, 1u32 << side) {
                let time = self.time;
                let o = &mut self.ships[oi as usize];
                if o.side == side || dlen(o.x - x, o.z - z) > radius + o.def.u.radius {
                    continue;
                }
                o.marked = 0.3;
                o.cloak = false;
                o.spotted = time;
            }
        }
        self.fields.retain(|f| f.time > 0.0);

        let mut pylons = Vec::new();
        let mut auras = Vec::new();
        self.captors.clear();
        let mut i = 0;
        while i < self.ships.len() {
            let n = i;
            i += 1;
            let s = &mut self.ships[n];
            if !s.alive || s.progress < 1.0 {
                continue;
            }
            if s.def.u.aura.is_some() {
                auras.push(n);
            }
            if s.def.u.capture.is_some_and(|c| c != 0.0) {
                self.captors.push(s.id);
            }
            if s.def.has(flag::WALL) {
                pylons.push(n);
            }
            if s.def.has(flag::CARRIER) {
                s.pulse += DT;
                let pl = &self.players[s.p];
                if s.pulse > 16.0 && pl.units + pl.queued < self.cap && !s.temporary {
                    s.pulse = 0.0;
                    let (p, x, z, heading) = (s.p, s.x, s.z, s.heading);
                    let count = (self.cap - pl.units - pl.queued).min(4.0);
                    let fighter = self.type_of[&self.data.factions[&pl.faction].units[0]];
                    let squad = self.add_squad(p, fighter, x, z, heading, count, false);
                    let ids = self.squads[&squad].members.clone();
                    self.command(p, Action::AttackMove { ids, x: x + dcos(heading) * 40.0, z: z + dsin(heading) * 40.0 });
                }
            }
        }
        self.walls.clear();
        for a in 0..pylons.len() {
            for b in a + 1..pylons.len() {
                let (a, b) = (&self.ships[pylons[a]], &self.ships[pylons[b]]);
                if a.p == b.p && dlen(a.x - b.x, a.z - b.z) < 120.0 {
                    self.walls.push(Wall { p: a.p, side: a.side, ax: a.x, az: a.z, bx: b.x, bz: b.z });
                }
            }
        }

        for &n in &auras {
            // auras don't need to act every step
            let s = &self.ships[n];
            if (s.id as u64 + self.tick) % 3 != 0 {
                continue;
            }
            let aura = s.def.u.aura.unwrap();
            let step = DT * 3.0;
            let (sx, sz, side, p) = (s.x, s.z, s.side, s.p);
            let strength = if s.def.structure { self.players[p].power.max(0.25) } else { 1.0 };
            let drain = s.def.has(flag::DRAIN);
            let mut pulse = false;
            if s.def.has(flag::EMP) {
                let s = &mut self.ships[n];
                s.pulse += step;
                if s.pulse > 11.0 {
                    s.pulse = 0.0;
                    pulse = true;
                }
            }
            let mut any = false;
            for oi in self.near(sx, sz, aura.radius + 20.0, 0) {
                let oi = oi as usize;
                let o = &mut self.ships[oi];
                if !o.alive || dlen(o.x - sx, o.z - sz) > aura.radius + o.def.u.radius {
                    continue;
                }
                if o.side == side {
                    if aura.recharge != 0.0 && o.progress >= 1.0 {
                        o.shield = o.def.u.shield.min(o.shield + aura.recharge * strength * step);
                    }
                    if aura.repair != 0.0 && o.progress >= 1.0 && oi != n {
                        let mend = aura.repair * strength * step;
                        if o.hull < o.def.u.hull {
                            o.hull = o.def.u.hull.min(o.hull + mend);
                        } else if o.armor < o.def.u.armor {
                            o.armor = o.def.u.armor.min(o.armor + mend);
                        }
                    }
                } else if aura.slow != 0.0 {
                    any = true;
                    o.slow = (aura.slow * strength).min(0.7);
                    o.slow_time = 0.25;
                    if drain {
                        o.shield = (o.shield - 8.0 * strength * step).max(0.0);
                    }
                    if pulse {
                        o.stun = 2.2;
                    }
                }
            }
            if pulse && any {
                self.events.push(Event::Emp { x: sx, z: sz, radius: aura.radius });
            }
        }
    }

    // ------------------------------------------------------------ stealth and close combat
    fn hidden(&self, s: usize, o: usize) -> bool {
        let (s, o) = (&self.ships[s], &self.ships[o]);
        o.cloak && dlen(o.x - s.x, o.z - s.z) > DETECT + o.def.u.radius
    }
    /// cloaked while quiet: stealth ships always, lurkers only when waiting, anyone under Vanish
    fn shroud(time: f64, s: &mut Ship) {
        let calm = time - s.fired > if s.def.has(flag::QUICK_CLOAK) { 1.2 } else { 3.5 };
        if s.cloak_time > 0.0 {
            s.cloak_time -= DT;
            s.cloak = time - s.fired > 1.2;
        } else {
            s.cloak = calm && time - s.last_hit > 3.0 && (s.def.u.stealth || (s.def.has(flag::LURK) && s.order.kind == OrderKind::Idle && s.speed < 2.0));
        }
        if s.marked > 0.0 {
            s.cloak = false;
        }
    }
    /// are there enough friends close by to sing together?
    fn packed(&self, si: usize) -> bool {
        let s = &self.ships[si];
        let list = &self.cells[self.cell_at(s.z) * self.gw + self.cell_at(s.x)];
        let mut n = 0;
        for &o in list {
            if n >= 6 {
                break;
            }
            let o = &self.ships[o as usize];
            if o.p == s.p && !o.def.structure {
                n += 1;
            }
        }
        n >= 6
    }
    fn ram(&mut self, si: usize) {
        let s = &mut self.ships[si];
        s.ram_cd -= DT;
        if s.ram_cd > 0.0 || s.target == 0 {
            return;
        }
        let target = s.target;
        let Some(t) = self.get(target) else { return };
        let (tx, ty, tz, tr) = (self.ships[t].x, self.ships[t].y, self.ships[t].z, self.ships[t].def.u.radius);
        let time = self.time;
        let s = &mut self.ships[si];
        if dlen(tx - s.x, tz - s.z) > s.def.u.radius + tr + 4.0 {
            return;
        }
        s.ram_cd = 2.5;
        s.fired = time;
        let amount = s.def.u.ram.unwrap_or(0.0) * Self::strength(s);
        let (sx, sz, p) = (s.x, s.z, s.p);
        self.events.push(Event::Ram { x: tx, y: ty, z: tz });
        self.damage(t, amount, &Hit::plain(DamageType::Kinetic), sx, sz, tx, ty, tz, p as i32, true);
    }
    /// Scrap Barons pick over wrecks near their ships
    fn salvage(&mut self) {
        let rate = self.data.factions["corsairs"].subs["barons"].salvage;
        let rate = if rate > 0.0 { rate } else { 0.9 };
        for w in 0..self.wrecks.len() {
            if self.wrecks[w].alloy <= 0.0 {
                continue;
            }
            let (wx, wz) = (self.wrecks[w].x, self.wrecks[w].z);
            let taker = self.near(wx, wz, 30.0, 0).into_iter().map(|i| &self.ships[i as usize]).find(|o| o.alive && !o.def.structure && self.players[o.p].sub == "barons" && dlen(o.x - wx, o.z - wz) < 30.0).map(|o| o.p);
            let Some(taker) = taker else { continue };
            let take = self.wrecks[w].alloy.min(rate);
            self.wrecks[w].alloy -= take;
            self.players[taker].alloy += take;
        }
    }

    /// fleet battles: send idle ships towards the nearest enemy group
    fn fleet_ai(&mut self) {
        self.fleet_timer -= DT;
        if self.fleet_timer > 0.0 {
            return;
        }
        self.fleet_timer = 3.0;
        let mut sum = vec![(0.0, 0.0, 0.0f64); self.players.len()];
        for s in &self.ships {
            let c = &mut sum[s.p];
            c.0 += s.x;
            c.1 += s.z;
            c.2 += 1.0;
        }
        for p in 0..self.players.len() {
            if self.players[p].control != "ai" || sum[p].2 == 0.0 {
                continue;
            }
            let me = (sum[p].0 / sum[p].2, sum[p].1 / sum[p].2);
            let mut goal = None;
            let mut best = f64::INFINITY;
            for (q, c) in sum.iter().enumerate() {
                if c.2 == 0.0 || self.players[q].side == self.players[p].side {
                    continue;
                }
                let d = dlen(c.0 / c.2 - me.0, c.1 / c.2 - me.1);
                if d < best {
                    best = d;
                    goal = Some((c.0 / c.2, c.1 / c.2));
                }
            }
            let Some((x, z)) = goal else { continue };
            let ids: Vec<u32> = self.ships.iter().filter(|s| s.p == p && s.order.kind == OrderKind::Idle && s.target == 0).map(|s| s.id).collect();
            if !ids.is_empty() {
                self.command(p, Action::AttackMove { ids, x, z });
            }
        }
    }

    // ------------------------------------------------------------ step
    pub fn step(&mut self, commands: &[Command]) {
        self.events.clear();
        self.fx_left = FX_BUDGET;
        for c in commands {
            self.command(c.p, c.action.clone());
        }
        self.time += DT;
        self.tick += 1;
        self.rebuild_grid();
        if self.war {
            if self.tick % 6 == 1 {
                self.survey();
            }
            if self.tick % 15 == 2 {
                self.contest(0.5);
            }
            if self.scavengers && self.tick % 15 == 7 {
                self.salvage();
            }
            let mut commanders = std::mem::take(&mut self.commanders);
            for c in &mut commanders {
                c.think(self, DT);
            }
            self.commanders = commanders;
        } else if self.setup.mode != Mode::Range {
            self.fleet_ai();
        }
        for t in &mut self.players {
            if t.boost > 0.0 {
                t.boost -= DT;
            }
        }
        for s in &mut self.ships {
            s.px = s.x;
            s.pz = s.z;
            s.ph = s.heading;
            s.pbank = s.bank;
        }
        let count = self.ships.len();
        for n in 0..count {
            let time = self.time;
            let s = &mut self.ships[n];
            if !s.alive {
                continue;
            }
            s.scan -= DT;
            if s.def.u.stealth || s.def.has(flag::LURK) || s.cloak_time > 0.0 || s.cloak {
                Self::shroud(time, s);
            }
            if s.order.kind == OrderKind::Attack {
                let target = s.order.target;
                if self.get(target).is_some_and(|prey| self.hidden(n, prey)) {
                    let s = &mut self.ships[n];
                    s.order = Order { kind: OrderKind::Idle, x: s.x, z: s.z, target: 0 };
                    s.target = 0;
                }
            }
            let order = self.ships[n].order;
            if order.kind == OrderKind::Attack {
                self.ships[n].target = order.target;
            } else if self.ships[n].scan <= 0.0 && !self.ships[n].guns.is_empty() {
                self.ships[n].scan = 0.45;
                if self.players[self.ships[n].p].sub == "choir" {
                    let group = !self.ships[n].def.structure && self.packed(n);
                    self.ships[n].group = group;
                }
                let s = &self.ships[n];
                let current = if s.target != 0 { self.get(s.target) } else { None };
                let rescan = match current {
                    None => true,
                    Some(c) => self.hidden(n, c) || (self.ships[c].x - s.x).abs() + (self.ships[c].z - s.z).abs() > s.def.u.sight * 1.6,
                };
                if rescan {
                    let (sight, w) = (s.def.u.sight, s.guns[0].w.clone());
                    let t = self.find_target(n, sight, Some(&w), 0);
                    self.ships[n].target = t.map_or(0, |t| self.ships[t].id);
                }
            }
            self.movement(n);
            let s = &mut self.ships[n];
            if s.speed != 0.0 {
                s.x += dcos(s.heading) * s.speed * DT;
                s.z += dsin(s.heading) * s.speed * DT;
            }
            if !s.def.structure && (s.id as u64 + self.tick) & 1 != 0 {
                self.separate(n);
            }
            let s = &mut self.ships[n];
            if s.stun > 0.0 {
                s.stun -= DT;
            } else if s.progress >= 1.0 {
                if !s.guns.is_empty() {
                    self.weapons(n);
                }
                if self.ships[n].def.u.ram.is_some_and(|r| r != 0.0) {
                    self.ram(n);
                }
            }
            let time = self.time;
            let s = &mut self.ships[n];
            if s.frenzy > 0.0 {
                s.frenzy -= DT;
            }
            if s.weak > 0.0 {
                s.weak -= DT;
            }
            if s.marked > 0.0 {
                s.marked -= DT;
            }
            if s.def.has(flag::MEND) && s.hull < s.def.u.hull {
                s.hull = s.def.u.hull.min(s.hull + s.def.u.hull * 0.003 * DT);
            }
            let mut expired = false;
            if s.life > 0.0 {
                s.life -= DT;
                expired = s.life <= 0.0;
            }
            if expired {
                self.kill(n, -1);
            }
            let s = &mut self.ships[n];
            if s.shield_flash > 0.0 {
                s.shield_flash = (s.shield_flash - DT * 3.0).max(0.0);
            }
            if s.shield < s.def.u.shield && s.progress >= 1.0 && time - s.last_hit > 3.0 {
                s.shield = s.def.u.shield.min(s.shield + s.def.u.shield_regen * DT);
            }
            if s.def.has(flag::REPAIR) && time - s.last_hit > 5.0 && s.hull < s.def.u.hull {
                s.hull = s.def.u.hull.min(s.hull + s.def.u.hull * 0.012 * DT);
            }
            if s.repairing {
                let (max_hull, max_armor) = (s.def.u.hull, s.def.u.armor);
                if s.hull >= max_hull && s.armor >= max_armor {
                    s.repairing = false;
                } else if s.progress >= 1.0 && time - s.last_hit > REPAIR_QUIET {
                    let most = max_hull + max_armor;
                    let want = (most * REPAIR_RATE * DT).min(max_armor - s.armor + (max_hull - s.hull));
                    let cost = want * Self::repair_price(&s.def.u);
                    let (p, plate) = (s.p, want.min(max_armor - s.armor));
                    // armour comes back first, then the hull; it waits whenever the alloy is short
                    if self.players[p].alloy >= cost {
                        self.players[p].alloy -= cost;
                        s.armor += plate;
                        s.hull = max_hull.min(s.hull + (want - plate));
                    }
                }
            }
            if s.slow_time > 0.0 {
                s.slow_time -= DT;
            }
            if s.burn_time > 0.0 {
                s.burn_time -= DT;
                s.hull -= s.burn * DT;
                if s.hull <= 0.0 {
                    let by = s.burn_by;
                    self.kill(n, by);
                }
            }
        }
        self.update_shots();
        self.update_beams();
        if self.war {
            self.hazards();
            self.economy();
        }
        self.remove_dead();
        if self.winner < 0 && self.tick % 10 == 0 {
            let mut sides: Vec<i32> = if self.war {
                self.players.iter().filter(|p| p.alive).map(|p| p.side).collect()
            } else {
                self.ships.iter().map(|s| s.side).collect()
            };
            sides.sort_unstable();
            sides.dedup();
            if sides.len() <= 1 {
                self.winner = sides.first().copied().unwrap_or(-2);
            }
        }
    }

    fn remove_dead(&mut self) {
        if self.ships.iter().all(|s| s.alive) {
            return;
        }
        let mut moved = vec![u32::MAX; self.ships.len()];
        let mut n = 0;
        for i in 0..self.ships.len() {
            if self.ships[i].alive {
                moved[i] = n as u32;
                self.index.insert(self.ships[i].id, n);
                self.ships.swap(n, i);
                n += 1;
                continue;
            }
            let (id, squad) = (self.ships[i].id, self.ships[i].squad);
            self.index.remove(&id);
            if let Some(q) = self.squads.get_mut(&squad) {
                q.members.retain(|&m| m != id);
                if q.members.is_empty() {
                    self.squads.remove(&squad);
                }
            }
        }
        self.ships.truncate(n);
        // abilities cast before the next step still look ships up through the grid
        for &k in &self.used {
            self.cells[k].retain_mut(|i| {
                *i = moved[*i as usize];
                *i != u32::MAX
            });
        }
    }

    /// short fingerprint of the whole state, matching the browser game's
    pub fn hash(&self) -> u32 {
        let mut h: u32 = 2166136261;
        let mut mix = |v: f64| h = (h ^ (jround(v * 100.0) as i64 as u32)).wrapping_mul(16777619);
        for s in &self.ships {
            mix(s.id as f64);
            mix(s.x);
            mix(s.z);
            mix(s.hull + s.shield + s.armor);
        }
        for t in &self.players {
            mix(t.alloy);
            mix(t.flux);
            mix(t.data);
            mix(t.favor);
            mix(t.units);
        }
        h
    }
}
