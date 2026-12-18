//! A match as the player sees it: selection, orders, camera shortcuts and messages
//! (port of the state and controls in main.js, input.js and hud.js).
use crate::data::Data;
use crate::scene::{looks, Camera, Look, Markers, Seen, View, HIDDEN};
use crate::sim::{Action, Command, Event, OrderKind, Setup, Sim};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

#[derive(Clone, Copy, PartialEq)]
pub enum BuildTab {
    Ships,
    Buildings,
    Defenses,
    Upgrades,
    Powers,
}

pub struct Match {
    pub sim: Sim,
    pub looks: Vec<Look>,
    pub me: usize,
    /// false for the battle that plays behind the menus
    pub started: bool,
    pub online: bool,
    pub selected: HashSet<u32>,
    /// an enemy that was clicked on: its health shows
    pub inspect: Option<u32>,
    pub groups: [Vec<u32>; 10],
    pub markers: Vec<Markers>,
    pub dodges: HashMap<u32, f64>,
    pub commands: Vec<Command>,
    /// orders waiting to be sent to the other players
    pub outbox: Vec<Command>,
    pub paused: bool,
    pub speed: f64,
    pub placing: Option<usize>,
    pub aiming: bool,
    /// the type of large ship waiting for a place to arrive
    pub warping: Option<usize>,
    pub casting: bool,
    pub attack_armed: bool,
    pub box_mode: bool,
    pub research_open: bool,
    /// which part of the build menu is showing, the yard it last saw and where to go back to
    pub tab: BuildTab,
    pub tab_yard: Option<u32>,
    pub tab_before: Option<BuildTab>,
    /// the buildings a first press of Sell asked about, and when that question lapses
    pub sell_armed: Option<(Vec<u32>, f64)>,
    pub accumulator: f64,
    pub alert_at: Option<(f64, f64)>,
    pub alert_until: f64,
    pub toast: String,
    pub toast_until: f64,
    /// when the last low-power warning was shown
    pub low_toast: f64,
    /// seconds of real time since the program started
    pub now: f64,
    pub ended: Option<bool>,
    /// the end panel has been closed to keep watching
    pub watching: bool,
}

impl Match {
    pub fn new(data: Rc<Data>, setup: Setup, me: Option<usize>, started: bool) -> Match {
        let me = me.unwrap_or_else(|| setup.players.iter().position(|p| p.control == "human").unwrap_or(0));
        let sim = Sim::new(data, setup);
        let looks = looks(&sim);
        Match {
            sim,
            looks,
            me,
            started,
            online: false,
            selected: HashSet::new(),
            groups: Default::default(),
            markers: Vec::new(),
            dodges: HashMap::new(),
            commands: Vec::new(),
            outbox: Vec::new(),
            paused: false,
            speed: 1.0,
            placing: None,
            inspect: None,
            aiming: false,
            warping: None,
            casting: false,
            attack_armed: false,
            box_mode: false,
            tab: BuildTab::Buildings,
            tab_yard: None,
            tab_before: None,
            sell_armed: None,
            research_open: false,
            accumulator: 0.0,
            alert_at: None,
            alert_until: 0.0,
            toast: String::new(),
            low_toast: -99.0,
            toast_until: 0.0,
            now: 0.0,
            ended: None,
            watching: false,
        }
    }

    pub fn toast(&mut self, text: impl Into<String>, seconds: f64) {
        self.toast = text.into();
        self.toast_until = self.now + seconds;
    }

    /// hand out an order from the local player
    pub fn issue(&mut self, action: Action) {
        let cmd = Command { p: self.me, action };
        if self.online {
            self.outbox.push(cmd);
        } else {
            self.commands.push(cmd);
        }
    }

