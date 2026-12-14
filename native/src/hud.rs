//! In-game interface: resources, build and research panels, selection, minimap (port of hud.js).
use crate::data::Cost;
use crate::game::{BuildTab, Match};
use crate::menu::{color32, AppAction};
use crate::scene::{unseen, Camera, Seen, View, HIDDEN};
use crate::sim::{Action, OrderKind, STRIKE_FLUX};
use crate::tech::flag;
use egui::{pos2, vec2, Align2, Color32, FontId, Rect, RichText, Sense, Stroke};
use winit::keyboard::KeyCode;

pub const BUILD_MENU: [(&str, KeyCode, &str); 14] = [
    ("extractor", KeyCode::KeyX, "X"), ("siphon", KeyCode::KeyV, "V"), ("reactor", KeyCode::KeyK, "K"), ("salvage", KeyCode::KeyJ, "J"),
    ("shipyard", KeyCode::KeyG, "G"), ("drydock", KeyCode::KeyH, "H"), ("lab", KeyCode::KeyL, "L"), ("forge", KeyCode::KeyM, "M"), ("bay", KeyCode::KeyP, "P"),
    ("pdturret", KeyCode::KeyC, "C"), ("bastion", KeyCode::KeyB, "B"), ("battery", KeyCode::KeyN, "N"), ("pylon", KeyCode::Comma, ","), ("disruptor", KeyCode::Period, "."),
];
pub const UNIT_KEYS: [(KeyCode, &str); 6] = [(KeyCode::KeyI, "I"), (KeyCode::KeyO, "O"), (KeyCode::KeyP, "P"), (KeyCode::BracketLeft, "["), (KeyCode::BracketRight, "]"), (KeyCode::Semicolon, ";")];

const PANEL: Color32 = Color32::from_rgba_premultiplied(7, 12, 23, 225);

fn frame() -> egui::Frame {
    egui::Frame::new().fill(PANEL).stroke(Stroke::new(1.0, Color32::from_rgba_premultiplied(30, 50, 80, 90))).corner_radius(8).inner_margin(8)
}

pub fn cost_text(c: &Cost, favor: &str) -> String {
    let parts: Vec<String> = [(c.alloy, "Alloy"), (c.flux, "Flux"), (c.data, "Data"), (c.favor, favor)].iter().filter(|p| p.0 != 0.0).map(|p| format!("{} {}", p.0, p.1)).collect();
    if parts.is_empty() {
        "Free".into()
    } else {
        parts.join(" · ")
    }
}

fn chip(ui: &mut egui::Ui, label: &str, value: String, rate: Option<String>, color: Color32) {
    ui.spacing_mut().item_spacing.x = 4.0;
    if !label.is_empty() {
        ui.colored_label(color, label);
    }
    ui.label(RichText::new(value).strong().size(15.0).color(color));
    if let Some(rate) = rate {
        ui.label(RichText::new(rate).small().color(color.gamma_multiply(0.7)));
    }
    ui.add_space(10.0);
}

/// two-line button used by the build panel
fn card_button(ui: &mut egui::Ui, name: &str, key: &str, sub: &str, poor: bool, active: bool, width: f32) -> egui::Response {
    let head = if key.is_empty() { name.to_string() } else { format!("{name}  [{key}]") };
    let color = if poor { Color32::from_gray(130) } else { Color32::from_rgb(232, 246, 255) };
    let mut job = egui::text::LayoutJob::default();
    job.append(&head, 0.0, egui::TextFormat { font_id: FontId::proportional(12.5), color, ..Default::default() });
    job.append(&format!("\n{sub}"), 0.0, egui::TextFormat { font_id: FontId::proportional(10.5), color: color.gamma_multiply(0.75), ..Default::default() });
    job.wrap.max_width = width - 12.0;
    let fill = if active { Color32::from_rgb(23, 107, 82) } else { Color32::from_rgb(15, 62, 92) };
    ui.add_sized([width, 36.0], egui::Button::new(job).fill(fill.gamma_multiply(if poor { 0.55 } else { 1.0 })))
}

pub struct HudInput<'a> {
    pub view: &'a View,
    pub seen: &'a [Seen],
    pub touch: bool,
    /// the mouse drag rectangle in progress
    pub drag: Option<((f64, f64), (f64, f64))>,
    pub fps: f64,
    pub ping: Option<u32>,
    pub waiting: bool,
    pub show_help: bool,
    pub show_fps: bool,
    /// how large the build menu is drawn
    pub menu_size: f32,
}

pub const MENU_SIZES: [f32; 7] = [0.8, 0.9, 1.0, 1.15, 1.3, 1.45, 1.6];

