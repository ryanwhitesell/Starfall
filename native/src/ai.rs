//! Computer opponent (port of ai.js). Plays by the same rules as a human, through commands.
use crate::dmath::*;
use crate::sim::{Action, OrderKind, Sim, STRIKE_FLUX};
use crate::tech::flag;
use std::collections::{HashMap, HashSet};

struct Skill {
    think: f64,
    income: f64,
    first_attack: f64,
    wave_start: f64,
    army: f64,
    towers: f64,
    research: usize,
    /// how many buildings may go up at once, and how fast the base keeps growing
    builders: usize,
    grow: f64,
}
const EASY: Skill = Skill { think: 3.0, income: 0.75, first_attack: 330.0, wave_start: 0.3, army: 0.55, towers: 2.0, research: 1, builders: 2, grow: 0.75 };
const NORMAL: Skill = Skill { think: 1.6, income: 1.0, first_attack: 240.0, wave_start: 0.35, army: 0.85, towers: 3.0, research: 2, builders: 3, grow: 1.0 };
const HARD: Skill = Skill { think: 0.9, income: 1.35, first_attack: 170.0, wave_start: 0.35, army: 1.0, towers: 5.0, research: 3, builders: 4, grow: 1.3 };

/// what to own, in the order to get there; repeats mean "another one"
const BUILD_ORDER: [&str; 143] = [
    "extractor", "extractor", "market", "shipyard", "siphon", "market", "lab", "pdturret", "reactor", "market", "drydock", "pdturret",
    "forge", "bastion", "bay", "market", "salvage", "battery", "shipyard", "market", "pylon", "pdturret", "disruptor", "bastion",
    "lab", "drydock", "pylon", "extractor", "siphon", "reactor", "market", "shipyard", "battery", "bastion", "lab", "forge",
    "bay", "reactor", "pdturret", "pylon", "market", "drydock", "disruptor", "battery", "bastion", "pdturret", "reactor", "shipyard",
    "lab", "market", "pylon", "forge", "bay", "salvage", "drydock", "bastion", "battery", "pdturret", "disruptor", "reactor",
    "market", "pylon", "bastion", "battery", "shipyard", "drydock", "lab", "reactor", "pdturret", "bastion", "battery", "pylon",
    "disruptor", "forge", "bay", "reactor", "bastion", "battery", "pdturret", "reactor", "market", "shipyard", "battery", "bastion",
    "lab", "pylon", "drydock", "pdturret", "forge", "bay", "disruptor", "reactor", "bastion", "battery", "pdturret", "pylon",
    "shipyard", "lab", "salvage", "bastion", "battery", "reactor", "pdturret", "disruptor", "pylon", "drydock", "bastion", "battery",
    "forge", "bay", "reactor", "reactor", "market", "shipyard", "battery", "bastion", "lab", "pylon", "drydock", "pdturret",
    "forge", "bay", "disruptor", "reactor", "bastion", "battery", "pdturret", "pylon", "shipyard", "lab", "salvage", "bastion",
    "battery", "reactor", "pdturret", "disruptor", "pylon", "drydock", "bastion", "battery", "forge", "bay", "reactor",
];
const DEFENCE: [&str; 5] = ["pdturret", "bastion", "battery", "pylon", "disruptor"];

/// share of the army by role
fn mix(role: &str) -> f64 {
    match role {
        "interceptor" => 0.36,
        "bomber" => 0.14,
        "gunship" => 0.22,
        "frigate" => 0.2,
        "capital" => 0.05,
        "special" => 0.03,
        _ => 0.0,
    }
}

pub struct Commander {
    p: usize,
    easy: bool,
    skill: &'static Skill,
    home: (f64, f64),
    to_centre: f64,
    fx: f64,
    fz: f64,
    research: Vec<String>,
    timer: f64,
    wave: f64,
    expedition: u32,
    attacking: HashSet<u32>,
    // indices into sim.ships, valid for the duration of one think
    mine: Vec<usize>,
    theirs: Vec<usize>,
}

fn dist(a: (f64, f64), b: (f64, f64)) -> f64 {
    dlen(a.0 - b.0, a.1 - b.1)
}