    /// react to what just happened in the simulation
    pub fn notice(&mut self, names: &dyn Fn(usize) -> String) {
        let me = self.me;
        let mut toasts: Vec<(String, f64)> = Vec::new();
        for e in &self.sim.events {
            match e {
                Event::Alert { p, x, z } if *p == me => {
                    self.alert_at = Some((*x, *z));
                    self.alert_until = self.sim.time + 5.0;
                }
                Event::Research { p, key, level } if *p == me => {
                    if let Some(t) = self.sim.data.upgrades.get(key).and_then(|u| u.get(level - 1)) {
                        toasts.push((format!("Research complete: {}", t.name), 4.0));
                    }
                }
                Event::StrikeWarn { x, z, p } if self.sim.players[*p].side != self.sim.players[me].side => {
                    toasts.push(("Enemy Orbital Lance incoming!".into(), 3.0));
                    self.alert_at = Some((*x, *z));
                }
                Event::Reserve { p, ty } if *p == me => {
                    let name = self.sim.base[*ty].unit.name.clone();
                    toasts.push((format!("{name} ready: press 0 to drop it in"), 4.0));
                }
                Event::WarpWarn { x, z, p, .. } if self.sim.players[*p].side != self.sim.players[me].side => {
                    toasts.push(("Enemy ship dropping out of light speed!".into(), 3.0));
                    self.alert_at = Some((*x, *z));
                }
                Event::Eliminated { p } => toasts.push((format!("{} has been eliminated", names(*p)), 4.0)),
                Event::CaptureSite { p, .. } if *p == me => toasts.push(("Objective captured".into(), 3.0)),
                Event::Dodge { ship } => {
                    self.dodges.insert(*ship, self.now);
                }
                _ => {}
            }
        }
        for (text, seconds) in toasts {
            self.toast(text, seconds);
        }
    }

    /// Some(won) the first time the match is decided for the local player
    pub fn check_end(&mut self) -> Option<bool> {
        let lost = self.sim.war && !self.sim.players[self.me].alive;
        if self.ended.is_none() && (self.sim.winner != -1 || lost) {
            let won = self.sim.winner == self.sim.players[self.me].side;
            self.ended = Some(won);
            self.research_open = false;
            self.placing = None;
            self.aiming = false;
            self.casting = false;
            self.warping = None;
            return Some(won);
        }
        None
    }

    // ------------------------------------------------------------ selection
    fn mine(&self, i: usize) -> bool {
        self.sim.ships[i].p == self.me
    }
    pub fn hostile(&self, i: usize) -> bool {
        self.sim.ships[i].side != self.sim.players[self.me].side
    }
    pub fn ship_at(&self, view: &View, seen: &[Seen], touch: bool, sx: f64, sy: f64, filter: impl Fn(usize) -> bool) -> Option<usize> {
        let mut best = None;
        let mut best_d = f64::INFINITY;
        for i in 0..self.sim.ships.len().min(seen.len()) {
            let at = seen[i];
            if at.px == HIDDEN || !filter(i) {
                continue;
            }
            let Some(p) = view.project(at.x, at.y, at.z) else { continue };
            let r = f64::max(if touch { 24.0 } else { 13.0 }, self.sim.ships[i].def.u.radius * p.scale * 1.1);
            let d = (p.x - sx).hypot(p.y - sy) / r;
            if d < 1.0 && d < best_d {
                best_d = d;
                best = Some(i);
            }
        }
        best
    }
    /// select ships; fighters are commanded as squadrons
    pub fn select(&mut self, ids: &[u32], add: bool) {
        self.inspect = None;
        if !add {
            self.selected.clear();
        }
        for id in ids {
            if let Some(&i) = self.sim.index.get(id) {
                if let Some(squad) = self.sim.squads.get(&self.sim.ships[i].squad) {
                    self.selected.extend(squad.members.iter().copied());
                }
            }
        }
    }
    pub fn select_army(&mut self) {
        let ids: Vec<u32> = (0..self.sim.ships.len()).filter(|&i| self.mine(i) && !self.sim.ships[i].def.structure).map(|i| self.sim.ships[i].id).collect();
        self.select(&ids, false);
    }
    pub fn select_same_type(&mut self, seen: &[Seen], i: usize) {
        let ty = self.sim.ships[i].ty;
        let ids: Vec<u32> = (0..self.sim.ships.len().min(seen.len())).filter(|&o| self.mine(o) && self.sim.ships[o].ty == ty && seen[o].px != HIDDEN).map(|o| self.sim.ships[o].id).collect();
        self.select(&ids, false);
    }
    pub fn select_box(&mut self, view: &View, a: (f64, f64), b: (f64, f64), add: bool) {
        let (x0, x1, y0, y1) = (a.0.min(b.0), a.0.max(b.0), a.1.min(b.1), a.1.max(b.1));
        let boxed: Vec<usize> = (0..self.sim.ships.len())
            .filter(|&i| {
                let s = &self.sim.ships[i];
                self.mine(i) && view.project(s.x, s.y, s.z).is_some_and(|p| p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)
            })
            .collect();
        // ships take priority over buildings in a drag box
        let mobile: Vec<usize> = boxed.iter().copied().filter(|&i| !self.sim.ships[i].def.structure).collect();
        let ids: Vec<u32> = if mobile.is_empty() { &boxed } else { &mobile }.iter().map(|&i| self.sim.ships[i].id).collect();
        self.select(&ids, add);
    }

