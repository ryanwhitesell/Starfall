//! Upgrades: turns base stats + a player's research into the stats actually used.
use std::collections::BTreeMap;
use crate::data::*;
use crate::dmath::jround;
use std::collections::HashMap;
use std::rc::Rc;

pub const TIERS: [(f64, f64, f64); 3] = [(150.0, 30.0, 20.0), (300.0, 80.0, 35.0), (500.0, 150.0, 50.0)]; // alloy, data, seconds
pub const DOCTRINE_COST: [f64; 3] = [50.0, 110.0, 180.0];
const FORGE_DAMAGE: [f64; 4] = [1.0, 1.07, 1.14, 1.22];

/// faction-wide effects of each doctrine tier: [shield, damage, hull, speed]
fn doctrine(faction: &str) -> [Option<[f64; 4]>; 4] {
    match faction {
        "concord" => [Some([1.0, 1.08, 1.16, 1.25]), Some([1.0, 1.0, 1.05, 1.1]), None, None],
        "dominion" => [None, Some([1.0, 1.06, 1.12, 1.18]), Some([1.0, 1.0, 1.05, 1.1]), None],
        "corsairs" => [None, Some([1.0, 1.0, 1.05, 1.1]), None, Some([1.0, 1.06, 1.12, 1.18])],
        _ => [None, None, None, None],
    }
}

/// yes/no abilities granted by upgrades and passives
pub mod flag {
    macro_rules! flags {
        ($($name:ident = $bit:expr, $text:literal;)*) => {
            $(pub const $name: u32 = 1 << $bit;)*
            pub fn named(name: &str) -> u32 { match name { $($text => $name,)* _ => 0 } }
        };
    }
    flags! {
        STRIKE = 0, "strike"; SLOT2 = 1, "slot2"; DATA = 2, "data"; REPAIR = 3, "repair"; REGROW = 4, "regrow";
        INTERCEPT = 5, "intercept"; CARRIER = 6, "carrier"; OVERCHARGE = 7, "overcharge"; PIERCE = 8, "pierce";
        EVADE = 9, "evade"; TRAIL = 10, "trail"; DRONE = 11, "drone"; REFINE = 12, "refine"; UNLOCK_CAPITAL = 13, "unlockCapital";
        EMP = 14, "emp"; THROUGH = 15, "through"; HEIST = 16, "heist"; DRAIN = 17, "drain"; EXPLODE = 18, "explode";
        LAST_STAND = 19, "lastStand"; SPLIT = 20, "split"; QUICK_CLOAK = 21, "quickCloak"; WALL = 22, "wall";
        PARALLEL = 23, "parallel"; MEND = 24, "mend"; LURK = 25, "lurk";
    }
}

/// Every buildable thing with the fields the rules expect. Index = type id.
#[derive(Clone)]
pub struct Base {
    pub id: String,
    pub cls: usize,
    pub structure: bool,
    pub unit: Unit,
}

pub fn base_defs(data: &Data, custom: &[(String, Unit)]) -> Vec<Base> {
    let cls = |size: &str| match size {
        "medium" => 1,
        "large" => 2,
        "structure" => 3,
        _ => 0,
    };
    let mut out: Vec<Base> = Vec::new();
    for (id, u) in &data.ships {
        out.push(Base { id: id.clone(), cls: cls(&u.size), structure: false, unit: u.clone() });
    }
    for (id, u) in custom {
        out.push(Base { id: id.clone(), cls: cls(&u.size), structure: false, unit: u.clone() });
    }
    for (id, u) in &data.structures {
        let mut u = u.clone();
        u.fighter = false;
        u.squad = 1.0;
        u.speed = 0.0;
        u.accel = 0.0;
        u.role = u.kind.clone();
        out.push(Base { id: id.clone(), cls: 3, structure: true, unit: u });
    }
    out
}

#[derive(Clone)]
pub struct Gun {
    pub at: [f64; 3],
    pub w: Rc<Weapon>,
}

/// Stats of one unit type for one player.
#[derive(Clone)]
pub struct Def {
    pub ty: usize,
    pub cls: usize,
    pub structure: bool,
    pub u: Unit,
    pub flags: u32,
    pub level: usize,
    pub build_speed: f64,
    pub research_speed: f64,
    pub guns: Vec<Gun>,
}

impl Def {
    pub fn has(&self, f: u32) -> bool {
        self.flags & f != 0
    }
}