impl Commander {
    pub fn new(sim: &mut Sim, p: usize) -> Commander {
        let level = sim.players[p].level.clone();
        let skill: &'static Skill = match level.as_str() {
            "easy" => &EASY,
            "hard" => &HARD,
            _ => &NORMAL,
        };
        let start = sim.setup.map.starts[p];
        let to_centre = sim.facing(p);
        sim.players[p].income = skill.income;
        let f = &sim.data.factions[&sim.players[p].faction];
        let u = &f.units;
        let special = sim.base[sim.players[p].roster[5]].id.clone();
        let research = [
            "shipyard", "drydock", &u[0], "forge", "extractor", &u[3], &u[2], "pdturret", "bay", "lab",
            &u[1], "bastion", &u[4], "nexus", &special, "battery", "siphon", "reactor", "pylon", "disruptor", "salvage",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        Commander {
            p,
            easy: level == "easy",
            skill,
            home: (start.x, start.z),
            to_centre,
            fx: dcos(to_centre),
            fz: dsin(to_centre),
            research,
            timer: 1.0 + p as f64 * 0.13,
            wave: skill.wave_start,
            expedition: 0,
            attacking: HashSet::new(),
            mine: Vec::new(),
            theirs: Vec::new(),
        }
    }

    pub fn think(&mut self, sim: &mut Sim, dt: f64) {
        self.timer -= dt;
        if self.timer > 0.0 || sim.winner >= 0 || !sim.players[self.p].alive {
            return;
        }
        self.timer = self.skill.think;
        self.look(sim);
        let nexus = self.mine.iter().map(|&i| &sim.ships[i]).find(|s| s.def.u.kind == "nexus").map_or(self.home, |s| (s.x, s.z));
        let building = self.construct(sim, nexus);
        self.expand(sim, nexus);
        let upgrade = self.study(sim);
        self.produce(sim, building.max(upgrade));
        self.fight(sim, nexus);
        self.use_strike(sim);
        self.use_ability(sim);
        self.mend(sim);
    }

    /// have damaged ships and buildings mended once there is alloy to spare
    fn mend(&self, sim: &mut Sim) {
        if sim.players[self.p].alloy < 300.0 {
            return;
        }
        let ids: Vec<u32> = self.mine.iter().map(|&i| &sim.ships[i]).filter(|s| !s.repairing && s.progress >= 1.0 && sim.time - s.last_hit > 4.0 && s.hull + s.armor < (s.def.u.hull + s.def.u.armor) * 0.75).take(40).map(|s| s.id).collect();
        if !ids.is_empty() {
            sim.command(self.p, Action::Repair { ids, on: true });
        }
    }

    fn look(&mut self, sim: &Sim) {
        self.mine.clear();
        self.theirs.clear();
        let side = sim.players[self.p].side;
        for (i, s) in sim.ships.iter().enumerate() {
            if s.p == self.p {
                self.mine.push(i);
            } else if s.side != side {
                self.theirs.push(i);
            }
        }
    }

    fn send(&self, sim: &mut Sim, ids: Vec<u32>, x: f64, z: f64) {
        if !ids.is_empty() {
            sim.command(self.p, Action::AttackMove { ids, x, z });
        }
    }

    /// first legal spot on widening circles around a point
    fn find_spot(&self, sim: &mut Sim, ty: usize, cx: f64, cz: f64) -> Option<(f64, f64)> {
        let mut r = 0.0f64;
        while r <= 240.0 {
            let n = jround((TAU * r) / 24.0).max(1.0);
            let mut i = 0.0;
            while i < n {
                let a = self.to_centre + (i / n) * TAU;
                let at = sim.placement(self.p, ty, cx + dcos(a) * r, cz + dsin(a) * r);
                if at.ok {
                    return Some((at.x, at.z));
                }
                i += 1.0;
            }
            r += 14.0;
        }
        None
    }