    /// the first selected ship of ours that passes a test
    pub fn selected_own(&self, test: impl Fn(&crate::sim::Ship) -> bool) -> Option<usize> {
        self.selected.iter().filter_map(|&id| self.sim.get(id)).filter(|&i| self.mine(i) && test(&self.sim.ships[i])).min()
    }
    pub fn selected_yard(&self) -> Option<usize> {
        self.selected_own(|s| s.queue.is_some())
    }
    /// a finished building of ours that is selected and is not a yard: its upgrades are shown
    pub fn selected_upgradable(&self) -> Option<usize> {
        self.selected_own(|s| s.def.structure && s.progress >= 1.0 && s.queue.is_none())
    }
    /// the kinds of thing selected (buildings first), for the upgrades view
    pub fn selected_types(&self) -> Vec<usize> {
        let mut types: Vec<usize> = Vec::new();
        let mut ids: Vec<u32> = self.selected.iter().copied().collect();
        ids.sort_unstable();
        for id in ids {
            if let Some(&i) = self.sim.index.get(&id) {
                let s = &self.sim.ships[i];
                if s.p == self.me && !types.contains(&s.ty) {
                    types.push(s.ty);
                }
            }
        }
        types.sort_by_key(|&t| !self.sim.base[t].structure);
        types
    }
    /// the selected buildings that could be sold, and what they return
    pub fn sell_list(&self) -> (Vec<u32>, usize, [f64; 3]) {
        let mut ids: Vec<u32> = self.selected.iter().copied().collect();
        ids.sort_unstable();
        let (n, back) = self.sim.sell_quote(&ids, self.me);
        ids.retain(|&id| self.sim.sell_quote(&[id], self.me).0 == 1);
        (ids, n, back)
    }
    pub fn sell_text(back: [f64; 3]) -> String {
        [(back[0], "Alloy"), (back[1], "Flux"), (back[2], "Data")].iter().filter(|p| p.0 > 0.0).map(|p| format!("{} {}", p.0, p.1)).collect::<Vec<_>>().join(" · ")
    }
    /// the first press asks, the second (within a few seconds) sells
    pub fn sell_selected(&mut self) {
        let (ids, n, back) = self.sell_list();
        if ids.is_empty() {
            self.toast("Select one of your buildings to sell it (the Command Nexus cannot be sold)", 2.5);
            return;
        }
        if self.sell_armed.as_ref().is_some_and(|(a, until)| *a == ids && self.now < *until) {
            self.issue(Action::Sell { ids });
            self.sell_armed = None;
            self.selected.clear();
        } else {
            self.sell_armed = Some((ids, self.now + 4.0));
            let s = if n > 1 { "s" } else { "" };
            self.toast(format!("Press again to sell {n} building{s} for {}", Self::sell_text(back)), 4.0);
        }
    }
    pub fn selected_site(&self) -> Option<usize> {
        self.selected_own(|s| s.def.structure && s.progress < 1.0)
    }

    // ------------------------------------------------------------ orders
    /// start repairs on everything selected that is hurt, or stop them if they are under way
    pub fn toggle_repair(&mut self) {
        if !self.sim.war || self.selected.is_empty() {
            return;
        }
        let mut ids: Vec<u32> = self.selected.iter().copied().collect();
        ids.sort_unstable();
        let (_, _, going) = self.sim.repair_quote(&ids, self.me);
        self.issue(Action::Repair { ids, on: going == 0 });
    }