/// the stat an upgrade names, if this unit has it
fn stat<'a>(d: &'a mut Def, key: &str) -> Option<&'a mut f64> {
    let u = &mut d.u;
    Some(match key {
        "accel" => &mut u.accel,
        "hull" => &mut u.hull,
        "speed" => &mut u.speed,
        "shield" => &mut u.shield,
        "turn" => &mut u.turn,
        "sight" => &mut u.sight,
        "armor" => &mut u.armor,
        "squad" => &mut u.squad,
        "researchSpeed" => &mut d.research_speed,
        "buildSpeed" => &mut d.build_speed,
        "reach" => return u.reach.as_mut(),
        "capture" => return u.capture.as_mut(),
        "ram" => return u.ram.as_mut(),
        "buildRange" => return u.build_range.as_mut(),
        "dataRate" => return u.data_rate.as_mut(),
        "trade" => return u.trade.as_mut(),
        "tradeFlux" => return u.trade_flux.as_mut(),
        "salvage" => return u.salvage.as_mut(),
        "power" => return u.power.as_mut(),
        "rate" => return u.rate.as_mut(),
        _ => return None,
    })
}

fn weapon_stat<'a>(w: &'a mut Weapon, key: &str) -> Option<&'a mut f64> {
    Some(match key {
        "range" => &mut w.range,
        "cooldown" => &mut w.cooldown,
        "tracking" => &mut w.tracking,
        "splash" => &mut w.splash,
        "damage" => &mut w.damage,
        "burst" => &mut w.burst,
        _ => return None,
    })
}

pub type Levels = HashMap<String, usize>;

/// which tech buildings a player currently owns
#[derive(Clone, Default, PartialEq)]
pub struct Has {
    pub types: Vec<bool>,
    pub flags: u32,
    pub forge: bool,
    pub bay: bool,
}

// percentages from a balance file (100 = unchanged): for everyone, per faction, per unit
pub const BALANCE_STATS: [&str; 8] = ["hull", "armor", "shield", "damage", "range", "speed", "cost", "buildTime"];

#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Balance {
    pub all: BTreeMap<String, f64>,
    pub factions: BTreeMap<String, BTreeMap<String, f64>>,
    pub units: BTreeMap<String, BTreeMap<String, f64>>,
}

impl Balance {
    /// only known stats, within limits
    pub fn clean(&self) -> Balance {
        let block = |b: &BTreeMap<String, f64>| -> BTreeMap<String, f64> {
            b.iter().filter(|(k, v)| BALANCE_STATS.contains(&k.as_str()) && v.is_finite() && **v != 100.0).map(|(k, v)| (k.clone(), v.clamp(10.0, 1000.0))).collect()
        };
        let group = |g: &BTreeMap<String, BTreeMap<String, f64>>| g.iter().take(200).map(|(id, b)| (id.clone(), block(b))).filter(|(_, b)| !b.is_empty()).collect();
        Balance { all: block(&self.all), factions: group(&self.factions), units: group(&self.units) }
    }
    pub fn is_empty(&self) -> bool {
        self.all.is_empty() && self.factions.is_empty() && self.units.is_empty()
    }
    fn factor(&self, faction: &str, id: &str, stat: &str) -> f64 {
        let mut m = 1.0;
        for b in [Some(&self.all), self.factions.get(faction), self.units.get(id)].into_iter().flatten() {
            if let Some(v) = b.get(stat) {
                m *= v / 100.0;
            }
        }
        m
    }
}

fn apply_balance(def: &mut Def, balance: &Balance, faction: &str, id: &str) {
    let f = |stat: &str| balance.factor(faction, id, stat);
    def.u.hull *= f("hull");
    def.u.armor *= f("armor");
    def.u.shield *= f("shield");
    def.u.speed *= f("speed");
    def.u.build_time *= f("buildTime");
    for g in &mut def.guns {
        let w = Rc::make_mut(&mut g.w);
        w.damage *= f("damage");
        w.range *= f("range");
    }
    if let Some(c) = def.u.cost.as_mut() {
        c.alloy = jround(c.alloy * f("cost"));
        c.flux = jround(c.flux * f("cost"));
    }
}