pub fn draw(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput, actions: &mut Vec<AppAction>) {
    overlay(ctx, m, input);
    top_bar(ctx, m);
    status(ctx, m, input);
    side_panel(ctx, m, input.menu_size, actions);
    research(ctx, m);
    cards(ctx, m);
    minimap(ctx, m, cam, input);
    alert(ctx, m, cam, input);
    if input.touch {
        action_buttons(ctx, m, cam);
    }
    if input.show_help && !input.touch {
        help(ctx, m.sim.war);
    }
    end_panel(ctx, m, actions);
    if input.show_fps {
        let ping = input.ping.map_or(String::new(), |p| format!(" · {p} ms"));
        egui::Area::new(egui::Id::new("fps")).anchor(Align2::LEFT_BOTTOM, [200.0, -4.0]).interactable(false).show(ctx, |ui| {
            ui.add(egui::Label::new(RichText::new(format!("{:.0} fps · {} units{ping}", input.fps, m.sim.ships.len())).size(11.0).color(Color32::from_rgb(111, 131, 166))).extend());
        });
    }
}

/// health bars and the drag box, painted straight over the battle
fn overlay(ctx: &egui::Context, m: &Match, input: &HudInput) {
    let painter = ctx.layer_painter(egui::LayerId::background());
    let mut drawn = 0;
    for i in 0..m.sim.ships.len().min(input.seen.len()) {
        let at = input.seen[i];
        if at.px == HIDDEN {
            continue;
        }
        let s = &m.sim.ships[i];
        let def = &s.def;
        let selected = m.selected.contains(&s.id);
        let max = def.u.hull + def.u.armor;
        let hp = s.hull + s.armor;
        // bars for the selection, and for anything big or hurt enough to matter
        if !selected && s.progress >= 1.0 && !(hp < max * 0.98 && (def.cls >= 1 || at.px > 9.0)) {
            continue;
        }
        drawn += 1;
        if drawn > 220 {
            break;
        }
        let Some(p) = input.view.project(at.x, at.y, at.z) else { continue };
        let w = (def.u.radius * p.scale * 1.7).clamp(14.0, if def.u.fighter { 30.0 } else { 110.0 }) as f32;
        let x = p.x as f32 - w / 2.0;
        let y = (p.y - f64::max(9.0, def.u.radius * p.scale * 0.85) - 6.0) as f32;
        let bar = |x: f32, y: f32, w: f32, h: f32, color| painter.rect_filled(Rect::from_min_size(pos2(x, y), vec2(w, h)), 0.0, color);
        if s.progress < 1.0 {
            bar(x, y - 5.0, w * s.progress as f32, 3.0, Color32::from_rgb(125, 255, 176));
        }
        bar(x - 1.0, y - 1.0, w + 2.0, 6.0, Color32::from_black_alpha(140));
        bar(x, y, w * (hp / max).clamp(0.0, 1.0) as f32, 3.0, color32(m.looks[s.p].css));
        if def.u.shield != 0.0 {
            bar(x, y + 3.0, w * (s.shield / def.u.shield).clamp(0.0, 1.0) as f32, 1.0, Color32::from_rgb(207, 224, 255));
        }
    }
    if let Some((a, b)) = input.drag {
        let rect = Rect::from_two_pos(pos2(a.0 as f32, a.1 as f32), pos2(b.0 as f32, b.1 as f32));
        painter.rect_filled(rect, 0.0, Color32::from_rgba_unmultiplied(90, 255, 160, 20));
        painter.rect_stroke(rect, 0.0, Stroke::new(1.0, Color32::from_rgb(120, 255, 180)), egui::StrokeKind::Inside);
    }
}

fn top_bar(ctx: &egui::Context, m: &Match) {
    let sim = &m.sim;
    let me = &sim.players[m.me];
    egui::Area::new(egui::Id::new("top")).anchor(Align2::CENTER_TOP, [0.0, 6.0]).show(ctx, |ui| {
        frame().show(ui, |ui| {
            ui.horizontal(|ui| {
                let rate = |v: f64, d: usize| Some(format!("+{v:.d$}"));
                if sim.war {
                    let favor = &sim.data.factions[&me.faction].favor;
                    chip(ui, "Alloy", format!("{}", me.alloy.floor()), rate(me.alloy_rate, 0), Color32::from_rgb(255, 180, 87));
                    chip(ui, "Flux", format!("{}", me.flux.floor()), rate(me.flux_rate, 1), Color32::from_rgb(195, 150, 255));
                    chip(ui, "Data", format!("{}", me.data.floor()), rate(me.data_rate, 1), Color32::from_rgb(127, 216, 255));
                    chip(ui, favor, format!("{}", me.favor.floor()), rate(me.favor_rate, 1), Color32::from_rgb(255, 224, 122));
                    let low = me.draw > me.supply;
                    chip(ui, "Power", format!("{}/{}", me.draw.round(), me.supply.round()), None, if low { Color32::from_rgb(255, 106, 90) } else { Color32::from_rgb(141, 255, 184) });
                }
                let units = if sim.war { format!("{}/{}", me.units, sim.cap) } else { format!("{}", me.units) };
                chip(ui, "Units", units, None, Color32::from_rgb(215, 230, 255));
                chip(ui, "", format!("{}:{:02}", (sim.time / 60.0).floor(), (sim.time % 60.0).floor() as u32), None, Color32::from_rgb(215, 230, 255));
            });
        });
    });
}