    pub fn order(&mut self, kind: OrderKind, x: f64, z: f64, target: u32) {
        if self.selected.is_empty() {
            return;
        }
        let mut ids: Vec<u32> = self.selected.iter().copied().collect();
        ids.sort_unstable();
        let (rx, rz) = ((x * 10.0).round() / 10.0, (z * 10.0).round() / 10.0);
        self.issue(match kind {
            OrderKind::Move => Action::Move { ids, x: rx, z: rz },
            OrderKind::AttackMove => Action::AttackMove { ids, x: rx, z: rz },
            OrderKind::Attack => Action::Attack { ids, target },
            OrderKind::Idle => Action::Stop { ids },
        });
        if kind == OrderKind::Idle {
            return;
        }
        let at = self.sim.get(target).map_or((x, z), |i| (self.sim.ships[i].x, self.sim.ships[i].z));
        self.markers.push(Markers { x: at.0, z: at.1, target, age: 0.0, color: if kind == OrderKind::Move { [0.3, 1.0, 0.55] } else { [1.0, 0.45, 0.25] } });
    }
    pub fn order_at(&mut self, view: &View, seen: &[Seen], touch: bool, sx: f64, sy: f64, attack_move: bool) {
        if let Some(enemy) = self.ship_at(view, seen, touch, sx, sy, |i| self.hostile(i)) {
            let s = &self.sim.ships[enemy];
            let (x, z, id) = (s.x, s.z, s.id);
            return self.order(OrderKind::Attack, x, z, id);
        }
        let Some((x, z)) = view.ground_at(sx, sy) else { return };
        // with only buildings selected, this sets the rally point
        let only_buildings = self.selected.iter().all(|&id| self.sim.get(id).is_some_and(|i| self.sim.ships[i].def.structure));
        if only_buildings {
            if !self.selected.is_empty() {
                let ids = self.selected.iter().copied().collect();
                self.issue(Action::Rally { ids, x, z });
                self.toast("Rally point set", 1.5);
            }
        } else {
            self.order(if attack_move { OrderKind::AttackMove } else { OrderKind::Move }, x, z, 0);
        }
    }

    pub fn start_placing(&mut self, ty: usize) {
        if !self.sim.war {
            return;
        }
        self.placing = if self.placing == Some(ty) { None } else { Some(ty) };
        self.attack_armed = false;
        self.aiming = false;
        self.casting = false;
        self.warping = None;
        self.research_open = false;
    }
    /// a click while something is waiting for a target; true if it was used
    pub fn click_target(&mut self, view: &View, sx: f64, sy: f64, keep: bool) -> bool {
        if !self.targeting() {
            return false;
        }
        let Some((x, z)) = view.ground_at(sx, sy) else { return true };
        if self.warping.is_some() {
            self.warp_at(x, z, keep);
            return true;
        }
        if self.aiming {
            self.issue(Action::Strike { x, z });
            self.aiming = false;
        } else if self.casting {
            self.issue(Action::Ability { x, z });
            self.casting = false;
        } else if let Some(ty) = self.placing {
            let at = self.sim.placement(self.me, ty, x, z);
            if !at.ok {
                self.toast(at.reason, 2.0);
                return true;
            }
            let kind = self.sim.base[ty].id.clone();
            self.issue(Action::Build { kind, x, z });
            if !keep {
                self.placing = None;
            }
        }
        true
    }
    pub fn targeting(&self) -> bool {
        self.aiming || self.casting || self.placing.is_some() || self.warping.is_some()
    }
    pub fn start_warp(&mut self, ty: usize) {
        self.warping = if self.warping == Some(ty) { None } else { Some(ty) };
        self.placing = None;
        self.aiming = false;
        self.casting = false;
        self.attack_armed = false;
        self.research_open = false;
    }
    /// drop a waiting ship out of light speed at a point on the battlefield
    pub fn warp_at(&mut self, x: f64, z: f64, keep: bool) {
        let Some(ty) = self.warping else { return };
        let (x, z, ok) = self.sim.warp_spot(self.me, x, z);
        if !ok {
            self.toast("Too close to an enemy base", 2.0);
            return;
        }
        let waiting = self.sim.players[self.me].reserve.iter().filter(|r| r.0 == ty).count();
        let unit = self.sim.base[ty].id.clone();
        self.issue(Action::Warpin { unit, x, z });
        if !keep || waiting <= 1 {
            self.warping = None;
        }
    }
    pub fn cancel_targeting(&mut self) {
        self.placing = None;
        self.aiming = false;
        self.casting = false;
        self.warping = None;
    }
    /// Escape closes whatever is open; true if it did something
    pub fn close_panels(&mut self) -> bool {
        if self.placing.is_some() {
            self.placing = None;
        } else if self.aiming {
            self.aiming = false;
        } else if self.casting {
            self.casting = false;
        } else if self.warping.is_some() {
            self.warping = None;
        } else if self.research_open {
            self.research_open = false;
        } else {
            return false;
        }
        true
    }
    pub fn toggle_cast(&mut self) {
        self.casting = !self.casting;
        self.placing = None;
        self.aiming = false;
        self.warping = None;
        self.research_open = false;
    }
    pub fn toggle_aim(&mut self) {
        self.aiming = !self.aiming;
        self.placing = None;
        self.casting = false;
        self.warping = None;
    }
    pub fn centre_on_selection(&self, cam: &mut Camera) {
        let list: Vec<usize> = self.selected.iter().filter_map(|&id| self.sim.get(id)).collect();
        if list.is_empty() {
            return;
        }
        cam.x = list.iter().map(|&i| self.sim.ships[i].x).sum::<f64>() / list.len() as f64;
        cam.z = list.iter().map(|&i| self.sim.ships[i].z).sum::<f64>() / list.len() as f64;
    }

