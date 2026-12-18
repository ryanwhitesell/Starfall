//! In-game interface: resources, build and research panels, selection, minimap (port of hud.js).
use crate::data::Cost;
use crate::game::{BuildTab, Match};
use crate::menu::{color32, AppAction};
use crate::scene::{unseen, Camera, Seen, View, HIDDEN};
use crate::sim::{Action, OrderKind, STRIKE_FLUX};
use crate::tech::flag;
use egui::{pos2, vec2, Align2, Color32, FontId, Rect, RichText, Sense, Stroke};
use winit::keyboard::KeyCode;

pub const BUILD_MENU: [(&str, KeyCode, &str); 15] = [
    ("extractor", KeyCode::KeyX, "X"), ("siphon", KeyCode::KeyV, "V"), ("reactor", KeyCode::KeyK, "K"), ("salvage", KeyCode::KeyJ, "J"),
    ("shipyard", KeyCode::KeyG, "G"), ("drydock", KeyCode::KeyH, "H"), ("lab", KeyCode::KeyL, "L"), ("forge", KeyCode::KeyM, "M"), ("bay", KeyCode::KeyP, "P"),
    ("pdturret", KeyCode::KeyC, "C"), ("bastion", KeyCode::KeyB, "B"), ("battery", KeyCode::KeyN, "N"), ("pylon", KeyCode::Comma, ","), ("disruptor", KeyCode::Period, "."), ("market", KeyCode::Equal, "="),
];
pub const UNIT_KEYS: [(KeyCode, &str); 6] = [(KeyCode::KeyI, "I"), (KeyCode::KeyO, "O"), (KeyCode::KeyP, "P"), (KeyCode::BracketLeft, "["), (KeyCode::BracketRight, "]"), (KeyCode::Semicolon, ";")];

const PANEL: Color32 = Color32::from_rgba_premultiplied(9, 12, 19, 240);
const RAISE: Color32 = Color32::from_rgb(20, 26, 39);
const LINE: Color32 = Color32::from_rgb(39, 50, 71);
const DIM: Color32 = Color32::from_rgb(135, 148, 171);
const RED: Color32 = Color32::from_rgb(255, 93, 79);

fn frame() -> egui::Frame {
    egui::Frame::new().fill(PANEL).stroke(Stroke::new(1.0, LINE)).inner_margin(6)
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
    ui.label(RichText::new(label).size(10.0).strong().color(color));
    ui.label(RichText::new(value).strong().size(15.0));
    if let Some(rate) = rate {
        ui.label(RichText::new(rate).small().color(color.gamma_multiply(0.7)));
    }
    ui.add_space(14.0);
}

