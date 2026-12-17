//! Tutorial: a real match against an opponent that never acts, walked through one step at a
//! time. Each step ends when the player has actually done it (port of tutorial.js).
use crate::data::Data;
use crate::game::Match;
use crate::scene::Camera;
use crate::sim::{Mode, OrderKind, PlayerSetup, Setup};
use egui::{Align2, Color32, RichText};

pub const STEPS: usize = 12;

pub fn setup(data: &Data) -> Setup {
    let player = |faction: &str, sub: &str, team: i32, control: &str, name: &str| PlayerSetup {
        faction: faction.into(),
        sub: sub.into(),
        team,
        color: team as usize,
        level: "normal".into(),
        control: control.into(),
        name: name.into(),
        fleet: Default::default(),
    };
    Setup {
        mode: Mode::War,
        map: data.maps["duel"].clone(),
        seed: Some(41.0),
        cap: 100.0,
        fleet_size: 100.0,
        rules: Default::default(), balance: Default::default(), tier: 0.0, custom: Default::default(),
        players: vec![player("concord", "aegis", 0, "human", "You"), player("dominion", "blight", 1, "none", "Training target")],
        tutorial: true,
    }
}

#[derive(Default)]
pub struct Tutorial {
    pub index: usize,
    from: (f64, f64, f64),
    count: usize,
}

fn own(m: &Match, kind: &str) -> Vec<usize> {
    let Some(ty) = m.sim.type_id(kind) else { return Vec::new() };
    (0..m.sim.ships.len()).filter(|&i| m.sim.ships[i].p == m.me && m.sim.ships[i].ty == ty).collect()
}
fn built(m: &Match, kind: &str) -> bool {
    own(m, kind).iter().any(|&i| m.sim.ships[i].progress >= 1.0)
}
fn fighters(m: &Match) -> Vec<usize> {
    (0..m.sim.ships.len()).filter(|&i| m.sim.ships[i].p == m.me && m.sim.ships[i].def.u.role == "interceptor").collect()
}
fn home(m: &Match) -> (f64, f64) {
    let s = m.sim.setup.map.starts[m.me];
    (s.x, s.z)
}
fn enemy_nexus(m: &Match) -> Option<usize> {
    (0..m.sim.ships.len()).find(|&i| m.sim.ships[i].p != m.me && m.sim.ships[i].def.u.kind == "nexus")
}
fn nearest(points: impl Iterator<Item = (f64, f64)>, from: (f64, f64)) -> Option<(f64, f64)> {
    points.min_by(|a, b| (a.0 - from.0).hypot(a.1 - from.1).total_cmp(&(b.0 - from.0).hypot(b.1 - from.1)))
}
fn top_up(m: &mut Match, alloy: f64, flux: f64, data: f64) {
    let p = &mut m.sim.players[m.me];
    p.alloy = p.alloy.max(alloy);
    p.flux = p.flux.max(flux);
    p.data = p.data.max(data);
}

impl Tutorial {
    pub fn start(m: &mut Match, cam: &Camera) -> Tutorial {
        m.sim.players[m.me].alloy = 1000.0;
        // the training target's guard never opens fire
        for s in &mut m.sim.ships {
            if s.p != m.me && !s.def.structure {
                s.stun = 1e9;
            }
        }
        let mut t = Tutorial::default();
        t.enter(0, m, cam);
        t
    }

    fn enter(&mut self, i: usize, m: &mut Match, cam: &Camera) {
        self.index = i;
        match i {
            0 => self.from = (cam.x, cam.z, cam.want_dist),
            3 => top_up(m, 600.0, 0.0, 0.0),
            4 => top_up(m, 700.0, 0.0, 0.0),
            5 => {
                top_up(m, 500.0, 0.0, 0.0);
                self.count = fighters(m).len();
            }
            7 => top_up(m, 600.0, 0.0, 0.0),
            8 => top_up(m, 600.0, 0.0, 80.0),
            9 => top_up(m, 500.0, 0.0, 0.0),
            10 => {
                top_up(m, 0.0, 300.0, 0.0);
                m.sim.players[m.me].ability_ready = 0.0;
            }
            11 => {
                let (at, heading) = (home(m), m.sim.facing(m.me));
                let types: Vec<usize> = m.sim.data.factions["concord"].units.iter().filter_map(|u| m.sim.type_id(u)).collect();
                for k in 0..6 {
                    let ty = types[if k < 4 { 2 } else { 1 }];
                    m.sim.spawn(m.me, ty, at.0 + heading.cos() * 80.0, at.1 + (k as f64 - 2.5) * 16.0, heading);
                }
                if let Some(n) = enemy_nexus(m) {
                    let s = &mut m.sim.ships[n];
                    s.hull = s.def.u.hull * 0.3;
                    s.armor = s.def.u.armor * 0.2;
                    s.shield = 0.0;
                }
            }
            _ => {}
        }
    }

    fn done(&self, m: &Match, cam: &Camera) -> bool {
        match self.index {
            0 => (cam.x - self.from.0).hypot(cam.z - self.from.1) > 60.0 || (cam.want_dist - self.from.2).abs() > 40.0,
            1 => m.selected.iter().any(|&id| m.sim.get(id).is_some_and(|i| m.sim.ships[i].def.u.role == "interceptor")),
            2 => fighters(m).iter().any(|&i| matches!(m.sim.ships[i].order.kind, OrderKind::Move | OrderKind::AttackMove)),
            3 => !own(m, "extractor").is_empty(),
            4 => built(m, "shipyard"),
            5 => fighters(m).len() > self.count,
            6 => m.sim.objectives.iter().any(|o| o.relay && o.owner == m.me as i32),
            7 => built(m, "lab"),
            8 => !m.sim.players[m.me].projects.is_empty() || !m.sim.players[m.me].levels.is_empty(),
            9 => built(m, "pdturret"),
            10 => m.sim.players[m.me].ability_ready > m.sim.time,
            11 => enemy_nexus(m).is_none(),
            _ => false,
        }
    }