#[allow(clippy::too_many_arguments)]
pub fn effective_def(data: &Data, base: &Base, ty: usize, faction: &str, levels: &Levels, has: &Has, sub: &str, fleet: bool, custom_weapons: &[(String, Weapon)], balance: &Balance) -> Def {
    let level = *levels.get(&base.id).unwrap_or(&0);
    let mut def = Def { ty, cls: base.cls, structure: base.structure, u: base.unit.clone(), flags: 0, level, build_speed: 1.0, research_speed: 1.0, guns: Vec::new() };
    for system in &base.unit.systems {
        def.flags |= flag::named(system);
    }
    let find = |name: &str| custom_weapons.iter().find(|(id, _)| id == name).map(|(_, w)| w).or_else(|| data.weapons.get(name));
    let mut guns: Vec<([f64; 3], Weapon)> = base
        .unit
        .weapons
        .iter()
        .map(|m| (m.at, find(&format!("{}_{}", m.weapon, faction)).or_else(|| find(&m.weapon)).expect("unknown weapon").clone()))
        .collect();

    if let Some(tiers) = data.upgrades.get(&base.id) {
        for tier in tiers.iter().take(def.level) {
            for (k, v) in &tier.stats {
                if let Some(s) = stat(&mut def, k) {
                    *s *= v;
                }
            }
            for (k, v) in &tier.add {
                if let Some(s) = stat(&mut def, k) {
                    *s += v;
                }
            }
            if let Some(a) = def.u.aura.as_mut() {
                for (k, v) in &tier.aura {
                    match k.as_str() {
                        "radius" => a.radius *= v,
                        "recharge" => a.recharge *= v,
                        "repair" => a.repair *= v,
                        "slow" => a.slow *= v,
                        _ => {}
                    }
                }
            }
            for (_, w) in guns.iter_mut() {
                if tier.only.is_some_and(|only| w.kind != only) {
                    continue;
                }
                for (k, v) in &tier.weapon {
                    if let Some(s) = weapon_stat(w, k) {
                        *s *= v;
                    }
                }
                for (k, v) in &tier.weapon_add {
                    if let Some(s) = weapon_stat(w, k) {
                        *s = if *s == 0.0 { 1.0 } else { *s } + v;
                    }
                }
            }
            if let (Some(scale), Some(c)) = (tier.cost_scale, def.u.cost.as_mut()) {
                c.alloy = jround(c.alloy * scale);
                c.flux = jround(c.flux * scale);
            }
            for f in &tier.flags {
                def.flags |= flag::named(f);
            }
        }
    }

    let forge = if has.forge { *levels.get("forge").unwrap_or(&0) } else { 0 };
    let bay = if has.bay { *levels.get("bay").unwrap_or(&0) } else { 0 };
    let [d_shield, d_damage, d_hull, d_speed] = doctrine(faction);
    let rank = *levels.get(&format!("doctrine_{faction}")).unwrap_or(&0);
    let damage = FORGE_DAMAGE[forge] * d_damage.map_or(1.0, |t| t[rank]);
    for (_, w) in guns.iter_mut() {
        w.damage *= damage;
        if def.flags & flag::PIERCE != 0 {
            w.effects.pierce = true;
        }
        if def.flags & flag::THROUGH != 0 {
            w.through = true;
        }
    }
    if !def.structure {
        if bay >= 1 {
            def.u.hull *= 1.1;
            def.u.armor *= 1.1;
        }
        if bay >= 2 {
            def.u.shield *= 1.12;
        }
        if bay >= 3 {
            def.flags |= flag::REPAIR;
        }
        if let Some(t) = d_hull {
            def.u.hull *= t[rank];
        }
        if let Some(t) = d_shield {
            def.u.shield *= t[rank];
        }
        if let Some(t) = d_speed {
            def.u.speed *= t[rank];
        }
    }
    // what the sub-faction always does
    for (_, w) in guns.iter_mut() {
        match sub {
            "redjaw" => w.vs[3] *= 1.25,
            "blight" => w.effects.burn = w.effects.burn.max(2.5),
            "nullcourt" => w.effects.drain = 1.25,
            "starwatch" => w.range *= 1.06,
            _ => {}
        }
    }
    if sub == "starwatch" {
        def.u.sight *= 1.25;
    }
    if !def.structure {
        match sub {
            "aegis" => def.u.shield *= 1.15,
            "verdant" => def.flags |= flag::MEND,
            "ghost" => def.flags |= flag::LURK,
            _ => {}
        }
        // evens out sub-factions whose passive is worth more than another's
        let s = data.factions[faction].subs.get(sub);
        let mut tough = s.map_or(1.0, |s| if fleet { s.fleet_durability } else { s.durability });
        if tough == 0.0 {
            tough = 1.0;
        }
        def.u.hull *= tough;
        def.u.armor *= tough;
        def.u.shield *= tough;
    }
    def.guns = guns.into_iter().map(|(at, w)| Gun { at, w: Rc::new(w) }).collect();
    if !balance.is_empty() {
        apply_balance(&mut def, balance, faction, &base.id);
    }
    def
}