/// two-line button used by the build panel
fn card_button(ui: &mut egui::Ui, name: &str, key: &str, sub: &str, poor: bool, active: bool, width: f32) -> egui::Response {
    let head = if key.is_empty() { name.to_string() } else { format!("{name}  [{key}]") };
    let color = if poor { Color32::from_gray(130) } else { Color32::from_rgb(232, 246, 255) };
    let mut job = egui::text::LayoutJob::default();
    job.append(&head, 0.0, egui::TextFormat { font_id: FontId::proportional(12.5), color, ..Default::default() });
    job.append(&format!("\n{sub}"), 0.0, egui::TextFormat { font_id: FontId::proportional(10.5), color: color.gamma_multiply(0.75), ..Default::default() });
    job.wrap.max_width = width - 12.0;
    let fill = if active { Color32::from_rgb(58, 43, 18) } else { RAISE };
    let edge = if active { Color32::from_rgb(240, 168, 58) } else { LINE };
    ui.add_sized([width, 36.0], egui::Button::new(job).fill(fill.gamma_multiply(if poor { 0.7 } else { 1.0 })).stroke(Stroke::new(1.0, edge)))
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

pub fn draw(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput, layout: &mut HudLayout, actions: &mut Vec<AppAction>) {
    overlay(ctx, m, input);
    top_bar(ctx, m, layout, actions);
    status(ctx, m, input);
    if m.sim.war {
        let me = &m.sim.players[m.me];
        if me.draw > me.supply && m.sim.time - m.low_toast > 30.0 {
            m.low_toast = m.sim.time;
            m.toast("Low power: buildings and research slow down. Build a Reactor.", 4.0);
        }
    }
    research(ctx, m, input.menu_size);
    command_bar(ctx, m, cam, input, layout, actions);
    alert(ctx, m, cam, input);
    if input.touch {
        action_buttons(ctx, m, cam, input.menu_size);
    }
    if input.show_help && !input.touch {
        help(ctx, m.sim.war);
    }
    end_panel(ctx, m, actions);
    if input.show_fps {
        let ping = input.ping.map_or(String::new(), |p| format!(" · {p} ms"));
        egui::Area::new(egui::Id::new("fps")).anchor(Align2::RIGHT_TOP, [-10.0, TOP + 2.0]).interactable(false).show(ctx, |ui| {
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
        if m.inspect == Some(s.id) {
            continue;
        }
        let max = def.u.hull + def.u.armor;
        let hp = s.hull + s.armor;
        // bars for the selection, and for anything big or hurt enough to matter
        if !selected && s.progress >= 1.0 && !s.repairing && !(hp < max * 0.98 && (def.cls >= 1 || at.px > 9.0)) {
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
        // how much of the hull and armour is back while a repair is under way
        if s.repairing && s.progress >= 1.0 {
            let waiting = m.sim.time - s.last_hit <= 3.0;
            let text = format!("{}%", (100.0 * (hp / max).clamp(0.0, 1.0)).floor());
            let font = egui::FontId::proportional(10.0);
            let c = pos2(x + w / 2.0, y - 4.0);
            painter.text(c + vec2(1.0, 1.0), Align2::CENTER_BOTTOM, &text, font.clone(), Color32::from_black_alpha(180));
            painter.text(c, Align2::CENTER_BOTTOM, &text, font, if waiting { Color32::from_rgb(255, 210, 122) } else { Color32::from_rgb(125, 255, 176) });
        }
    }
    // whatever was clicked on gets a full readout: shield, armour and hull, with numbers
    if let Some(i) = m.inspect.and_then(|id| m.sim.index.get(&id).copied()) {
        let at = input.seen.get(i).copied();
        let s = &m.sim.ships[i];
        if let (Some(at), true) = (at, s.alive) {
            if at.px != HIDDEN {
                if let Some(p) = input.view.project(at.x, at.y, at.z) {
                    let def = &s.def;
                    let w = (def.u.radius * p.scale * 2.0).clamp(90.0, 170.0) as f32;
                    let x = p.x as f32 - w / 2.0;
                    let y = (p.y - f64::max(14.0, def.u.radius * p.scale * 0.9) - 34.0) as f32;
                    let look = color32(m.looks[s.p].css);
                    painter.rect_filled(Rect::from_min_size(pos2(x - 6.0, y - 22.0), vec2(w + 12.0, 60.0)), 0.0, Color32::from_rgba_unmultiplied(8, 11, 18, 210));
                    painter.rect_stroke(Rect::from_min_size(pos2(x - 5.5, y - 21.5), vec2(w + 11.0, 59.0)), 0.0, Stroke::new(1.0, look), egui::StrokeKind::Inside);
                    painter.text(pos2(x, y - 8.0), Align2::LEFT_BOTTOM, &def.u.name, FontId::proportional(11.0), Color32::from_rgb(230, 237, 247));
                    painter.text(pos2(x + w, y - 8.0), Align2::RIGHT_BOTTOM, format!("{} / {}", (s.hull + s.armor + s.shield).round(), (def.u.hull + def.u.armor + def.u.shield).round()), FontId::proportional(10.0), DIM);
                    let hull_k = (s.hull / def.u.hull).clamp(0.0, 1.0);
                    for (row, value, most, color) in [
                        (0.0f32, s.shield, def.u.shield, Color32::from_rgb(111, 216, 255)),
                        (1.0, s.armor, def.u.armor, Color32::from_rgb(240, 168, 58)),
                        (2.0, s.hull, def.u.hull, if hull_k > 0.5 { Color32::from_rgb(88, 240, 160) } else if hull_k > 0.25 { Color32::from_rgb(255, 211, 90) } else { RED }),
                    ] {
                        painter.rect_filled(Rect::from_min_size(pos2(x - 1.0, y + row * 7.0 - 1.0), vec2(w + 2.0, 7.0)), 0.0, Color32::from_black_alpha(180));
                        painter.rect_filled(Rect::from_min_size(pos2(x, y + row * 7.0), vec2(w * (value / most.max(1.0)).clamp(0.0, 1.0) as f32, 5.0)), 0.0, color);
                    }
                    let owner = &m.sim.setup.players[s.p];
                    painter.text(pos2(x, y + 36.0), Align2::LEFT_BOTTOM, format!("{} · {}", m.sim.data.factions[&owner.faction].name, owner.name), FontId::proportional(10.0), DIM);
                }
            }
        }
    }
    if let Some((a, b)) = input.drag {
        let rect = Rect::from_two_pos(pos2(a.0 as f32, a.1 as f32), pos2(b.0 as f32, b.1 as f32));
        painter.rect_filled(rect, 0.0, Color32::from_rgba_unmultiplied(90, 255, 160, 20));
        painter.rect_stroke(rect, 0.0, Stroke::new(1.0, Color32::from_rgb(120, 255, 180)), egui::StrokeKind::Inside);
    }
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
    let at = pos2(ctx.content_rect().center().x, TOP + 16.0);
    painter.text(at + vec2(1.0, 1.0), Align2::CENTER_CENTER, &text, FontId::proportional(15.0), Color32::BLACK);
    painter.text(at, Align2::CENTER_CENTER, &text, FontId::proportional(15.0), Color32::from_rgb(255, 210, 122));
}

/// the three upgrade tiers of one kind of ship or building, as buttons: done, running, next, or out of reach
fn tier_cells(ui: &mut egui::Ui, m: &mut Match, key: &str, cell: f32, favor: &str) {
    let me = m.me;
    let (level, cost, time, reason) = m.sim.next_research(me, key);
    let tiers = m.sim.data.upgrades.get(key).cloned().unwrap_or_default();
    for (i, tier) in tiers.iter().enumerate() {
        let running = m.sim.players[me].projects.iter().find(|q| q.key == key && q.level == i).map(|q| q.work / q.time);
        let done = i < m.sim.players[me].levels.get(key).copied().unwrap_or(0);
        let text = format!("{}\n{}", tier.name, tier.text);
        if done {
            ui.add_sized([cell, 34.0], egui::Button::new(RichText::new(text).small().color(Color32::from_rgb(201, 255, 228))).fill(Color32::from_rgb(18, 64, 47)));
        } else if let Some(progress) = running {
            let b = egui::Button::new(RichText::new(format!("{text}  ({:.0}%)", progress * 100.0)).small()).fill(Color32::from_rgb(15, 69, 96));
            if ui.add_sized([cell, 34.0], b).clicked() {
                m.issue(Action::Unresearch { key: key.to_string() });
            }
        } else if i == level {
            let extra = if time > 0.0 { format!(" · {time}s") } else { String::new() };
            let b = egui::Button::new(RichText::new(format!("{text}\n{}{extra}", cost_text(&cost, favor))).small()).fill(if reason.is_empty() { Color32::from_rgb(15, 69, 96) } else { Color32::from_rgb(22, 34, 52) });
            let r = ui.add_sized([cell, 34.0], b);
            let r = if reason.is_empty() { r } else { r.on_hover_text(&reason) };
            if r.clicked() {
                m.issue(Action::Research { key: key.to_string() });
            }
        } else {
            ui.add_sized([cell, 34.0], egui::Label::new(RichText::new(text).small().weak()));
        }
    }
}

fn research(ctx: &egui::Context, m: &mut Match, size: f32) {
    if !m.research_open || !m.sim.war {
        return;
    }
    let me = m.me;
    let faction = m.sim.data.factions[&m.sim.players[me].faction].clone();
    let roster = m.sim.players[me].roster.clone();
    let mut rows: Vec<String> = if faction.doctrine.is_empty() { Vec::new() } else { vec![faction.doctrine.clone()] };
    rows.extend(roster.iter().map(|&t| m.sim.base[t].id.clone()));
    rows.extend(m.sim.data.structures.keys().cloned());
    let slots = m.sim.slots(me);
    let screen = ctx.content_rect();
    let width = (screen.width() - 40.0).min(860.0);
    egui::Window::new("research").title_bar(false).resizable(false).default_height(screen.height() - BAR * size - 56.0).anchor(Align2::CENTER_TOP, [0.0, TOP + 8.0]).frame(frame()).show(ctx, |ui| {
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
        egui::ScrollArea::vertical().auto_shrink([false, false]).max_height((screen.height() - BAR * size - 130.0).max(120.0)).show(ui, |ui| {
            egui::Grid::new("tracks").num_columns(4).spacing([5.0, 4.0]).show(ui, |ui| {
                for key in rows {
                    let doctrine = key.starts_with("doctrine_");
                    let label = if doctrine { format!("{} doctrine", faction.favor) } else { m.sim.def(me, m.sim.type_of[&key]).u.name.clone() };
                    ui.add_sized([120.0, 20.0], egui::Label::new(RichText::new(label).strong().size(12.5)));
                    tier_cells(ui, m, &key, cell, &faction.favor);
                    ui.end_row();
                }
            });
        });
    });
}

/// height of the command bar along the bottom, before its size setting
pub const BAR: f32 = 208.0;
/// height of the resource bar along the top
const TOP: f32 = 36.0;
const CARD: f32 = 520.0;

/// the resource bar across the top
fn top_bar(ctx: &egui::Context, m: &Match, layout: &mut HudLayout, actions: &mut Vec<AppAction>) {
    let sim = &m.sim;
    let me = &sim.players[m.me];
    let screen = ctx.content_rect();
    let k = layout.top_scale.clamp(0.6, 1.6);
    layout.top_scale = k;
    // docked it spans the top edge; floating it keeps a width of its own
    let width = if layout.top.is_some() { if sim.war { 560.0 } else { 360.0 } } else { screen.width() / k - 14.0 };
    let at = layout.top.map_or(pos2(0.0, 0.0), |p| pos2(p[0].clamp(0.0, (screen.right() - width * k).max(0.0)), p[1].clamp(0.0, screen.bottom() - 24.0)));
    let id = egui::Id::new("top");
    ctx.set_transform_layer(egui::LayerId::new(egui::Order::Middle, id), egui::emath::TSTransform::new(at.to_vec2(), k));
    let mut moved = egui::Vec2::ZERO;
    let mut rescale = 0.0f32;
    egui::Area::new(id).fixed_pos(pos2(0.0, 0.0)).constrain(false).show(ctx, |ui| {
        window_frame(layout.alpha).show(ui, |ui| {
            ui.set_width(width);
            ui.set_height(TOP - 14.0);
            ui.horizontal(|ui| {
                if !layout.locked {
                    // grip to move the bar by; unlock the windows below to use it
                    let (grip, response) = ui.allocate_exact_size(vec2(22.0, TOP - 16.0), Sense::click_and_drag());
                    let color = if response.hovered() || response.dragged() { Color32::from_rgb(240, 168, 58) } else { DIM };
                    for row in 0..3 {
                        let y = grip.center().y - 5.0 + row as f32 * 4.0;
                        ui.painter().line_segment([pos2(grip.left() + 2.0, y), pos2(grip.right() - 2.0, y)], Stroke::new(1.5, color));
                    }
                    let response = response.on_hover_cursor(egui::CursorIcon::Grab).on_hover_text("Drag to move the resource bar");
                    if response.dragged() {
                        moved = ctx.input(|i| i.pointer.delta());
                    }
                }
                if ui.button(RichText::new("MENU").size(11.5).strong()).clicked() {
                    actions.push(AppAction::Pause);
                }
                ui.add_space(10.0);
                let rate = |v: f64, d: usize| Some(format!("+{v:.d$}"));
                if sim.war {
                    let favor = &sim.data.factions[&me.faction].favor;
                    chip(ui, "ALLOY", format!("{}", me.alloy.floor()), rate(me.alloy_rate, 0), Color32::from_rgb(255, 180, 87));
                    chip(ui, "FLUX", format!("{}", me.flux.floor()), rate(me.flux_rate, 1), Color32::from_rgb(195, 150, 255));
                    chip(ui, "DATA", format!("{}", me.data.floor()), rate(me.data_rate, 1), Color32::from_rgb(127, 216, 255));
                    if !favor.is_empty() {
                        chip(ui, &favor.to_uppercase(), format!("{}", me.favor.floor()), rate(me.favor_rate, 1), Color32::from_rgb(255, 224, 122));
                    }
                    let low = me.draw > me.supply;
                    // short of power the chip flashes
                    let pulse = 0.65 + 0.35 * ((ctx.input(|i| i.time) * 6.0).sin() * 0.5 + 0.5) as f32;
                    let flashing = Color32::from_rgb((255.0 * pulse) as u8, (93.0 * pulse) as u8, (79.0 * pulse) as u8);
                    chip(ui, "POWER", format!("{}/{}", me.draw.round(), me.supply.round()), None, if low { flashing } else { Color32::from_rgb(141, 255, 184) });
                }
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.label(RichText::new(format!("{}:{:02}", (sim.time / 60.0).floor(), (sim.time % 60.0).floor() as u32)).strong().size(15.0));
                    ui.add_space(14.0);
                    let units = if sim.war { format!("{}/{}", me.units, sim.cap) } else { format!("{}", me.units) };
                    ui.label(RichText::new(units).strong().size(15.0));
                    ui.label(RichText::new("UNITS").size(10.0).color(DIM));
                    if !layout.locked {
                        let (handle, response) = ui.allocate_exact_size(vec2(16.0, TOP - 16.0), Sense::click_and_drag());
                        let color = if response.hovered() || response.dragged() { Color32::from_rgb(240, 168, 58) } else { DIM };
                        ui.painter().add(egui::Shape::convex_polygon(vec![handle.right_bottom(), pos2(handle.right() - 11.0, handle.bottom()), pos2(handle.right(), handle.bottom() - 11.0)], color, Stroke::NONE));
                        let response = response.on_hover_cursor(egui::CursorIcon::ResizeVertical).on_hover_text("Drag up or down to make the resource bar larger or smaller");
                        if response.dragged() {
                            rescale = -ctx.input(|i| i.pointer.delta().y) / 220.0;
                        }
                    }
                });
            });
        });
    });
    if moved != egui::Vec2::ZERO {
        let from = layout.top.unwrap_or([0.0, 0.0]);
        layout.top = Some([from[0] + moved.x, from[1] + moved.y]);
    }
    if rescale != 0.0 {
        layout.top_scale = (layout.top_scale + rescale).clamp(0.6, 1.6);
    }
}

/// where the three command windows are and how they look; kept between games
#[derive(Clone, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct HudLayout {
    /// how see-through the windows are: 1 is solid
    pub alpha: f32,
    /// locked windows can be neither moved nor resized
    pub locked: bool,
    /// how large the windows are drawn
    pub scale: f32,
    /// top left corner of the minimap, selection and build windows on the screen; none means docked along the bottom
    pub pos: [Option<[f32; 2]>; 3],
    /// top left corner of the resource bar; none means along the top edge
    pub top: Option<[f32; 2]>,
    /// how large the resource bar is drawn
    pub top_scale: f32,
}
impl Default for HudLayout {
    fn default() -> HudLayout {
        HudLayout { alpha: 0.94, locked: true, scale: 1.0, pos: [None; 3], top: None, top_scale: 1.0 }
    }
}
impl HudLayout {
    pub fn docked(&self) -> bool {
        self.pos.iter().all(Option::is_none)
    }
}

/// height of the strip along the top of each window
pub const HEAD: f32 = 18.0;
const MAP_W: f32 = BAR - 18.0 + 14.0;
const SELECT_W: f32 = 320.0;

fn window_frame(alpha: f32) -> egui::Frame {
    egui::Frame::new().fill(Color32::from_rgba_unmultiplied(9, 12, 19, (255.0 * alpha) as u8)).stroke(Stroke::new(1.0, LINE)).inner_margin(6)
}

/// The command windows: minimap, selection and build card. Docked they sit along the bottom;
/// unlocked, each can be dragged anywhere, and the size handle makes all of them larger or smaller.
fn command_bar(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput, layout: &mut HudLayout, actions: &mut Vec<AppAction>) {
    let screen = ctx.content_rect();
    let k = layout.scale.clamp(0.6, 1.8);
    layout.scale = k;
    let inner = BAR - 18.0;
    let full_h = BAR + HEAD;
    let has_card = m.sim.war && m.sim.players[m.me].alive;
    let card_w = if has_card { CARD.min(screen.width() / k - MAP_W - 160.0).max(300.0) } else { 0.0 };
    let docked_select_w = (screen.width() / k - MAP_W - card_w).max(0.0);
    let widths = [MAP_W, if layout.docked() { docked_select_w } else { SELECT_W }, card_w];
    // where each window would sit docked along the bottom, in screen points
    let docked_at = [pos2(0.0, screen.bottom() - full_h * k), pos2(MAP_W * k, screen.bottom() - full_h * k), pos2(screen.right() - card_w * k, screen.bottom() - full_h * k)];
    let mut pos = [docked_at[0], docked_at[1], docked_at[2]];
    for i in 0..3 {
        if let Some(p) = layout.pos[i] {
            pos[i] = pos2(p[0].clamp(-widths[i] * k + 60.0, screen.right() - 60.0), p[1].clamp(TOP, screen.bottom() - HEAD * k));
        }
    }
    // a strip behind docked windows, so the bar reads as one piece
    if layout.docked() {
        egui::Area::new(egui::Id::new("bar-strip")).fixed_pos(docked_at[0]).order(egui::Order::Background).interactable(false).show(ctx, |ui| {
            let (rect, _) = ui.allocate_exact_size(vec2(screen.width(), full_h * k), Sense::hover());
            ui.painter().rect_filled(rect, 0.0, Color32::from_rgba_unmultiplied(9, 12, 19, (255.0 * layout.alpha) as u8));
            ui.painter().line_segment([rect.left_top(), rect.right_top()], Stroke::new(1.0, LINE));
        });
    }
    let mut moved: [Option<egui::Vec2>; 3] = [None; 3];
    let mut rescale = 0.0f32;
    let mut dock_all = false;
    for i in 0..3 {
        let w = widths[i];
        if w < 120.0 && !(i == 0) {
            continue;
        }
        if i == 2 && !has_card {
            continue;
        }
        let id = egui::Id::new(("hud-window", i));
        let layer = egui::LayerId::new(egui::Order::Middle, id);
        // drawn in its own units, then scaled about its top left corner
        ctx.set_transform_layer(layer, egui::emath::TSTransform::new(pos[i].to_vec2(), k));
        let floating = !layout.docked();
        egui::Area::new(id).fixed_pos(pos2(0.0, 0.0)).constrain(false).order(egui::Order::Middle).show(ctx, |ui| {
            ui.set_clip_rect(Rect::from_min_size(pos2(-8.0, -8.0), vec2(w + 16.0, full_h + 16.0)));
            let frame = if floating { window_frame(layout.alpha) } else { egui::Frame::new().inner_margin(6) };
            frame.show(ui, |ui| {
                ui.set_width(w - 12.0);
                ui.set_height(full_h - 12.0);
                ui.spacing_mut().item_spacing = vec2(8.0, 4.0);
                // the strip along the top: a grip to move by, what the window is, and its controls
                ui.horizontal(|ui| {
                    ui.set_height(HEAD - 4.0);
                    let (grip, response) = ui.allocate_exact_size(vec2(22.0, HEAD - 4.0), Sense::click_and_drag());
                    let lit = !layout.locked && (response.hovered() || response.dragged());
                    let color = if layout.locked { LINE } else if lit { Color32::from_rgb(240, 168, 58) } else { DIM };
                    for row in 0..3 {
                        let y = grip.top() + 3.0 + row as f32 * 3.5;
                        ui.painter().line_segment([pos2(grip.left() + 2.0, y), pos2(grip.right() - 2.0, y)], Stroke::new(1.5, color));
                    }
                    if !layout.locked {
                        let response = response.on_hover_cursor(egui::CursorIcon::Grab).on_hover_text("Drag to move this window");
                        if response.dragged() {
                            moved[i] = Some(ctx.input(|inp| inp.pointer.delta()));
                        }
                    }
                    ui.label(RichText::new(["MAP", "SELECTION", "BUILD"][i]).size(10.0).strong().color(DIM));
                    if i == 1 {
                        ui.add_space(8.0);
                        ui.label(RichText::new("Transparency").size(10.0).color(DIM));
                        // stored as opacity, shown as how see-through the windows are
                        let mut clear = 1.0 - layout.alpha;
                        if ui.add_sized([70.0, 12.0], egui::Slider::new(&mut clear, 0.0..=0.85).show_value(false)).changed() {
                            layout.alpha = 1.0 - clear;
                        }
                        let label = if layout.locked { "Unlock" } else { "Lock" };
                        if ui.add(egui::Button::new(RichText::new(label).size(10.0)).small()).on_hover_text("Locked windows stay where they are and keep their size").clicked() {
                            layout.locked = !layout.locked;
                        }
                        if (!layout.docked() || layout.top.is_some()) && ui.add(egui::Button::new(RichText::new("Dock").size(10.0)).small()).on_hover_text("Put the windows back along the bottom").clicked() {
                            dock_all = true;
                        }
                    }
                    // the size handle: drag up for larger, down for smaller
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let (handle, response) = ui.allocate_exact_size(vec2(18.0, HEAD - 4.0), Sense::click_and_drag());
                        let color = if layout.locked { LINE } else if response.hovered() || response.dragged() { Color32::from_rgb(240, 168, 58) } else { DIM };
                        ui.painter().add(egui::Shape::convex_polygon(vec![handle.right_bottom(), pos2(handle.right() - 11.0, handle.bottom()), pos2(handle.right(), handle.bottom() - 11.0)], color, Stroke::NONE));
                        if !layout.locked {
                            let response = response.on_hover_cursor(egui::CursorIcon::ResizeVertical).on_hover_text("Drag up or down to make the windows larger or smaller");
                            if response.dragged() {
                                rescale = -ctx.input(|inp| inp.pointer.delta().y) / 220.0;
                            }
                        }
                    });
                });
                ui.add_space(2.0);
                match i {
                    0 => {
                        ui.horizontal_top(|ui| {
                            ui.set_height(inner);
                            minimap(ui, m, cam, inner, input.view);
                        });
                    }
                    1 => {
                        ui.allocate_ui_with_layout(vec2(w - 12.0, inner), egui::Layout::top_down(egui::Align::Min), |ui| {
                            ui.set_min_size(vec2(w - 12.0, inner));
                            egui::ScrollArea::vertical().id_salt("selection").auto_shrink([false, false]).max_height(inner).show(ui, |ui| cards(ui, m));
                        });
                    }
                    _ => {
                        ui.allocate_ui_with_layout(vec2(card_w - 12.0, inner), egui::Layout::top_down(egui::Align::Min), |ui| {
                            ui.set_min_size(vec2(card_w - 12.0, inner));
                            build_card(ui, m, card_w - 12.0, inner, actions);
                        });
                    }
                }
            });
        });
    }
    // a window that was dragged becomes a floating one, from where it stood
    for i in 0..3 {
        if let Some(d) = moved[i] {
            let from = layout.pos[i].map_or(docked_at[i], |p| pos2(p[0], p[1]));
            // docking is all or nothing for the strip, so the others stay put where they were
            if layout.docked() {
                for j in 0..3 {
                    layout.pos[j] = Some([docked_at[j].x, docked_at[j].y]);
                }
            }
            layout.pos[i] = Some([from.x + d.x, from.y + d.y]);
        }
    }
    if rescale != 0.0 {
        layout.scale = (layout.scale + rescale).clamp(0.6, 1.8);
    }
    if dock_all {
        layout.top = None;
        layout.pos = [None; 3];
    }
}