fn status(ctx: &egui::Context, m: &Match, input: &HudInput) {
    let mut text = if input.waiting { "Waiting for players…".to_string() } else if m.paused { "PAUSED".into() } else if m.speed != 1.0 { format!("{}× speed", m.speed) } else { String::new() };
    let press = if input.touch { "tap" } else { "click" };
    let pl = &m.sim.players[m.me];
    if m.aiming {
        text = "Orbital Lance: choose a target".into();
    } else if m.casting {
        text = format!("{}: {press} where to use it", m.sim.data.sub(&pl.faction, &pl.sub).ability.name);
    } else if let Some(ty) = m.placing {
        let how = if input.touch { "tap a spot" } else { "click (Shift for more), right click to cancel" };
        text = format!("Place {}: {how}", m.sim.base[ty].unit.name);
    } else if let Some(ty) = m.warping {
        text = format!("Warp in {}: {press} where it should arrive (map or minimap)", m.sim.base[ty].unit.name);
    } else if m.attack_armed {
        text = "Attack-move: choose a destination".into();
    }
    if m.now < m.toast_until {
        text = m.toast.clone();
    }
    if text.is_empty() {
        return;
    }
    let painter = ctx.layer_painter(egui::LayerId::new(egui::Order::Foreground, egui::Id::new("status")));
    let at = pos2(ctx.content_rect().center().x, 58.0);
    painter.text(at + vec2(1.0, 1.0), Align2::CENTER_CENTER, &text, FontId::proportional(15.0), Color32::BLACK);
    painter.text(at, Align2::CENTER_CENTER, &text, FontId::proportional(15.0), Color32::from_rgb(255, 210, 122));
}