    /// every ship you could build, from any yard
    pub fn all_units(&self) -> Vec<usize> {
        let pl = &self.sim.players[self.me];
        let custom = self.sim.setup.custom.ships.iter().filter(|(_, u)| u.faction == pl.faction).filter_map(|(id, _)| self.sim.type_id(id));
        pl.roster.iter().copied().chain(custom).collect()
    }
    /// the finished yard that would get to this unit soonest
    pub fn yard_for(&mut self, ty: usize) -> Option<usize> {
        let built_at = self.sim.base[ty].unit.built_at.clone();
        let yards: Vec<usize> = (0..self.sim.ships.len()).filter(|&i| {
            let s = &self.sim.ships[i];
            s.alive && s.p == self.me && s.progress >= 1.0 && self.sim.base[s.ty].id == built_at
        }).collect();
        let queued = |m: &Match, i: usize| m.sim.ships[i].queue.as_ref().map_or(0, |q| q.len());
        let mut open = Vec::new();
        for &i in &yards {
            if self.sim.offer(i, ty).locked.is_empty() && queued(self, i) < 6 {
                open.push(i);
            }
        }
        let from = if open.is_empty() { yards } else { open };
        from.into_iter().min_by_key(|&i| queued(self, i))
    }

    /// every ship type this yard could ever build: faction units first, then your own designs
    pub fn yard_units(&self, yard: usize) -> Vec<usize> {
        let pl = &self.sim.players[self.me];
        let kind = &self.sim.base[self.sim.ships[yard].ty].id;
        let custom = self.sim.setup.custom.ships.iter().filter(|(_, u)| u.faction == pl.faction).filter_map(|(id, _)| self.sim.type_id(id));
        pl.roster.iter().copied().chain(custom).filter(|&ty| self.sim.base[ty].unit.built_at == *kind).collect()
    }

    /// place the camera behind the player's own base, looking towards the middle
    pub fn aim_camera(&self, cam: &mut Camera) {
        let at = self.sim.setup.map.starts[self.me];
        cam.yaw = self.sim.facing(self.me);
        cam.x = at.x * if self.sim.war { 0.9 } else { 0.75 };
        cam.z = at.z * if self.sim.war { 0.9 } else { 0.75 };
        let dist = if self.sim.war { 210.0 } else { 260.0 };
        cam.dist = dist;
        cam.want_dist = dist;
        cam.pitch = 0.92;
        cam.shift = 0.0;
    }
}
