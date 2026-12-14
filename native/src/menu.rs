//! Menus: main, match setup, settings, pause and the end of a match (port of menu.js).
use crate::data::{Data, Map};
use crate::scene::PLAYER_COLORS;
use crate::sim::{Custom, Mode, PlayerSetup, Setup};
use crate::store::Store;
use egui::{Align2, Color32, RichText};
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use std::rc::Rc;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Screen {
    None,
    Main,
    Skirmish,
    Fleet,
    Settings,
    Pause,
    Conquest,
    Online,
    Editors,
    Weapons,
    Ships,
    Maps,
    Galaxy,
}

/// things only the program as a whole can do, asked for by a screen
pub enum AppAction {
    Start { setup: Box<Setup>, after: Screen },
    StartOnline { setup: Box<Setup>, me: usize },
    Restart,
    Leave,
    Resume,
    SetQuality(usize),
    /// make the build menu smaller or larger
    MenuSize(i32),
    Exit,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Slot {
    /// "closed", "ai", "human", "net" or "open"
    pub control: String,
    pub level: String,
    pub faction: String,
    pub sub: String,
    pub team: i32,
    pub color: usize,
    pub name: String,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Draft {
    pub map: String,
    pub cap: u32,
    pub slots: Vec<Slot>,
}

pub const CAPS: [(u32, &str); 4] = [(100, "100 (standard)"), (200, "200"), (300, "300"), (500, "500 (maximum)")];

pub fn all_maps(data: &Data, store: &Store) -> IndexMap<String, Map> {
    let mut maps = data.maps.clone();
    maps.extend(store.get::<IndexMap<String, Map>>("maps").unwrap_or_default());
    maps
}

pub fn default_slots(data: &Data, map: &Map, old: &[Slot]) -> Vec<Slot> {
    let factions: Vec<&String> = data.factions.keys().collect();
    (0..map.starts.len())
        .map(|i| {
            old.get(i).cloned().filter(|s| data.factions.contains_key(&s.faction)).unwrap_or_else(|| Slot {
                control: if i == 0 { "human" } else { "ai" }.into(),
                level: "normal".into(),
                faction: factions[i % 3].clone(),
                sub: String::new(),
                team: i as i32,
                color: i,
                name: String::new(),
            })
        })
        .collect()
}

pub fn draft(data: &Data, store: &Store, key: &str) -> Draft {
    let saved: Draft = store.get(&format!("setup-{key}")).unwrap_or_default();
    let maps = all_maps(data, store);
    let map = if maps.contains_key(&saved.map) { saved.map.clone() } else { "duel".into() };
    let slots = default_slots(data, &maps[&map], &saved.slots);
    Draft { map, cap: if saved.cap > 0 { saved.cap } else { 100 }, slots }
}

fn seed() -> f64 {
    (std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(1) % 1_000_000_000) as f64
}

/// turn a form into what the simulation needs
pub fn make_setup(data: &Data, store: &Store, d: &Draft, mode: Mode) -> Setup {
    let maps = all_maps(data, store);
    let map = maps.get(&d.map).unwrap_or(&maps[0]).clone();
    let custom: Custom = crate::editors::clean_custom(data, &store.get("custom").unwrap_or_default());
    let players = (0..map.starts.len())
        .map(|i| {
            let s = &d.slots[i];
            let closed = s.control == "closed" || s.control == "open";
            let name = if !s.name.is_empty() {
                s.name.clone()
            } else if s.control == "human" {
                "You".into()
            } else if s.control == "ai" {
                format!("AI {}", PLAYER_COLORS[s.color.min(7)].name)
            } else {
                format!("Player {}", i + 1)
            };
            PlayerSetup { faction: s.faction.clone(), sub: data.sub_key(&s.faction, &s.sub), team: s.team, color: s.color, level: s.level.clone(), control: if closed { "closed".into() } else { s.control.clone() }, name }
        })
        .collect();
    Setup { mode, map, seed: Some(seed()), cap: d.cap as f64, fleet_size: d.cap as f64, custom, balance: crate::store::balance(), players, tutorial: false }
}

pub fn solo_side(setup: &Setup) -> bool {
    let mut teams: Vec<i32> = setup.players.iter().filter(|p| p.control != "closed").map(|p| p.team).collect();
    teams.sort_unstable();
    teams.dedup();
    teams.len() < 2
}

pub fn color32(css: [u8; 3]) -> Color32 {
    Color32::from_rgb(css[0], css[1], css[2])
}

/// a centred panel holding one screen
pub fn panel(ctx: &egui::Context, id: &str, width: f32, add: impl FnOnce(&mut egui::Ui)) {
    let area = ctx.content_rect();
    egui::Window::new(id)
        .id(egui::Id::new(("screen", id)))
        .title_bar(false)
        .resizable(false)
        .collapsible(false)
        .default_height(area.height() - 32.0)
        .anchor(Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let width = width.min(area.width() - 48.0);
            ui.set_min_width(width);
            ui.set_max_width(width);
            egui::ScrollArea::vertical().max_height(area.height() - 48.0).show(ui, |ui| {
                ui.set_min_width(width - 16.0);
                add(ui);
            });
        });
}

pub fn title(ui: &mut egui::Ui, text: &str) {
    ui.vertical_centered(|ui| ui.label(RichText::new(text.to_uppercase()).size(24.0).color(Color32::from_rgb(216, 232, 255))));
    ui.add_space(6.0);
}

pub fn wide_button(ui: &mut egui::Ui, text: &str) -> bool {
    ui.add_sized([260.0, 32.0], egui::Button::new(RichText::new(text).size(15.0))).clicked()
}

pub struct Menu {
    pub data: Rc<Data>,
    pub store: Store,
    pub drafts: [Option<Draft>; 2],
    pub warning: String,
}

impl Menu {
    pub fn main(&mut self, ctx: &egui::Context, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        let done: bool = self.store.get_or("tutorial-done", false);
        panel(ctx, "main", 340.0, |ui| {
            ui.vertical_centered(|ui| {
                ui.label(RichText::new("STARFALL REACH").size(34.0).color(Color32::from_rgb(220, 236, 255)));
                ui.label("Command a fleet, build a base and hold the objectives your faction needs.");
                ui.add_space(10.0);
                if wide_button(ui, if done { "Tutorial" } else { "Tutorial (start here)" }) {
                    actions.push(AppAction::Start { setup: Box::new(crate::tutorial::setup(&self.data)), after: Screen::Main });
                }
                for (text, to) in [("Skirmish", Screen::Skirmish), ("Fleet battle", Screen::Fleet), ("Online multiplayer", Screen::Online), ("Galaxy conquest", Screen::Conquest), ("Editors", Screen::Editors), ("Settings", Screen::Settings)] {
                    if wide_button(ui, text) {
                        *screen = to;
                        self.warning.clear();
                    }
                }
                if wide_button(ui, "Exit") {
                    actions.push(AppAction::Exit);
                }
                ui.add_space(6.0);
                ui.label(RichText::new("Works offline. Only online multiplayer uses a connection.").weak());
            });
        });
    }