/// the build menu: ships, buildings, defenses and powers
fn side_panel(ctx: &egui::Context, m: &mut Match, size: f32, actions: &mut Vec<AppAction>) {
    if !m.sim.war || !m.sim.players[m.me].alive {
        return;
    }
    let me = m.me;
    let pl = &m.sim.players[me];
    let (alloy, flux, favor_now) = (pl.alloy, pl.flux, pl.favor);
    let favor = m.sim.data.factions[&pl.faction].favor.clone();
    let poor = |c: &Cost| alloy < c.alloy || flux < c.flux || favor_now < c.favor;
    let power = m.sim.data.sub(&pl.faction, &pl.sub).ability.clone();
    let rest = (pl.ability_ready - m.sim.time).ceil().max(0.0);
    let strike = pl.has.flags & flag::STRIKE != 0;
    let strike_wait = (pl.strike_ready - m.sim.time).ceil().max(0.0);
    let yard = m.selected_yard().filter(|&y| m.sim.ships[y].progress >= 1.0);
    let site = m.selected_site();
    // a newly selected yard shows its ships; letting go of it goes back to where you were
    let yard_id = yard.map(|y| m.sim.ships[y].id);
    if yard_id != m.tab_yard {
        if yard_id.is_some() && m.tab_yard.is_none() && m.tab != BuildTab::Ships {
            m.tab_before = Some(m.tab);
            m.tab = BuildTab::Ships;
        } else if yard_id.is_none() {
            if let Some(before) = m.tab_before.take() {
                m.tab = before;
            }
        }
        m.tab_yard = yard_id;
    }
    // the whole panel is scaled about the screen's bottom right corner
    let corner = ctx.content_rect().right_bottom() - vec2(8.0, 8.0);
    let layer = egui::LayerId::new(egui::Order::Middle, egui::Id::new("side"));
    ctx.set_transform_layer(layer, egui::emath::TSTransform::new(corner.to_vec2() * (1.0 - size), size));
    let max_height = (ctx.content_rect().height() - 90.0) / size;
    egui::Area::new(egui::Id::new("side")).anchor(Align2::RIGHT_BOTTOM, [-8.0, -8.0]).show(ctx, |ui| {
        frame().show(ui, |ui| {
            ui.set_width(296.0);
            ui.spacing_mut().item_spacing = vec2(4.0, 4.0);
            ui.horizontal(|ui| {
                ui.add_space(176.0);
                ui.label(RichText::new("Menu size").small().weak());
                if ui.small_button(" − ").clicked() {
                    actions.push(AppAction::MenuSize(-1));
                }
                if ui.small_button(" + ").clicked() {
                    actions.push(AppAction::MenuSize(1));
                }
            });
            egui::ScrollArea::vertical().max_height(max_height).show(ui, |ui| {
                if card_button(ui, "Research & upgrades", "U", "", false, m.research_open, 296.0).clicked() {
                    m.research_open = !m.research_open;
                    m.placing = None;
                    m.aiming = false;
                    m.casting = false;
                    m.warping = None;
                }
                let mut waiting: Vec<(usize, usize)> = Vec::new();
                for &(ty, _) in &m.sim.players[me].reserve {
                    match waiting.iter_mut().find(|w| w.0 == ty) {
                        Some(w) => w.1 += 1,
                        None => waiting.push((ty, 1)),
                    }
                }
                if m.warping.is_some_and(|ty| !waiting.iter().any(|w| w.0 == ty)) {
                    m.warping = None;
                }
                for (i, &(ty, count)) in waiting.iter().enumerate() {
                    let many = if count > 1 { format!(" ×{count}") } else { String::new() };
                    let title = format!("Warp in {}{many}", m.sim.base[ty].unit.name);
                    if card_button(ui, &title, if i == 0 { "0" } else { "" }, "Ready in hyperspace", false, m.warping == Some(ty), 296.0).clicked() {
                        m.start_warp(ty);
                    }
                }
                if let Some(site) = site {
                    let s = &m.sim.ships[site];
                    let id = s.id;
                    ui.strong(format!("{}: building", s.def.u.name));
                    if card_button(ui, "Cancel", "Del", "75% refund", false, false, 296.0).clicked() {
                        m.issue(Action::Cancel { id });
                    }
                }
                ui.horizontal(|ui| {
                    for (tab, label) in [(BuildTab::Ships, "Ships"), (BuildTab::Buildings, "Buildings"), (BuildTab::Defenses, "Defenses"), (BuildTab::Powers, "Powers")] {
                        let fill = if m.tab == tab { Color32::from_rgb(23, 107, 82) } else { Color32::from_rgb(15, 62, 92) };
                        if ui.add_sized([71.0, 24.0], egui::Button::new(RichText::new(label).size(12.0)).fill(fill)).clicked() {
                            m.tab = tab;
                            m.tab_before = None;
                        }
                    }
                });
                match m.tab {
                    BuildTab::Buildings | BuildTab::Defenses => {
                        let defence = m.tab == BuildTab::Defenses;
                        egui::Grid::new("build").num_columns(2).spacing([4.0, 4.0]).show(ui, |ui| {
                            let mut shown = 0;
                            for (name, _, key) in BUILD_MENU.iter() {
                                let ty = m.sim.type_of[*name];
                                let def = m.sim.def(me, ty);
                                if (def.u.kind == "defence") != defence {
                                    continue;
                                }
                                let cost = def.u.cost.unwrap_or_default();
                                if card_button(ui, &def.u.name, key, &cost_text(&cost, &favor), poor(&cost), m.placing == Some(ty), 146.0).on_hover_text(&def.u.info).clicked() {
                                    m.start_placing(ty);
                                }
                                shown += 1;
                                if shown % 2 == 0 {
                                    ui.end_row();
                                }
                            }
                        });
                    }
                    BuildTab::Powers => {
                        let sub = if rest > 0.0 { format!("Ready in {rest}s") } else { format!("{} Flux", power.flux) };
                        if card_button(ui, &power.name, "R", &sub, rest > 0.0 || flux < power.flux, m.casting, 296.0).on_hover_text(&power.text).clicked() {
                            m.toggle_cast();
                        }
                        if strike {
                            let sub = if strike_wait > 0.0 { format!("Ready in {strike_wait}s") } else { format!("{STRIKE_FLUX} Flux") };
                            if card_button(ui, "Orbital Lance", "Y", &sub, strike_wait > 0.0 || flux < STRIKE_FLUX, m.aiming, 296.0).clicked() {
                                m.toggle_aim();
                            }
                        } else {
                            ui.label(RichText::new("The Orbital Lance appears here once your Command Nexus has it (third upgrade).").small().weak());
                        }
                    }
                    BuildTab::Ships => match yard {
                        Some(yard) => yard_panel(ui, m, yard, &favor, &poor),
                        None => all_ships(ui, m, &favor, &poor),
                    },
                }
            });
        });
    });
}