    /// the thing this step points at
    pub fn mark(&self, m: &Match) -> Option<(f64, f64)> {
        let at = |i: usize| (m.sim.ships[i].x, m.sim.ships[i].z);
        match self.index {
            1 => fighters(m).first().map(|&i| at(i)),
            3 => nearest(m.sim.nodes.iter().filter(|n| !n.gas).map(|n| (n.x, n.z)), home(m)),
            5 => own(m, "shipyard").first().map(|&i| at(i)),
            6 => nearest(m.sim.objectives.iter().filter(|o| o.relay).map(|o| (o.x, o.z)), home(m)),
            11 => enemy_nexus(m).map(at),
            _ => None,
        }
    }

    /// advance when the step is done; true if it just did
    pub fn update(&mut self, m: &mut Match, cam: &Camera) -> bool {
        if self.index < STEPS && self.done(m, cam) {
            self.enter(self.index + 1, m, cam);
            return true;
        }
        false
    }

    fn words(&self, m: &mut Match, touch: bool) -> (&'static str, String) {
        let press = if touch { "tap" } else { "click" };
        match self.index {
            0 => ("Look around", if touch { "Drag with one finger to move the view. Pinch with two to zoom.".into() } else { "Move the view with W A S D and zoom with the mouse wheel.".into() }),
            1 => ("Select your fighters", if touch { "Tap one of your fighters. The whole squadron is selected together.".into() } else { "Click a fighter, or drag a box around several. A squadron is selected together.".into() }),
            2 => ("Give an order", if touch { "With the fighters selected, tap empty space to send them there.".into() } else { "With the fighters selected, right click empty space to send them there.".into() }),
            3 => ("Mine Alloy", format!("Alloy pays for almost everything. {press} Alloy Extractor in the build panel, then {press} the ringed asteroid field.")),
            4 => ("Build a Shipyard", "The Shipyard builds your small ships. Choose it under Buildings and place it near your Command Nexus.".into()),
            5 => {
                let fighter = m.sim.type_id(&m.sim.data.factions["concord"].units[0]).map_or(String::new(), |t| m.sim.def(m.me, t).u.name.clone());
                ("Launch a squadron", format!("{press} your Shipyard, then {fighter} to build another fighter squadron."))
            }
            6 => ("Take an objective", "Relays earn Data and your faction currency. Send fighters to the ringed Relay and stay there until it takes your colour.".into()),
            7 => ("Build a Laboratory", "Laboratories make Data and research upgrades. Build one.".into()),
            8 => ("Research an upgrade", format!("Open Research & upgrades{} and start any upgrade you can afford. Every unit and building has three tiers.", if touch { "" } else { " (or press U)" })),
            9 => ("Defend the base", "Build a Point Defence turret, under Defenses. Towers fight on their own, and draw Power from your Nexus and Reactors.".into()),
            10 => ("Use your commander ability", format!("Your sub-faction gives you Bulwark, a dome that stops incoming fire, found under Powers. {press} it in the panel{}, then {press} near your base.", if touch { "" } else { " (or press R)" })),
            _ => ("Destroy the enemy Nexus", if touch { "Reinforcements have arrived. Press All ships, then Attack-move, then tap the enemy base.".into() } else { "Reinforcements have arrived. Press Z to select your fleet, F, then click the enemy base.".into() }),
        }
    }

    fn waiting(&self, m: &Match) -> Option<&'static str> {
        match self.index {
            4 if !own(m, "shipyard").is_empty() => Some("Under construction…"),
            5 if own(m, "shipyard").first().is_some_and(|&i| m.sim.ships[i].queue.as_ref().is_some_and(|q| !q.is_empty())) => Some("Building…"),
            7 if !own(m, "lab").is_empty() => Some("Under construction…"),
            9 if !own(m, "pdturret").is_empty() => Some("Under construction…"),
            _ => None,
        }
    }

    /// draw the card; false once the player closes it
    pub fn panel(&mut self, ctx: &egui::Context, m: &mut Match, cam: &mut Camera, touch: bool) -> bool {
        let mut keep = true;
        egui::Window::new("tutorial").title_bar(false).resizable(false).anchor(Align2::LEFT_TOP, [8.0, 74.0]).show(ctx, |ui| {
            ui.set_width(270.0);
            if self.index >= STEPS {
                ui.label(RichText::new("Training complete").color(Color32::from_rgb(255, 224, 122)).size(15.0));
                ui.label("Try a Skirmish next. Each faction and sub-faction plays differently.");
                keep = !ui.button("Close").clicked();
                return;
            }
            ui.label(RichText::new(format!("Step {} of {STEPS}", self.index + 1)).small().weak());
            let (title, text) = self.words(m, touch);
            ui.label(RichText::new(title).color(Color32::from_rgb(255, 224, 122)).size(15.0));
            ui.label(text);
            if let Some(note) = self.waiting(m) {
                ui.label(RichText::new(note).weak());
            }
            ui.horizontal(|ui| {
                if let Some((x, z)) = self.mark(m) {
                    if ui.button("Show me").clicked() {
                        cam.x = x;
                        cam.z = z;
                    }
                }
                if ui.button("Skip step").clicked() {
                    if self.index + 1 >= STEPS {
                        keep = false;
                    } else {
                        self.enter(self.index + 1, m, cam);
                    }
                }
                if ui.button("End tutorial").clicked() {
                    keep = false;
                }
            });
        });
        keep
    }
}