    fn construct(&mut self, sim: &mut Sim, nexus: (f64, f64)) -> f64 {
        let p = self.p;
        let mut have: HashMap<&str, u32> = HashMap::new();
        let mut towers = 0.0;
        let mut building = 0;
        for &i in &self.mine {
            let s = &sim.ships[i];
            if !s.def.structure {
                continue;
            }
            let id = sim.base[s.ty].id.as_str();
            *have.entry(id).or_default() += 1;
            if DEFENCE.contains(&id) {
                towers += 1.0;
            }
            if s.progress < 1.0 {
                building += 1;
            }
        }
        // several things go up at once, and the whole base keeps growing as the game goes on
        if building >= self.skill.builders {
            return 0.0;
        }
        let total = self.mine.iter().filter(|&&i| sim.ships[i].def.structure).count() as f64;
        let room = (16.0 + sim.time / 25.0) * self.skill.grow;
        let mut need: HashMap<&str, u32> = HashMap::new();
        let time = sim.time;
        let mut want = BUILD_ORDER.iter().copied().find(|&ty| {
            *need.entry(ty).or_default() += 1;
            if DEFENCE.contains(&ty) && towers >= self.skill.towers * 2.0 + (time / 150.0).floor() {
                return false;
            }
            // a building with a limit is skipped once it is reached
            if let Some(limit) = sim.base[sim.type_of[ty]].unit.limit.filter(|l| *l != 0.0) {
                if f64::from(have.get(ty).copied().unwrap_or(0)) >= limit {
                    return false;
                }
            }
            if ty == "extractor" || ty == "siphon" {
                let gas = ty == "siphon";
                if !sim.nodes.iter().any(|n| n.gas == gas && n.owner == 0 && n.amount > 0.0 && dist((n.x, n.z), nexus) < 170.0) {
                    return false;
                }
            }
            have.get(ty).copied().unwrap_or(0) < need[ty]
        });
        if sim.players[p].draw > sim.players[p].supply - 3.0 {
            want = Some("reactor");
        } else if total >= room {
            return 0.0;
        }
        let Some(want) = want else { return 0.0 };
        let ty = sim.type_of[want];
        let cost = sim.def(p, ty).u.cost.unwrap_or_default();
        if sim.players[p].alloy < cost.alloy || sim.players[p].flux < cost.flux {
            return cost.alloy;
        }
        let at = if want == "extractor" || want == "siphon" {
            let gas = want == "siphon";
            let mut node: Option<(f64, f64)> = None;
            for n in &sim.nodes {
                if n.gas == gas && n.owner == 0 && n.amount > 0.0 && node.is_none_or(|b| dist((n.x, n.z), nexus) < dist(b, nexus)) {
                    node = Some((n.x, n.z));
                }
            }
            node.and_then(|n| self.find_spot(sim, ty, n.0, n.1))
        } else {
            let (fx, fz) = (self.fx, self.fz);
            if DEFENCE.contains(&want) {
                // arcs of defences facing the enemy, each row further out
                let k = (towers / 2.0).floor();
                let forward = 66.0 + (k / 6.0).floor() * 24.0;
                let flank = (if towers as i64 % 2 != 0 { 1.0 } else { -1.0 }) * (18.0 + (k % 6.0) * 24.0);
                self.find_spot(sim, ty, nexus.0 + fx * forward - fz * flank, nexus.1 + fz * forward + fx * flank)
            } else {
                // everything else spirals out from the nexus, a little further for each building
                let a = total * 2.39996 + self.to_centre;
                let r = 48.0 + 15.0 * total.sqrt();
                self.find_spot(sim, ty, nexus.0 + dcos(a) * r, nexus.1 + dsin(a) * r)
            }
        };
        if let Some((x, z)) = at {
            sim.command(p, Action::Build { kind: want.to_string(), x, z });
        }
        0.0
    }