/// every ship, built at whichever yard is free soonest
fn all_ships(ui: &mut egui::Ui, m: &mut Match, favor: &str, poor: &dyn Fn(&Cost) -> bool) {
    let me = m.me;
    let units = m.all_units();
    egui::Grid::new("all-ships").num_columns(2).spacing([4.0, 4.0]).show(ui, |ui| {
        for (i, &ty) in units.iter().enumerate() {
            let def = m.sim.def(me, ty);
            let at = m.yard_for(ty);
            let order = at.map(|y| m.sim.offer(y, ty));
            let (locked, n, cost) = match &order {
                Some(o) if o.locked.is_empty() => (String::new(), o.n, o.cost),
                Some(o) => (o.locked.clone(), o.n, def.u.cost.unwrap_or_default()),
                None => {
                    let yard = m.sim.data.structures.get(&def.u.built_at).map_or("yard", |s| s.name.as_str());
                    (format!("Needs a {yard}"), 0.0, def.u.cost.unwrap_or_default())
                }
            };
            let name = if n > 1.0 { format!("{} ×{n}", def.u.name) } else { def.u.name.clone() };
            let sub = if locked.is_empty() { cost_text(&cost, favor) } else { locked.clone() };
            if card_button(ui, &name, "", &sub, !locked.is_empty() || poor(&cost), false, 146.0).clicked() {
                if let Some(y) = at {
                    let (id, unit) = (m.sim.ships[y].id, m.sim.base[ty].id.clone());
                    m.issue(Action::Produce { id, unit });
                }
            }
            if i % 2 == 1 {
                ui.end_row();
            }
        }
    });
    let queues: Vec<(String, Vec<usize>)> = m.sim.ships.iter().filter(|s| s.alive && s.p == me).filter_map(|s| s.queue.as_ref().filter(|q| !q.is_empty()).map(|q| (s.def.u.name.clone(), q.iter().map(|q| q.ty).collect()))).collect();
    for (yard, queue) in queues {
        let names: Vec<String> = queue.into_iter().map(|ty| m.sim.base[ty].unit.name.clone()).collect();
        ui.label(RichText::new(format!("{yard}: {}", names.join(" → "))).small());
    }
}

fn yard_panel(ui: &mut egui::Ui, m: &mut Match, yard: usize, favor: &str, poor: &dyn Fn(&Cost) -> bool) {
    let me = m.me;
    let id = m.sim.ships[yard].id;
    ui.strong(m.sim.ships[yard].def.u.name.clone());
    let units = m.yard_units(yard);
    egui::Grid::new("yard").num_columns(2).spacing([4.0, 4.0]).show(ui, |ui| {
        for (i, ty) in units.into_iter().enumerate() {
            let def = m.sim.def(me, ty);
            let o = m.sim.offer(yard, ty);
            let cost = if o.locked.is_empty() { o.cost } else { def.u.cost.unwrap_or_default() };
            let name = if o.n > 1.0 { format!("{} ×{}", def.u.name, o.n) } else { def.u.name.clone() };
            let sub = if o.locked.is_empty() { cost_text(&cost, favor) } else { o.locked.clone() };
            let mut guns: Vec<&str> = def.guns.iter().map(|g| g.w.name.as_str()).collect();
            guns.dedup();
            let hover = format!("{} · {}", def.u.role, guns.join(", "));
            let key = UNIT_KEYS.get(i).map_or("", |k| k.1);
            if card_button(ui, &name, key, &sub, !o.locked.is_empty() || poor(&cost), false, 146.0).on_hover_text(hover).clicked() {
                let unit = m.sim.base[ty].id.clone();
                m.issue(Action::Produce { id, unit });
            }
            if i % 2 == 1 {
                ui.end_row();
            }
        }
    });
    let queue: Vec<(usize, f64)> = m.sim.ships[yard].queue.as_ref().map_or(Vec::new(), |q| q.iter().map(|q| (q.ty, q.n)).collect());
    if !queue.is_empty() {
        let names: Vec<String> = queue.iter().map(|q| m.sim.def(me, q.0).u.name.clone()).collect();
        ui.label(RichText::new(names.join(" → ")).small());
        let time = m.sim.def(me, queue[0].0).u.build_time;
        ui.add(egui::ProgressBar::new((m.sim.ships[yard].work / time) as f32).desired_width(290.0).desired_height(5.0));
        if card_button(ui, "Remove last", "Del", "", false, false, 296.0).clicked() {
            m.issue(Action::Unqueue { id });
        }
    }
    ui.label(RichText::new("Right click the ground to set the rally point.").small().weak());
    if card_button(ui, "Deselect yard", "Esc", "", false, false, 296.0).clicked() {
        m.selected.clear();
    }
}