/// ships, buildings, defenses and powers
fn build_card(ui: &mut egui::Ui, m: &mut Match, width: f32, height: f32, actions: &mut Vec<AppAction>) {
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
    // a newly selected yard shows its ships and any other building its upgrades; letting go goes back to where you were
    let yard_id = yard.map(|y| m.sim.ships[y].id);
    let upgradable = m.selected_upgradable().map(|i| m.sim.ships[i].id);
    let (focus_id, target) = if yard_id.is_some() { (yard_id, BuildTab::Ships) } else { (upgradable, BuildTab::Upgrades) };
    if focus_id != m.tab_yard {
        match (focus_id, m.tab_yard) {
            (Some(_), None) => {
                if m.tab != target {
                    m.tab_before = Some(m.tab);
                    m.tab = target;
                }
            }
            (Some(_), Some(_)) => m.tab = target,
            (None, _) => {
                if let Some(before) = m.tab_before.take() {
                    m.tab = before;
                }
            }
        }
        m.tab_yard = focus_id;
    }
    ui.spacing_mut().item_spacing = vec2(3.0, 3.0);
    ui.horizontal(|ui| {
        let tab_width = (width - 82.0 - 2.0 * 27.0 - 22.0) / 5.0;
        for (tab, label) in [(BuildTab::Ships, "SHIPS"), (BuildTab::Buildings, "BUILDINGS"), (BuildTab::Defenses, "DEFENSES"), (BuildTab::Upgrades, "UPGRADES"), (BuildTab::Powers, "POWERS")] {
            if ui.add_sized([tab_width, 24.0], egui::Button::new(RichText::new(label).size(11.0).strong()).selected(m.tab == tab)).clicked() {
                m.tab = tab;
                m.tab_before = None;
            }
        }
        if ui.add_sized([82.0, 24.0], egui::Button::new(RichText::new("RESEARCH").size(11.0).strong()).selected(m.research_open)).on_hover_text("Research and upgrades (U)").clicked() {
            m.research_open = !m.research_open;
            m.placing = None;
            m.aiming = false;
            m.casting = false;
            m.warping = None;
        }
        for (text, step) in [("-", -1), ("+", 1)] {
            if ui.add_sized([27.0, 24.0], egui::Button::new(text)).clicked() {
                actions.push(AppAction::MenuSize(step));
            }
        }
    });
    let cell = (width - 12.0 - 6.0) / 3.0;
    let full = width - 12.0;
    egui::ScrollArea::vertical().id_salt("build-list").auto_shrink([false, false]).max_height(height - 28.0).show(ui, |ui| {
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
            if card_button(ui, &title, if i == 0 { "0" } else { "" }, "Ready in hyperspace", false, m.warping == Some(ty), full).clicked() {
                m.start_warp(ty);
            }
        }
        if let Some(site) = site {
            let s = &m.sim.ships[site];
            let id = s.id;
            ui.strong(format!("{}: building", s.def.u.name));
            if card_button(ui, "Cancel", "Del", "75% refund", false, false, full).clicked() {
                m.issue(Action::Cancel { id });
            }
        }
        match m.tab {
            BuildTab::Buildings | BuildTab::Defenses => {
                let defence = m.tab == BuildTab::Defenses;
                egui::Grid::new("build").num_columns(3).spacing([3.0, 3.0]).show(ui, |ui| {
                    let mut shown = 0;
                    for (name, _, key) in BUILD_MENU.iter() {
                        let ty = m.sim.type_of[*name];
                        let def = m.sim.def(me, ty);
                        if (def.u.kind == "defence") != defence {
                            continue;
                        }
                        let cost = def.u.cost.unwrap_or_default();
                        if card_button(ui, &def.u.name, key, &cost_text(&cost, &favor), poor(&cost), m.placing == Some(ty), cell).on_hover_text(&def.u.info).clicked() {
                            m.start_placing(ty);
                        }
                        shown += 1;
                        if shown % 3 == 0 {
                            ui.end_row();
                        }
                    }
                });
            }
            BuildTab::Upgrades => {
                let types = m.selected_types();
                sell_button(ui, m, full);
                if types.is_empty() {
                    ui.label(RichText::new("Click one of your buildings or ships to see what it can be upgraded to. Upgrades are researched in a Laboratory and apply to every one of that kind.").small().color(DIM));
                } else if m.sim.slots(me) == 0 {
                    ui.label(RichText::new("Build a Laboratory to research upgrades.").small().color(Color32::from_rgb(255, 154, 154)));
                }
                let third = (full - 6.0) / 3.0;
                for ty in types.into_iter().take(4) {
                    let key = m.sim.base[ty].id.clone();
                    ui.label(RichText::new(m.sim.def(me, ty).u.name.clone()).strong().size(12.5));
                    ui.horizontal(|ui| tier_cells(ui, m, &key, third, &favor));
                }
            }
            BuildTab::Powers => {
                let sub = if rest > 0.0 { format!("Ready in {rest}s") } else { format!("{} Flux", power.flux) };
                if card_button(ui, &power.name, "R", &sub, rest > 0.0 || flux < power.flux, m.casting, full).on_hover_text(&power.text).clicked() {
                    m.toggle_cast();
                }
                if strike {
                    let sub = if strike_wait > 0.0 { format!("Ready in {strike_wait}s") } else { format!("{STRIKE_FLUX} Flux") };
                    if card_button(ui, "Orbital Lance", "Y", &sub, strike_wait > 0.0 || flux < STRIKE_FLUX, m.aiming, full).clicked() {
                        m.toggle_aim();
                    }
                } else {
                    ui.label(RichText::new("The Orbital Lance appears here once your Command Nexus has it (third upgrade).").small().color(DIM));
                }
            }
            BuildTab::Ships => match yard {
                Some(yard) => yard_panel(ui, m, yard, cell, full, &favor, &poor),
                None => all_ships(ui, m, cell, &favor, &poor),
            },
        }
    });
}