    /// one squadron takes neutral sites and escorts new mines
    fn expand(&mut self, sim: &mut Sim, nexus: (f64, f64)) {
        let p = self.p;
        let squad_of = |sim: &Sim, mine: &[usize], q: u32| mine.iter().copied().filter(|&i| sim.ships[i].squad == q).collect::<Vec<_>>();
        let mut escort = squad_of(sim, &self.mine, self.expedition);
        if escort.is_empty() {
            let free = self.mine.iter().map(|&i| &sim.ships[i]).find(|s| s.def.u.role == "interceptor" && !self.attacking.contains(&s.id));
            let Some(free) = free else { return };
            if sim.time < 45.0 {
                return;
            }
            self.expedition = free.squad;
            escort = squad_of(sim, &self.mine, self.expedition);
        }
        // (x, z, is a resource field, gas)
        let mut goal: Option<(f64, f64, bool, bool)> = None;
        let mut best = f64::INFINITY;
        let (mut ore, mut gas) = (0, 0);
        for n in &sim.nodes {
            if n.owner != 0 && sim.index.get(&n.owner).is_some_and(|&i| sim.ships[i].p == p) && n.amount > 600.0 {
                if n.gas {
                    gas += 1;
                } else {
                    ore += 1;
                }
            }
        }
        let pl = &sim.players[p];
        let need_ore = ore < 3 && pl.alloy >= 140.0;
        let source = sim.data.factions[&pl.faction].source.as_str();
        let side = pl.side;
        let mut consider = |x: f64, z: f64, resource: bool, flux: bool, weight: f64| {
            let d = dist((x, z), nexus) * weight;
            if d < best {
                best = d;
                goal = Some((x, z, resource, flux));
            }
        };
        for o in &sim.objectives {
            if o.owner >= 0 && sim.players[o.owner as usize].side == side {
                continue;
            }
            let kind = if o.relay { "relay" } else { "derelict" };
            consider(o.x, o.z, false, false, (if kind == source { 0.8 } else { 1.2 }) * if need_ore { 1.6 } else { 1.0 });
        }
        for n in &sim.nodes {
            if n.owner != 0 || n.amount <= 0.0 {
                continue;
            }
            if !n.gas && need_ore {
                consider(n.x, n.z, true, false, if ore < 2 { 0.4 } else { 0.7 });
            } else if n.gas && gas < 2 && sim.players[p].alloy >= 200.0 {
                consider(n.x, n.z, true, true, 1.0);
            }
        }
        let Some((gx, gz, resource, flux)) = goal else { return };
        let ids = escort.iter().map(|&i| &sim.ships[i]).filter(|s| s.order.kind == OrderKind::Idle && dist((s.x, s.z), (gx, gz)) > 24.0).map(|s| s.id).collect();
        self.send(sim, ids, gx, gz);
        if resource {
            let kind = if flux { "siphon" } else { "extractor" };
            let ty = sim.type_of[kind];
            if sim.placement(p, ty, gx, gz).ok {
                sim.command(p, Action::Build { kind: kind.to_string(), x: gx, z: gz });
            }
        }
    }

    /// `saving` is Alloy set aside for a building or an upgrade
    fn produce(&mut self, sim: &mut Sim, mut saving: f64) {
        let p = self.p;
        let mut count: HashMap<String, f64> = HashMap::new();
        let mut army = 0.0;
        for &i in &self.mine {
            let s = &sim.ships[i];
            if !s.def.structure {
                *count.entry(s.def.u.role.clone()).or_default() += 1.0;
                army += 1.0;
            }
            if let Some(queue) = s.queue.clone() {
                for q in queue {
                    let role = sim.def(p, q.ty).u.role.clone();
                    *count.entry(role).or_default() += q.n;
                    army += q.n;
                }
            }
        }
        let goal = jround(sim.cap * self.skill.army);
        // while the base is small for the time of the game, buildings get the Alloy before more ships do
        let growing = (self.mine.iter().filter(|&&i| sim.ships[i].def.structure).count() as f64) < (16.0 + sim.time / 25.0) * self.skill.grow * 0.65;
        let drydock = sim.type_of["drydock"];
        let mut yards: Vec<usize> = self.mine.iter().copied().filter(|&i| sim.ships[i].queue.is_some() && sim.ships[i].progress >= 1.0).collect();
        yards.sort_by_key(|&i| sim.ships[i].ty != drydock);
        for yard in yards {
            if sim.ships[yard].queue.as_ref().map_or(0, |q| q.len()) >= 2 || army >= goal {
                continue;
            }
            let mut pick: Option<(usize, f64, f64, f64, String)> = None; // type, alloy, flux, n, role
            let mut gap = f64::NEG_INFINITY;
            for unit in sim.players[p].roster.clone() {
                let o = sim.offer(yard, unit);
                if !o.locked.is_empty() {
                    continue;
                }
                let def = sim.def(p, unit);
                let role = def.u.role.clone();
                // specialists with no fleet limit are worth fielding in numbers
                let limit = sim.limit_of(&def);
                let share = if role == "special" && limit == f64::INFINITY { 0.12 } else { mix(&role) };
                // a flagship that can be paid for comes before anything else
                let flagship = role == "special" && limit < f64::INFINITY && army >= goal * 0.3;
                let deficit = if flagship { 1.0 } else { share - count.get(&role).copied().unwrap_or(0.0) / f64::max(army, 30.0) };
                if role == "special" && sim.players[p].favor < o.cost.favor {
                    continue;
                }
                if deficit > gap {
                    gap = deficit;
                    pick = Some((unit, o.cost.alloy, o.cost.flux, o.n, role));
                }
            }
            let Some((unit, alloy, flux, n, role)) = pick else { continue };
            let yard_is_drydock = sim.ships[yard].ty == drydock;
            let enough = sim.players[p].alloy >= alloy && sim.players[p].flux >= flux;
            if !enough {
                // a big ship worth waiting for: the other yards leave the Alloy alone
                if yard_is_drydock && army >= goal * 0.25 && sim.players[p].flux >= flux {
                    saving = saving.max(alloy);
                }
                continue;
            }
            // a fair fleet comes first; after that, take turns between saving up and building ships
            if army >= goal * if growing { 0.25 } else { 0.5 } && !yard_is_drydock && (growing || sim.time % 90.0 < 35.0) && sim.players[p].alloy < alloy + saving {
                continue;
            }
            let id = sim.ships[yard].id;
            let name = sim.base[unit].id.clone();
            sim.command(p, Action::Produce { id, unit: name });
            *count.entry(role).or_default() += n;
            army += n;
        }
    }