fn research(ctx: &egui::Context, m: &mut Match) {
    if !m.research_open || !m.sim.war {
        return;
    }
    let me = m.me;
    let faction = m.sim.data.factions[&m.sim.players[me].faction].clone();
    let roster = m.sim.players[me].roster.clone();
    let mut rows: Vec<String> = vec![faction.doctrine.clone()];
    rows.extend(roster.iter().map(|&t| m.sim.base[t].id.clone()));
    rows.extend(m.sim.data.structures.keys().cloned());
    let slots = m.sim.slots(me);
    let screen = ctx.content_rect();
    let width = (screen.width() - 40.0).min(860.0);
    egui::Window::new("research").title_bar(false).resizable(false).default_height(screen.height() - 90.0).anchor(Align2::CENTER_TOP, [0.0, 48.0]).frame(frame()).show(ctx, |ui| {
        ui.set_width(width);
        ui.horizontal(|ui| {
            ui.heading("Research & upgrades");
            if ui.button("Close").clicked() {
                m.research_open = false;
            }
        });
        let note = if slots > 0 { format!("{} of {slots} laboratory slots in use. Choose a running project to cancel it.", m.sim.players[me].projects.len()) } else { format!("Build a Laboratory to research. Doctrines only need {}.", faction.favor) };
        ui.label(RichText::new(note).small().weak());
        let cell = (width - 150.0) / 3.0;
        egui::ScrollArea::vertical().max_height(screen.height() - 180.0).show(ui, |ui| {
            egui::Grid::new("tracks").num_columns(4).spacing([5.0, 4.0]).show(ui, |ui| {
                for key in rows {
                    let doctrine = key.starts_with("doctrine_");
                    let label = if doctrine { format!("{} doctrine", faction.favor) } else { m.sim.def(me, m.sim.type_of[&key]).u.name.clone() };
                    ui.add_sized([120.0, 20.0], egui::Label::new(RichText::new(label).strong().size(12.5)));
                    let (level, cost, time, reason) = m.sim.next_research(me, &key);
                    let tiers = m.sim.data.upgrades.get(&key).cloned().unwrap_or_default();
                    for (i, tier) in tiers.iter().enumerate() {
                        let running = m.sim.players[me].projects.iter().find(|q| q.key == key && q.level == i).map(|q| q.work / q.time);
                        let done = i < m.sim.players[me].levels.get(&key).copied().unwrap_or(0);
                        let text = format!("{}\n{}", tier.name, tier.text);
                        if done {
                            ui.add_sized([cell, 34.0], egui::Button::new(RichText::new(text).small().color(Color32::from_rgb(201, 255, 228))).fill(Color32::from_rgb(18, 64, 47)));
                        } else if let Some(progress) = running {
                            let b = egui::Button::new(RichText::new(format!("{text}  ({:.0}%)", progress * 100.0)).small()).fill(Color32::from_rgb(15, 69, 96));
                            if ui.add_sized([cell, 34.0], b).clicked() {
                                m.issue(Action::Unresearch { key: key.clone() });
                            }
                        } else if i == level {
                            let extra = if time > 0.0 { format!(" · {time}s") } else { String::new() };
                            let b = egui::Button::new(RichText::new(format!("{text}\n{}{extra}", cost_text(&cost, &faction.favor))).small()).fill(if reason.is_empty() { Color32::from_rgb(15, 69, 96) } else { Color32::from_rgb(22, 34, 52) });
                            let r = ui.add_sized([cell, 34.0], b);
                            let r = if reason.is_empty() { r } else { r.on_hover_text(&reason) };
                            if r.clicked() {
                                m.issue(Action::Research { key: key.clone() });
                            }
                        } else {
                            ui.add_sized([cell, 34.0], egui::Label::new(RichText::new(text).small().weak()));
                        }
                    }
                    ui.end_row();
                }
            });
        });
    });
}

fn cards(ctx: &egui::Context, m: &mut Match) {
    m.selected.retain(|id| m.sim.index.contains_key(id));
    if m.selected.is_empty() {
        return;
    }
    // type, count, health, most health
    let mut types: Vec<(usize, u32, f64, f64)> = Vec::new();
    let mut ids: Vec<u32> = m.selected.iter().copied().collect();
    ids.sort_unstable();
    for id in ids {
        let s = &m.sim.ships[m.sim.index[&id]];
        let hp = s.hull + s.armor + s.shield;
        let max = s.def.u.hull + s.def.u.armor + s.def.u.shield;
        match types.iter_mut().find(|t| t.0 == s.ty) {
            Some(t) => {
                t.1 += 1;
                t.2 += hp;
                t.3 += max;
            }
            None => types.push((s.ty, 1, hp, max)),
        }
    }
    let width = (ctx.content_rect().width() - 540.0).max(200.0);
    egui::Area::new(egui::Id::new("cards")).anchor(Align2::LEFT_BOTTOM, [198.0, -22.0]).show(ctx, |ui| {
        ui.set_max_width(width);
        ui.horizontal_wrapped(|ui| {
            for &(ty, n, hp, max) in types.iter().take(8) {
                let def = m.sim.def(m.me, ty);
                let mut guns: Vec<&str> = def.guns.iter().map(|g| g.w.name.as_str()).collect();
                guns.dedup();
                let weapons = if guns.is_empty() { def.u.info.clone() } else { guns.join(" · ") };
                let mark = if def.level > 0 { format!(" Mk {}", "I".repeat(def.level)) } else { String::new() };
                frame().show(ui, |ui| {
                    ui.vertical(|ui| {
                        ui.set_width(150.0);
                        let count = if def.structure { String::new() } else { format!("  ×{n}") };
                        ui.label(RichText::new(format!("{}{mark}{count}", def.u.name)).strong());
                        ui.add(egui::ProgressBar::new((hp / max) as f32).desired_width(150.0).desired_height(4.0).fill(Color32::from_rgb(109, 255, 171)));
                        ui.add(egui::Label::new(RichText::new(weapons).small().weak()).truncate());
                    });
                });
            }
        });
    });
}