    /// the table of player places; returns true if something changed
    pub fn slot_table(&self, ui: &mut egui::Ui, d: &mut Draft, online: bool) -> bool {
        let data = self.data.clone();
        let mut changed = false;
        let teams = d.slots.len();
        egui::Grid::new("slots").num_columns(5).spacing([10.0, 5.0]).show(ui, |ui| {
            for (i, s) in d.slots.iter_mut().enumerate() {
                let color = &PLAYER_COLORS[s.color.min(7)];
                ui.colored_label(color32(color.css), color.name);
                if s.control == "human" || s.control == "net" {
                    let name = if !s.name.is_empty() { s.name.clone() } else if i == 0 { "You".into() } else { "Player".into() };
                    ui.strong(name);
                } else {
                    let mut value = if s.control == "ai" { format!("ai-{}", s.level) } else { s.control.clone() };
                    let mut choices = vec![("ai-easy", "AI Easy"), ("ai-normal", "AI Normal"), ("ai-hard", "AI Hard"), ("closed", "Closed")];
                    if online {
                        choices.insert(0, ("open", "Open for a player"));
                    }
                    let shown = choices.iter().find(|c| c.0 == value).map_or("", |c| c.1);
                    egui::ComboBox::from_id_salt(("control", i)).selected_text(shown).show_ui(ui, |ui| {
                        for (v, label) in &choices {
                            if ui.selectable_value(&mut value, v.to_string(), *label).changed() {
                                changed = true;
                                match value.strip_prefix("ai-") {
                                    Some(level) => {
                                        s.control = "ai".into();
                                        s.level = level.into();
                                    }
                                    None => s.control = value.clone(),
                                }
                            }
                        }
                    });
                }
                egui::ComboBox::from_id_salt(("faction", i)).selected_text(data.factions[&s.faction].name.clone()).show_ui(ui, |ui| {
                    for (id, f) in &data.factions {
                        changed |= ui.selectable_value(&mut s.faction, id.clone(), &f.name).changed();
                    }
                });
                let sub = data.sub_key(&s.faction, &s.sub);
                egui::ComboBox::from_id_salt(("sub", i)).selected_text(data.factions[&s.faction].subs[&sub].name.clone()).show_ui(ui, |ui| {
                    for (id, x) in &data.factions[&s.faction].subs {
                        if ui.selectable_label(sub == *id, &x.name).on_hover_text(format!("{}\n{}: {}", x.passive, x.ability.name, x.ability.text)).clicked() {
                            s.sub = id.clone();
                            changed = true;
                        }
                    }
                });
                egui::ComboBox::from_id_salt(("team", i)).selected_text(format!("Team {}", s.team + 1)).width(70.0).show_ui(ui, |ui| {
                    for t in 0..teams as i32 {
                        changed |= ui.selectable_value(&mut s.team, t, format!("Team {}", t + 1)).changed();
                    }
                });
                ui.end_row();
            }
        });
        changed
    }