    fn study(&mut self, sim: &mut Sim) -> f64 {
        let p = self.p;
        let doctrine = sim.data.factions[&sim.players[p].faction].doctrine.clone();
        if !doctrine.is_empty() && sim.next_research(p, &doctrine).3.is_empty() && sim.players[p].levels.get(&doctrine).copied().unwrap_or(0) < self.skill.research {
            sim.command(p, Action::Research { key: doctrine });
        }
        let types: HashSet<&str> = self.mine.iter().map(|&i| sim.base[sim.ships[i].ty].id.as_str()).collect();
        let types: HashSet<String> = types.into_iter().map(String::from).collect();
        for tier in 0..self.skill.research {
            for ty in &self.research {
                if sim.players[p].levels.get(ty).copied().unwrap_or(0) != tier || !types.contains(ty) {
                    continue;
                }
                let (_, cost, _, reason) = sim.next_research(p, ty);
                if !reason.is_empty() && reason != "Not enough resources" {
                    continue;
                }
                if reason.is_empty() {
                    sim.command(p, Action::Research { key: ty.clone() });
                    return 0.0;
                }
                // worth saving for only once the Data is there
                return if sim.players[p].data >= cost.data { cost.alloy } else { 0.0 };
            }
        }
        0.0
    }

    fn fight(&mut self, sim: &mut Sim, nexus: (f64, f64)) {
        let army: Vec<usize> = self.mine.iter().copied().filter(|&i| !sim.ships[i].def.structure && sim.ships[i].squad != self.expedition).collect();
        self.attacking.retain(|id| sim.index.contains_key(id));
        let ready = |sim: &Sim, i: usize| sim.ships[i].order.kind == OrderKind::Idle && sim.ships[i].target == 0;
        let threat = self.theirs.iter().map(|&i| &sim.ships[i]).find(|s| !s.def.structure && dist((s.x, s.z), nexus) < 180.0).map(|s| (s.x, s.z));
        if let Some((x, z)) = threat {
            let ids = army.iter().copied().filter(|&i| ready(sim, i)).map(|i| sim.ships[i].id).collect();
            self.send(sim, ids, x, z);
            return;
        }
        let gather = (nexus.0 + self.fx * 80.0, nexus.1 + self.fz * 80.0);
        let waiting: Vec<usize> = army.iter().copied().filter(|&i| !self.attacking.contains(&sim.ships[i].id)).collect();
        // strike when the fleet is big enough; late in a long game, strike with what there is
        let enough = f64::max(14.0, sim.cap * self.skill.army * self.wave * if sim.time > 900.0 { 0.7 } else { 1.0 });
        if sim.time >= self.skill.first_attack && army.len() as f64 >= enough && waiting.len() as f64 >= f64::max(8.0, army.len() as f64 * 0.4) {
            for &i in &army {
                self.attacking.insert(sim.ships[i].id);
            }
            self.wave = f64::min(0.8, self.wave + 0.08);
        } else {
            let ids = waiting.iter().copied().filter(|&i| ready(sim, i) && dist((sim.ships[i].x, sim.ships[i].z), gather) > 70.0).map(|i| sim.ships[i].id).collect();
            self.send(sim, ids, gather.0, gather.1);
        }
        if self.attacking.is_empty() {
            return;
        }
        let force: Vec<u32> = army.iter().copied().filter(|&i| self.attacking.contains(&sim.ships[i].id) && ready(sim, i)).map(|i| sim.ships[i].id).collect();
        if force.is_empty() {
            return;
        }
        // finish off whoever is nearest to home
        let mut goal = None;
        let mut best = f64::INFINITY;
        for &i in &self.theirs {
            let s = &sim.ships[i];
            if !s.def.structure {
                continue;
            }
            let d = dist((s.x, s.z), nexus) * if s.def.u.kind == "nexus" { 1.15 } else { 1.0 };
            if d < best {
                best = d;
                goal = Some((s.x, s.z));
            }
        }
        let goal = goal.or_else(|| self.theirs.first().map(|&i| (sim.ships[i].x, sim.ships[i].z)));
        if let Some((x, z)) = goal {
            self.send(sim, force, x, z);
        }
    }