fn minimap(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput) {
    let side = if ctx.content_rect().height() < 620.0 { 128.0 } else { 180.0 };
    egui::Area::new(egui::Id::new("mini")).anchor(Align2::LEFT_BOTTOM, [8.0, -8.0]).show(ctx, |ui| {
        let (response, painter) = ui.allocate_painter(vec2(side, side), Sense::click_and_drag());
        let rect = response.rect;
        painter.rect_filled(rect, 6.0, PANEL);
        let painter = painter.with_clip_rect(rect);
        let size = m.sim.size;
        let to = |x: f64, z: f64| pos2(rect.min.x + ((x + size) / (2.0 * size)) as f32 * side, rect.min.y + ((z + size) / (2.0 * size)) as f32 * side);
        let k = side / 200.0;
        for n in &m.sim.nodes {
            painter.circle_filled(to(n.x, n.z), 3.0 * k, if n.gas { Color32::from_rgba_unmultiplied(180, 110, 255, 166) } else { Color32::from_rgba_unmultiplied(255, 170, 70, 166) });
        }
        for o in &m.sim.objectives {
            let color = if o.owner >= 0 { color32(m.looks[o.owner as usize].css) } else { Color32::from_rgb(221, 230, 245) };
            painter.rect_stroke(Rect::from_center_size(to(o.x, o.z), vec2(7.0 * k, 7.0 * k)), 0.0, Stroke::new(1.5, color), egui::StrokeKind::Middle);
        }
        for i in 0..m.sim.ships.len() {
            if unseen(&m.sim, true, m.me, i) {
                continue;
            }
            let s = &m.sim.ships[i];
            let d = if s.def.structure { 4.0 } else if s.def.cls == 2 { 3.0 } else if s.def.cls == 1 { 1.8 } else { 1.3 } * k;
            let color = if m.selected.contains(&s.id) { Color32::WHITE } else { color32(m.looks[s.p].css) };
            painter.rect_filled(Rect::from_center_size(to(s.x, s.z), vec2(d, d)), 0.0, color);
        }
        // camera footprint
        let (w, h) = (input.view.w, input.view.h);
        let corners: Vec<egui::Pos2> = [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]
            .iter()
            .map(|&(x, y)| {
                let g = input.view.ground_at(x, y).unwrap_or((cam.x + input.view.f[0] * 900.0, cam.z + input.view.f[2] * 900.0));
                to(g.0, g.1)
            })
            .collect();
        painter.add(egui::Shape::closed_line(corners, Stroke::new(1.0, Color32::from_white_alpha(140))));
        if let Some(p) = response.interact_pointer_pos() {
            let x = ((p.x - rect.min.x) / side) as f64 * 2.0 * size - size;
            let z = ((p.y - rect.min.y) / side) as f64 * 2.0 * size - size;
            let order = response.clicked_by(egui::PointerButton::Secondary) || (m.attack_armed && response.clicked());
            if m.warping.is_some() {
                if response.clicked_by(egui::PointerButton::Secondary) {
                    m.warping = None;
                } else if response.clicked() {
                    m.warp_at(x, z, ui.input(|i| i.modifiers.shift));
                }
            } else if order {
                let kind = if m.attack_armed { OrderKind::AttackMove } else { OrderKind::Move };
                m.order(kind, x, z, 0);
                m.attack_armed = false;
            } else if response.is_pointer_button_down_on() && !ui.input(|i| i.pointer.secondary_down()) {
                cam.x = x;
                cam.z = z;
            }
        }
    });
}

fn alert(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput) {
    // only worth showing when the fight is off screen
    let Some((x, z)) = m.alert_at else { return };
    if !m.sim.war || m.sim.time >= m.alert_until || input.view.on_screen(input.view.project(x, 0.0, z), 0.0) {
        return;
    }
    egui::Area::new(egui::Id::new("alert")).anchor(Align2::CENTER_TOP, [0.0, 74.0]).show(ctx, |ui| {
        if ui.add(egui::Button::new("Your base is under attack! (Tab)").fill(Color32::from_rgb(122, 34, 34))).clicked() {
            cam.x = x;
            cam.z = z;
            m.alert_until = 0.0;
        }
    });
}