    pub fn map_and_cap(&self, ui: &mut egui::Ui, d: &mut Draft, maps: &IndexMap<String, Map>) -> Option<String> {
        let mut new_map = None;
        ui.horizontal(|ui| {
            ui.label("Map");
            egui::ComboBox::from_id_salt("map").selected_text(maps.get(&d.map).map_or("", |m| &m.name)).show_ui(ui, |ui| {
                for (id, m) in maps {
                    if ui.selectable_label(d.map == *id, &m.name).clicked() {
                        new_map = Some(id.clone());
                    }
                }
            });
            ui.add_space(16.0);
            ui.label("Unit cap per player");
            egui::ComboBox::from_id_salt("cap").selected_text(CAPS.iter().find(|c| c.0 == d.cap).map_or("100", |c| c.1)).show_ui(ui, |ui| {
                for (v, label) in CAPS {
                    ui.selectable_value(&mut d.cap, v, label);
                }
            });
        });
        new_map
    }

    pub fn setup(&mut self, ctx: &egui::Context, fleet: bool, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        let key = if fleet { "fleet" } else { "skirmish" };
        let data = self.data.clone();
        let mut d = self.drafts[fleet as usize].take().unwrap_or_else(|| draft(&data, &self.store, key));
        let maps = all_maps(&data, &self.store);
        let mut start = false;
        panel(ctx, key, 820.0, |ui| {
            title(ui, if fleet { "Fleet battle" } else { "Skirmish" });
            ui.label(if fleet { "No building: each side starts with a full fleet of the chosen size." } else { "Build a base, take objectives and destroy every enemy Command Nexus." });
            ui.add_space(4.0);
            if let Some(map) = self.map_and_cap(ui, &mut d, &maps) {
                d.slots = default_slots(&data, &maps[&map], &d.slots);
                d.map = map;
            }
            ui.add_space(4.0);
            self.slot_table(ui, &mut d, false);
            ui.add_space(8.0);
            ui.columns(3, |columns| {
                for (column, (_, f)) in columns.iter_mut().zip(&data.factions) {
                    column.with_layout(egui::Layout::top_down(egui::Align::LEFT), |column| {
                    column.colored_label(color32(PLAYER_COLORS[f.color].css), RichText::new(&f.name).strong());
                    column.label(RichText::new(&f.blurb).weak());
                    column.collapsing("Sub-factions", |ui| {
                        for x in f.subs.values() {
                            ui.strong(&x.name);
                            ui.label(RichText::new(format!("{} {}: {} Ship: {}.", x.passive, x.ability.name, x.ability.text, data.ships[&x.unit].name)).small());
                        }
                    });
                    });
                }
            });
            ui.add_space(8.0);
            if !self.warning.is_empty() {
                ui.colored_label(Color32::from_rgb(255, 154, 154), &self.warning);
            }
            ui.horizontal(|ui| {
                start = ui.button("Start").clicked();
                if ui.button("Back").clicked() {
                    *screen = Screen::Main;
                }
            });
        });
        if start {
            let setup = make_setup(&data, &self.store, &d, if fleet { Mode::Fleet } else { Mode::War });
            if solo_side(&setup) {
                self.warning = "At least two different teams need to take part.".into();
            } else {
                self.store.set(&format!("setup-{key}"), &d);
                actions.push(AppAction::Start { setup: Box::new(setup), after: Screen::Main });
            }
        }
        self.drafts[fleet as usize] = Some(d);
    }