    fn use_strike(&mut self, sim: &mut Sim) {
        let me = &sim.players[self.p];
        if me.has.flags & flag::STRIKE == 0 || sim.time < me.strike_ready || me.flux < STRIKE_FLUX {
            return;
        }
        let mut target = None;
        let mut best = 0.0;
        for &i in &self.theirs {
            let s = &sim.ships[i];
            let value = match s.def.u.cost.map(|c| c.alloy) {
                Some(a) if a != 0.0 => a,
                _ => 500.0,
            };
            if s.def.structure && value > best {
                best = value;
                target = Some((s.x, s.z));
            }
        }
        if let Some((x, z)) = target {
            sim.command(self.p, Action::Strike { x, z });
        }
    }

    /// aim the commander ability where it does the most good
    fn use_ability(&mut self, sim: &mut Sim) {
        let me = &sim.players[self.p];
        let power = sim.data.sub(&me.faction, &me.sub).ability.clone();
        if self.easy || sim.time < me.ability_ready || me.flux < power.flux {
            return;
        }
        let offensive = ["mark", "weaken", "plague", "silence"].contains(&power.effect.as_str());
        let juryrig = power.effect == "juryrig";
        // (x, z, weight)
        let pool: Vec<(f64, f64, f64)> = if juryrig {
            sim.wrecks.iter().filter(|w| w.ty.is_some()).map(|w| (w.x, w.z, 1.0)).collect()
        } else {
            let weigh = |i: usize| {
                let s = &sim.ships[i];
                (s.x, s.z, if s.def.cls >= 2 { 3.0 } else { 1.0 })
            };
            if offensive {
                self.theirs.iter().copied().filter(|&t| self.mine.iter().any(|&m| dist((sim.ships[m].x, sim.ships[m].z), (sim.ships[t].x, sim.ships[t].z)) < 130.0)).map(weigh).collect()
            } else {
                self.mine.iter().copied().filter(|&i| sim.time - sim.ships[i].last_hit < 2.0).map(weigh).collect()
            }
        };
        let mut best = None;
        let mut most = if juryrig { 3.0 } else { 4.0 };
        let mut i = 0;
        while i < pool.len() {
            let a = pool[i];
            let n: f64 = pool.iter().filter(|s| dist((s.0, s.1), (a.0, a.1)) < power.radius).map(|s| s.2).sum();
            if n > most {
                most = n;
                best = Some((a.0, a.1));
            }
            i += 1 + (pool.len() >> 5);
        }
        if let Some((x, z)) = best {
            sim.command(self.p, Action::Ability { x, z });
        }
    }
}