/// on-screen buttons for touch screens
fn action_buttons(ctx: &egui::Context, m: &mut Match, cam: &mut Camera) {
    let side = if ctx.content_rect().height() < 620.0 { 144.0 } else { 196.0 };
    egui::Area::new(egui::Id::new("actions")).anchor(Align2::LEFT_BOTTOM, [8.0, -side]).show(ctx, |ui| {
        egui::Grid::new("touch").num_columns(2).spacing([4.0, 4.0]).show(ui, |ui| {
            let b = |ui: &mut egui::Ui, text: &str, on: bool| ui.add_sized([86.0, 34.0], egui::Button::new(text).selected(on)).clicked();
            if b(ui, "All ships", false) {
                m.select_army();
            }
            if b(ui, "Box select", m.box_mode) {
                m.box_mode = !m.box_mode;
            }
            ui.end_row();
            if b(ui, "Attack-move", m.attack_armed) {
                m.attack_armed = !m.attack_armed && !m.selected.is_empty();
            }
            if b(ui, "Stop", false) {
                m.order(OrderKind::Idle, 0.0, 0.0, 0);
            }
            ui.end_row();
            if b(ui, "Deselect", false) {
                m.selected.clear();
                m.attack_armed = false;
                m.close_panels();
            }
            if b(ui, "Find", false) {
                m.centre_on_selection(cam);
            }
            ui.end_row();
            if b(ui, "Zoom in", false) {
                cam.want_dist = (cam.want_dist * 0.75).clamp(28.0, m.sim.size * 1.7);
            }
            if b(ui, "Zoom out", false) {
                cam.want_dist = (cam.want_dist * 1.33).clamp(28.0, m.sim.size * 1.7);
            }
            ui.end_row();
        });
    });
}

fn help(ctx: &egui::Context, war: bool) {
    egui::Area::new(egui::Id::new("help")).anchor(Align2::LEFT_TOP, [8.0, 74.0]).interactable(false).show(ctx, |ui| {
        frame().show(ui, |ui| {
            egui::Grid::new("keys").num_columns(2).spacing([10.0, 2.0]).show(ui, |ui| {
                let mut rows = vec![("Left click / drag", "Select (Shift adds, double click: all of a type)"), ("Right click", "Move, attack, or set a rally point"), ("F, `", "Attack-move, stop"), ("Z, Home, Esc", "Select army, centre on it, deselect / menu"), ("Shift+1-9, 1-9", "Save and recall a group (twice: go there)"), ("WASD, wheel, Q/E", "Pan, zoom, rotate (middle drag too)"), ("0", "Warp in a large ship (Shift for more, minimap works)"), ("Space, T", "Pause, change speed"), ("F11", "Full screen"), ("/", "Hide this help")];
                if war {
                    rows.insert(5, ("R, U, Y, Tab", "Ability, research, Orbital Lance, go to an attack"));
                }
                for (key, what) in rows {
                    ui.label(RichText::new(key).color(Color32::from_rgb(159, 216, 255)).size(12.0));
                    ui.label(RichText::new(what).size(12.0));
                    ui.end_row();
                }
            });
        });
    });
}

fn end_panel(ctx: &egui::Context, m: &mut Match, actions: &mut Vec<AppAction>) {
    let Some(won) = m.ended else { return };
    if m.watching {
        return;
    }
    let title = if won { "Victory" } else if m.sim.winner == -2 { "Draw" } else { "Defeat" };
    let online = m.online;
    crate::menu::panel(ctx, "end", 420.0, |ui| {
        ui.vertical_centered(|ui| {
            ui.label(RichText::new(title).size(34.0));
            egui::Grid::new("summary").num_columns(4).spacing([14.0, 3.0]).show(ui, |ui| {
                for (i, q) in m.sim.players.iter().enumerate() {
                    if m.sim.setup.players[i].control == "closed" {
                        continue;
                    }
                    let color = color32(m.looks[i].css);
                    ui.colored_label(color, &m.sim.setup.players[i].name);
                    ui.colored_label(color, &m.sim.data.factions[&q.faction].name);
                    ui.label(format!("{} destroyed", q.kills));
                    ui.label(format!("{} lost", q.lost));
                    ui.end_row();
                }
            });
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                if !online && ui.button("Play again").clicked() {
                    actions.push(AppAction::Restart);
                }
                // knocked out while others fight on: offer to stay and watch
                if m.sim.winner == -1 && ui.button("Keep watching").clicked() {
                    m.watching = true;
                }
                if ui.button("Leave").clicked() {
                    actions.push(AppAction::Leave);
                }
            });
        });
    });
}