    pub fn settings(&mut self, ctx: &egui::Context, quality: usize, volumes: &mut crate::sound::Volumes, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        let mut show_fps: bool = self.store.get_or("fps", true);
        panel(ctx, "settings", 360.0, |ui| {
            title(ui, "Settings");
            let names = ["Low: tablets and older machines", "Medium", "High"];
            ui.horizontal(|ui| {
                ui.label("Graphics");
                egui::ComboBox::from_id_salt("quality").selected_text(names[quality]).show_ui(ui, |ui| {
                    for (i, name) in names.iter().enumerate() {
                        if ui.selectable_label(i == quality, *name).clicked() {
                            actions.push(AppAction::SetQuality(i));
                        }
                    }
                });
            });
            ui.add_space(6.0);
            crate::sound::sliders(ui, volumes, &self.store);
            ui.add_space(6.0);
            if ui.checkbox(&mut show_fps, "Show frame rate and unit count").changed() {
                self.store.set("fps", &show_fps);
            }
            let active = !crate::store::balance().is_empty();
            let note = if active { "balance.json beside the program is active in new matches. Online, the host's file is used." } else { "No balance.json beside the program: standard values." };
            ui.label(RichText::new(note).weak());
            ui.add_space(8.0);
            if ui.button("Back").clicked() {
                *screen = Screen::Main;
            }
        });
    }

    pub fn pause(&mut self, ctx: &egui::Context, online: bool, volumes: &mut crate::sound::Volumes, actions: &mut Vec<AppAction>) {
        panel(ctx, "pause", 320.0, |ui| {
            title(ui, if online { "Menu" } else { "Paused" });
            ui.vertical_centered(|ui| {
                if wide_button(ui, "Resume") {
                    actions.push(AppAction::Resume);
                }
                if !online && wide_button(ui, "Restart") {
                    actions.push(AppAction::Restart);
                }
                if wide_button(ui, if online { "Leave the match" } else { "Quit to main menu" }) {
                    actions.push(AppAction::Leave);
                }
            });
            ui.add_space(8.0);
            crate::sound::sliders(ui, volumes, &self.store);
        });
    }
}