/// every ship, built at whichever yard is free soonest
/// the Sell button for whatever buildings are selected
fn sell_button(ui: &mut egui::Ui, m: &mut Match, full: f32) {
    let (ids, n, back) = m.sell_list();
    if ids.is_empty() {
        return;
    }
    let armed = m.sell_armed.as_ref().is_some_and(|(a, until)| *a == ids && m.now < *until);
    let name = format!("{}{}", if armed { "Confirm: sell" } else { "Sell" }, if n > 1 { format!(" {n} buildings") } else { String::new() });
    if card_button(ui, &name, "Del", &format!("{} back (50%)", Match::sell_text(back)), false, armed, full).clicked() {
        m.sell_selected();
    }
}

fn all_ships(ui: &mut egui::Ui, m: &mut Match, cell: f32, favor: &str, poor: &dyn Fn(&Cost) -> bool) {
    let me = m.me;
    let units = m.all_units();
    egui::Grid::new("all-ships").num_columns(3).spacing([3.0, 3.0]).show(ui, |ui| {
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
            if card_button(ui, &name, "", &sub, !locked.is_empty() || poor(&cost), false, cell).clicked() {
                if let Some(y) = at {
                    let (id, unit) = (m.sim.ships[y].id, m.sim.base[ty].id.clone());
                    m.issue(Action::Produce { id, unit });
                }
            }
            if i % 3 == 2 {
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

fn yard_panel(ui: &mut egui::Ui, m: &mut Match, yard: usize, cell: f32, full: f32, favor: &str, poor: &dyn Fn(&Cost) -> bool) {
    let me = m.me;
    let id = m.sim.ships[yard].id;
    ui.strong(m.sim.ships[yard].def.u.name.clone());
    let units = m.yard_units(yard);
    egui::Grid::new("yard").num_columns(3).spacing([3.0, 3.0]).show(ui, |ui| {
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
            if card_button(ui, &name, key, &sub, !o.locked.is_empty() || poor(&cost), false, cell).on_hover_text(hover).clicked() {
                let unit = m.sim.base[ty].id.clone();
                m.issue(Action::Produce { id, unit });
            }
            if i % 3 == 2 {
                ui.end_row();
            }
        }
    });
    let queue: Vec<(usize, f64)> = m.sim.ships[yard].queue.as_ref().map_or(Vec::new(), |q| q.iter().map(|q| (q.ty, q.n)).collect());
    if !queue.is_empty() {
        let names: Vec<String> = queue.iter().map(|q| m.sim.def(me, q.0).u.name.clone()).collect();
        ui.label(RichText::new(names.join(" → ")).small());
        let time = m.sim.def(me, queue[0].0).u.build_time;
        ui.add(egui::ProgressBar::new((m.sim.ships[yard].work / time) as f32).desired_width(full).desired_height(5.0));
        if card_button(ui, "Remove last", "Del", "", false, false, full).clicked() {
            m.issue(Action::Unqueue { id });
        }
    }
    ui.label(RichText::new("Right click the ground to set the rally point.").small().color(DIM));
    sell_button(ui, m, full);
    if card_button(ui, "Deselect yard", "Esc", "", false, false, full).clicked() {
        m.selected.clear();
    }
}

/// what is selected, in the middle of the command bar
fn cards(ui: &mut egui::Ui, m: &mut Match) {
    m.selected.retain(|id| m.sim.index.contains_key(id));
    // what was clicked on may have died or slipped out of sight
    if let Some(id) = m.inspect {
        if m.sim.index.get(&id).map_or(true, |&i| !m.sim.ships[i].alive || unseen(&m.sim, true, m.me, i)) {
            m.inspect = None;
        }
    }
    if m.selected.is_empty() && m.inspect.is_none() {
        ui.add_space(70.0);
        ui.vertical_centered(|ui| ui.label(RichText::new("Nothing selected. Click a unit or drag a box.").small().color(DIM)));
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
    let mut repair = None;
    ui.horizontal_wrapped(|ui| {
        // an enemy that was clicked on: what it is and how hurt
        if let Some(i) = m.inspect.and_then(|id| m.sim.index.get(&id).copied()) {
            let s = &m.sim.ships[i];
            let d = &s.def.u;
            egui::Frame::new().fill(RAISE).stroke(Stroke::new(1.0, RED)).inner_margin(6).show(ui, |ui| {
                ui.vertical(|ui| {
                    ui.set_width(176.0);
                    let owner = &m.sim.setup.players[s.p];
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(&d.name).strong());
                        ui.label(RichText::new(&owner.name).small().color(color32(m.looks[s.p].css)));
                    });
                    for (label, value, most, color) in [("Shield", s.shield, d.shield, Color32::from_rgb(111, 216, 255)), ("Armour", s.armor, d.armor, Color32::from_rgb(240, 168, 58)), ("Hull", s.hull, d.hull, if s.hull / d.hull > 0.5 { Color32::from_rgb(88, 240, 160) } else if s.hull / d.hull > 0.25 { Color32::from_rgb(255, 211, 90) } else { RED })] {
                        if most > 0.0 {
                            ui.label(RichText::new(format!("{label} {} / {}", value.round(), most.round())).small().color(DIM));
                            ui.add(egui::ProgressBar::new((value / most).clamp(0.0, 1.0) as f32).desired_width(176.0).desired_height(4.0).fill(color));
                        }
                    }
                });
            });
        }
        for &(ty, n, hp, max) in types.iter().take(12) {
            let def = m.sim.def(m.me, ty);
            let mut guns: Vec<&str> = def.guns.iter().map(|g| g.w.name.as_str()).collect();
            guns.dedup();
            let weapons = if guns.is_empty() { def.u.info.clone() } else { guns.join(" · ") };
            let mark = if def.level > 0 { format!(" Mk {}", "I".repeat(def.level)) } else { String::new() };
            egui::Frame::new().fill(RAISE).stroke(Stroke::new(1.0, LINE)).inner_margin(6).show(ui, |ui| {
                ui.vertical(|ui| {
                    ui.set_width(138.0);
                    let count = if def.structure { String::new() } else { format!("  ×{n}") };
                    ui.label(RichText::new(format!("{}{mark}{count}", def.u.name)).strong());
                    ui.add(egui::ProgressBar::new((hp / max) as f32).desired_width(138.0).desired_height(4.0).fill(Color32::from_rgb(88, 240, 160)));
                    ui.add(egui::Label::new(RichText::new(weapons).small().color(DIM)).truncate());
                });
            });
        }
        // repairs: one button for whatever is selected
        let mut ids: Vec<u32> = m.selected.iter().copied().collect();
        ids.sort_unstable();
        let (alloy, hurt, going) = m.sim.repair_quote(&ids, m.me);
        if m.sim.war && (hurt > 0 || going > 0) {
            let label = format!("{}  [']\n{hurt} damaged · {alloy} Alloy", if going > 0 { "Stop repairs" } else { "Repair" });
            let button = egui::Button::new(RichText::new(label).small()).min_size(vec2(138.0, 44.0)).stroke(Stroke::new(1.0, Color32::from_rgb(240, 168, 58)));
            if ui.add(button).on_hover_text("Repair what is selected (')").clicked() {
                repair = Some(());
            }
        }
    });
    if repair.is_some() {
        m.toggle_repair();
    }
}

fn minimap(ui: &mut egui::Ui, m: &mut Match, cam: &mut Camera, side: f32, view: &View) {
        let (response, painter) = ui.allocate_painter(vec2(side, side), Sense::click_and_drag());
        let rect = response.rect;
        painter.rect_filled(rect, 6.0, PANEL);
        let painter = painter.with_clip_rect(rect);
        let size = m.sim.size;
        // turned so that your own base is at the bottom, as the camera starts out
        let (fs, fc) = m.sim.facing(m.me).sin_cos();
        let to = |x: f64, z: f64| {
            let (right, up) = ((-x * fs + z * fc) / size, (x * fc + z * fs) / size);
            pos2(rect.min.x + ((right + 1.0) * 0.5) as f32 * side, rect.min.y + ((1.0 - up) * 0.5) as f32 * side)
        };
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
        let (w, h) = (view.w, view.h);
        let corners: Vec<egui::Pos2> = [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]
            .iter()
            .map(|&(x, y)| {
                let g = view.ground_at(x, y).unwrap_or((cam.x + view.f[0] * 900.0, cam.z + view.f[2] * 900.0));
                to(g.0, g.1)
            })
            .collect();
        painter.add(egui::Shape::closed_line(corners, Stroke::new(1.0, Color32::from_white_alpha(140))));
        if let Some(p) = response.interact_pointer_pos() {
            let right = (((p.x - rect.min.x) / side) as f64 * 2.0 - 1.0) * size;
            let up = (1.0 - ((p.y - rect.min.y) / side) as f64 * 2.0) * size;
            let (x, z) = (up * fc - right * fs, up * fs + right * fc);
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
}

fn alert(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, input: &HudInput) {
    // only worth showing when the fight is off screen
    let Some((x, z)) = m.alert_at else { return };
    if !m.sim.war || m.sim.time >= m.alert_until || input.view.on_screen(input.view.project(x, 0.0, z), 0.0) {
        return;
    }
    egui::Area::new(egui::Id::new("alert")).anchor(Align2::CENTER_TOP, [0.0, TOP + 32.0]).show(ctx, |ui| {
        if ui.add(egui::Button::new("Your base is under attack! (Tab)").fill(Color32::from_rgb(122, 34, 34))).clicked() {
            cam.x = x;
            cam.z = z;
            m.alert_until = 0.0;
        }
    });
}

/// on-screen buttons for touch screens
fn action_buttons(ctx: &egui::Context, m: &mut Match, cam: &mut Camera, size: f32) {
    let side = BAR * size + 8.0;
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
    egui::Area::new(egui::Id::new("help")).anchor(Align2::RIGHT_TOP, [-8.0, TOP + 22.0]).interactable(false).show(ctx, |ui| {
        frame().show(ui, |ui| {
            egui::Grid::new("keys").num_columns(2).spacing([10.0, 2.0]).show(ui, |ui| {
                let mut rows = vec![("Left click / drag", "Select (Shift adds, double click: all of a type)"), ("Right click", "Move, attack, or set a rally point"), ("F, `", "Attack-move, stop"), ("Z, Home, Esc", "Select army, centre on it, deselect / menu"), ("Shift+1-9, 1-9", "Save and recall a group (twice: go there)"), ("WASD, wheel, Q/E", "Pan, zoom, rotate (middle drag too)"), ("0", "Warp in a large ship (Shift for more, minimap works)"), ("Space, T", "Pause, change speed"), ("'", "Repair what is selected"), ("F11", "Full screen"), ("/", "Hide this help")];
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
