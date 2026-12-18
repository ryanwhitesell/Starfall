//! Menus: main, match setup, settings, pause and the end of a match (port of menu.js).
use crate::data::{Data, Map};
use crate::scene::PLAYER_COLORS;
use crate::sim::{Custom, Mode, PlayerSetup, Rules, Setup};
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
    Update,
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
    /// open the pause menu
    Pause,
    /// the music moves on to its next piece
    NextTrack,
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
    /// which of the map's start spots this player takes; none means the one matching their place in the list
    pub place: Option<usize>,
    pub name: String,
    /// percent of the standard starting resources and income; 0 means standard
    pub bonus: f64,
    /// fleet battles: squads of each ship type; empty for the standard mix
    pub fleet: IndexMap<String, u32>,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Draft {
    pub map: String,
    pub cap: u32,
    pub slots: Vec<Slot>,
    /// fleet battles: the upgrade level every ship starts with
    pub tier: u32,
    /// skirmish: starting resources, speeds and so on
    pub rules: Rules,
}

/// the match rules offered on the setup screen: label, the setting, choices, what follows the number
type RuleField = fn(&mut Rules) -> &mut f64;
const RULE_ROWS: [(&str, RuleField, &[f64], &str); 11] = [
    ("Starting Alloy", |r| &mut r.alloy, &[0.0, 300.0, 600.0, 1000.0, 2000.0, 5000.0, 10000.0], ""),
    ("Starting Flux", |r| &mut r.flux, &[0.0, 150.0, 500.0, 1000.0, 2500.0, 5000.0], ""),
    ("Starting Data", |r| &mut r.data, &[0.0, 100.0, 500.0, 1000.0, 2500.0], ""),
    ("Income", |r| &mut r.income, &[50.0, 75.0, 100.0, 150.0, 200.0, 300.0, 400.0], "%"),
    ("Resource fields hold", |r| &mut r.richness, &[50.0, 100.0, 150.0, 200.0, 300.0, 400.0], "%"),
    ("Build speed", |r| &mut r.build, &[50.0, 100.0, 150.0, 200.0, 300.0, 400.0], "%"),
    ("Research speed", |r| &mut r.research, &[50.0, 100.0, 150.0, 200.0, 300.0, 400.0], "%"),
    ("Starting squads", |r| &mut r.squads, &[1.0, 2.0, 3.0, 4.0, 5.0, 6.0], ""),
    ("Starting upgrades", |r| &mut r.tier, &[0.0, 1.0, 2.0, 3.0], "tier"),
    ("Build off allies", |r| &mut r.allies, &[1.0, 0.0], "toggle"),
    ("Short game: destroying the headquarters wins", |r| &mut r.short, &[0.0, 1.0], "toggle"),
];
pub const BONUSES: [f64; 6] = [50.0, 75.0, 100.0, 125.0, 150.0, 200.0];

// ---------------------------------------------------------------- sorting lists
/// ways to order the lists: (mode, label); the first is the one used until a player chooses
pub fn sort_modes(kind: &str) -> &'static [(&'static str, &'static str)] {
    match kind {
        "ships" => &[("name", "Name"), ("newest", "Newest first"), ("oldest", "Oldest first"), ("class", "Class"), ("faction", "Faction"), ("cost", "Cost, high first")],
        "weapons" => &[("name", "Name"), ("newest", "Newest first"), ("oldest", "Oldest first"), ("power", "Power, high first")],
        "maps" => &[("name", "Name"), ("newest", "Newest first"), ("oldest", "Oldest first"), ("size", "Size, large first"), ("players", "Players, most first")],
        "galaxies" => &[("name", "Name"), ("newest", "Newest first"), ("oldest", "Oldest first"), ("systems", "Systems, most first")],
        "pickmaps" => &[("name", "Name"), ("players", "Players, fewest first"), ("size", "Size, small first")],
        "mounts" => &[("name", "Name"), ("power", "Power, high first")],
        _ => &[("role", "Class"), ("name", "Name"), ("cost", "Cost, high first")],
    }
}

pub fn sort_mode(store: &Store, kind: &str) -> &'static str {
    let chosen: IndexMap<String, String> = store.get("sort").unwrap_or_default();
    let modes = sort_modes(kind);
    chosen.get(kind).and_then(|c| modes.iter().find(|m| m.0 == c)).unwrap_or(&modes[0]).0
}

/// the sort menu; the choice is remembered at once
pub fn sort_bar(ui: &mut egui::Ui, store: &Store, kind: &str, label: &str) {
    let modes = sort_modes(kind);
    let now = sort_mode(store, kind);
    ui.horizontal(|ui| {
        ui.label(RichText::new(label).small().weak());
        egui::ComboBox::from_id_salt(("sort", kind)).selected_text(modes.iter().find(|m| m.0 == now).map_or("", |m| m.1)).show_ui(ui, |ui| {
            for &(mode, text) in modes {
                if ui.selectable_label(now == mode, text).clicked() {
                    let mut all: IndexMap<String, String> = store.get("sort").unwrap_or_default();
                    all.insert(kind.to_string(), mode.to_string());
                    store.set("sort", &all);
                }
            }
        });
    });
}

/// one thing to put in order: what it is called, and what each mode ranks it by (lowest first)
pub struct SortRow<T> {
    pub item: T,
    pub name: String,
    pub key: f64,
    pub text: String,
}

/// the rows in the order the player chose; "newest" is the reverse of the order they were saved in
pub fn arrange<T>(store: &Store, kind: &str, mut rows: Vec<SortRow<T>>) -> Vec<SortRow<T>> {
    match sort_mode(store, kind) {
        "newest" => rows.reverse(),
        "oldest" => {}
        _ => rows.sort_by(|a, b| a.key.partial_cmp(&b.key).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.text.cmp(&b.text)).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))),
    }
    rows
}

pub const CAPS: [(u32, &str); 4] = [(100, "100 (standard)"), (200, "200"), (300, "300"), (500, "500 (maximum)")];

pub fn all_maps(data: &Data, store: &Store) -> IndexMap<String, Map> {
    let mut maps = data.maps.clone();
    maps.extend(store.get::<IndexMap<String, Map>>("maps").unwrap_or_default());
    maps
}

pub fn default_slots(data: &Data, map: &Map, old: &[Slot]) -> Vec<Slot> {
    let factions: Vec<&String> = data.factions.keys().collect();
    let mut slots: Vec<Slot> = (0..map.starts.len())
        .map(|i| {
            old.get(i).cloned().filter(|s| data.factions.contains_key(&s.faction)).unwrap_or_else(|| Slot {
                control: if i == 0 { "human" } else { "ai" }.into(),
                level: "normal".into(),
                faction: factions[i % 3].clone(),
                sub: String::new(),
                team: i as i32,
                color: i,
                place: None,
                name: String::new(),
                bonus: 100.0,
                fleet: IndexMap::new(),
            })
        })
        .collect();
    fix_slots(&mut slots);
    slots
}

/// every player has their own start spot and colour; anything that does not fit goes back to the default
pub fn fix_slots(slots: &mut [Slot]) {
    let n = slots.len();
    let places: Vec<usize> = slots.iter().enumerate().map(|(i, s)| s.place.unwrap_or(i)).collect();
    let mut seen = places.clone();
    seen.sort_unstable();
    seen.dedup();
    let ok = seen.len() == n && places.iter().all(|&p| p < n);
    for (i, s) in slots.iter_mut().enumerate() {
        s.place = Some(if ok { places[i] } else { i });
    }
    let mut colours: Vec<usize> = slots.iter().map(|s| s.color).collect();
    colours.sort_unstable();
    colours.dedup();
    if colours.len() != n || slots.iter().any(|s| s.color > 7) {
        for (i, s) in slots.iter_mut().enumerate() {
            s.color = i;
        }
    }
}

pub fn draft(data: &Data, store: &Store, key: &str) -> Draft {
    let saved: Draft = store.get(&format!("setup-{key}")).unwrap_or_default();
    let maps = all_maps(data, store);
    let map = if maps.contains_key(&saved.map) { saved.map.clone() } else { "duel".into() };
    let slots = default_slots(data, &maps[&map], &saved.slots);
    Draft { map, cap: if saved.cap > 0 { saved.cap } else { 100 }, slots, tier: saved.tier.min(3), rules: Rules { bonus: Vec::new(), ..saved.rules.clean() } }
}

fn seed() -> f64 {
    (std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(1) % 1_000_000_000) as f64
}

/// turn a form into what the simulation needs
pub fn make_setup(data: &Data, store: &Store, d: &Draft, mode: Mode) -> Setup {
    let maps = all_maps(data, store);
    let map = maps.get(&d.map).unwrap_or(&maps[0]).clone();
    let custom: Custom = crate::editors::clean_custom(data, &store.get("custom").unwrap_or_default());
    let mut map = map;
    let starts = map.starts.clone();
    map.starts = (0..starts.len()).map(|i| starts[d.slots[i].place.unwrap_or(i).min(starts.len() - 1)].clone()).collect();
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
            PlayerSetup { faction: s.faction.clone(), sub: data.sub_key(&s.faction, &s.sub), team: s.team, color: s.color, level: s.level.clone(), control: if closed { "closed".into() } else { s.control.clone() }, name, fleet: if mode == Mode::Fleet && !closed { s.fleet.iter().map(|(id, &n)| (id.clone(), f64::from(n))).collect() } else { Default::default() } }
        })
        .collect();
    let rules = if mode == Mode::Fleet { Rules::default() } else { Rules { bonus: (0..8).map(|i| d.slots.get(i).map_or(100.0, |s| if s.bonus > 0.0 { s.bonus } else { 100.0 })).collect(), ..d.rules.clean() } };
    Setup { mode, map, seed: Some(seed()), cap: d.cap as f64, fleet_size: d.cap as f64, custom, rules, balance: crate::store::balance(), players, tutorial: false, tier: if mode == Mode::Fleet { f64::from(d.tier) } else { 0.0 } }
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

// ---------------------------------------------------------------- mouse controls
/// which button does what in a match, and whether the view scrolls at the edge of the screen
#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct MouseSettings {
    pub scheme: String,
    pub edge: bool,
}
impl Default for MouseSettings {
    fn default() -> MouseSettings {
        MouseSettings { scheme: "classic".into(), edge: false }
    }
}
pub const MOUSE_SCHEMES: [(&str, &str, &str); 3] = [
    ("classic", "Classic", "Left click selects, left drag draws a box, right click gives orders."),
    ("swapped", "Left click orders", "Left click gives orders; right click selects, and right drag draws a box."),
    ("smart", "One button", "Left click selects your ships, or orders them when it lands on the ground or an enemy. Right click orders as well. Esc lets go."),
];

/// the mouse settings, as one block for the settings and pause screens
pub fn mouse_controls(ui: &mut egui::Ui, store: &Store) {
    let mut now: MouseSettings = store.get_or("mouse", MouseSettings::default());
    let before = now.clone();
    let shown = MOUSE_SCHEMES.iter().find(|s| s.0 == now.scheme).unwrap_or(&MOUSE_SCHEMES[0]);
    ui.horizontal(|ui| {
        ui.label("Mouse controls");
        egui::ComboBox::from_id_salt("mouse-scheme").selected_text(shown.1).show_ui(ui, |ui| {
            for (id, name, _) in MOUSE_SCHEMES {
                ui.selectable_value(&mut now.scheme, id.to_string(), name);
            }
        });
    });
    ui.label(RichText::new(shown.2).small().color(DIM));
    ui.checkbox(&mut now.edge, "Scroll the view when the mouse is at the edge of the screen");
    if now.scheme != before.scheme || now.edge != before.edge {
        store.set("mouse", &now);
    }
}

// ---------------------------------------------------------------- rings round ships and buildings
pub const RING_MODES: [(&str, &str); 4] = [("auto", "Fade when the view is still"), ("always", "Always shown"), ("selected", "Only on what is selected"), ("off", "Hidden")];

/// 0 fade, 1 always, 2 selected only, 3 none
pub fn ring_mode(store: &Store) -> u8 {
    let v: String = store.get_or("rings", "auto".to_string());
    RING_MODES.iter().position(|m| m.0 == v).unwrap_or(0) as u8
}

pub fn ring_control(ui: &mut egui::Ui, store: &Store) {
    let mut now: String = store.get_or("rings", "auto".to_string());
    let shown = RING_MODES.iter().find(|m| m.0 == now).unwrap_or(&RING_MODES[0]).1;
    ui.horizontal(|ui| {
        ui.label("Rings round ships and buildings");
        egui::ComboBox::from_id_salt("rings").selected_text(shown).show_ui(ui, |ui| {
            for (id, name) in RING_MODES {
                ui.selectable_value(&mut now, id.to_string(), name);
            }
        });
    });
    if now != store.get_or("rings", "auto".to_string()) {
        store.set("rings", &now);
    }
}

// ---------------------------------------------------------------- the look of the menus (the browser game's)
const INK: Color32 = Color32::from_rgb(230, 237, 247);
const DIM: Color32 = Color32::from_rgb(135, 148, 171);
const LINE: Color32 = Color32::from_rgb(39, 50, 71);
const LINE2: Color32 = Color32::from_rgb(59, 74, 102);
const CYAN: Color32 = Color32::from_rgb(63, 208, 240);
const AMBER: Color32 = Color32::from_rgb(240, 168, 58);
const PAD_X: f32 = 30.0;
const PAD_Y: f32 = 22.0;

/// the heading typeface: Bahnschrift where the machine has it
pub fn head(size: f32) -> egui::FontId {
    egui::FontId::new(size, egui::FontFamily::Name("head".into()))
}

/// text with room between the letters, as the headings of the browser version have; returns its width
pub fn spaced(painter: &egui::Painter, at: egui::Pos2, text: &str, font: egui::FontId, color: Color32, spacing: f32) -> f32 {
    let row = painter.layout_no_wrap("M".into(), font.clone(), color).size().y;
    let mut x = at.x;
    for ch in text.chars() {
        let g = painter.layout_no_wrap(ch.to_string(), font.clone(), color);
        let w = g.size().x;
        painter.galley(egui::pos2(x, at.y - row / 2.0), g, color);
        x += w + spacing;
    }
    x - at.x - spacing
}
/// the same, a little heavier
fn spaced_bold(painter: &egui::Painter, at: egui::Pos2, text: &str, font: egui::FontId, color: Color32, spacing: f32) -> f32 {
    spaced(painter, at + egui::vec2(0.6, 0.0), text, font.clone(), color, spacing);
    spaced(painter, at, text, font, color, spacing)
}

/// the soft dark wash behind a menu screen, so the battle behind it can still be seen
pub fn backdrop(ctx: &egui::Context) {
    let r = ctx.content_rect();
    egui::Area::new(egui::Id::new("menu-backdrop")).order(egui::Order::Background).fixed_pos(r.min).interactable(false).show(ctx, |ui| {
        let shade = |a: f32| Color32::from_rgba_unmultiplied(3, 5, 10, (255.0 * a) as u8);
        let mut mesh = egui::Mesh::default();
        for (k, a) in [(0.0, 0.85), (0.55, 0.45), (1.0, 0.7)] {
            let x = r.left() + r.width() * k;
            mesh.colored_vertex(egui::pos2(x, r.top()), shade(a));
            mesh.colored_vertex(egui::pos2(x, r.bottom()), shade(a));
        }
        for i in 0..2u32 {
            let o = i * 2;
            mesh.add_triangle(o, o + 1, o + 2);
            mesh.add_triangle(o + 1, o + 3, o + 2);
        }
        ui.painter().add(egui::Shape::mesh(mesh));
    });
}

/// a centred panel holding one screen
pub fn panel(ctx: &egui::Context, id: &str, width: f32, add: impl FnOnce(&mut egui::Ui)) {
    backdrop(ctx);
    let area = ctx.content_rect();
    let frame = egui::Frame::new()
        .fill(Color32::from_rgba_unmultiplied(10, 13, 20, 240))
        .stroke(egui::Stroke::new(1.0, LINE))
        .inner_margin(egui::Margin::symmetric(PAD_X as i8, PAD_Y as i8))
        .shadow(egui::Shadow { offset: [0, 6], blur: 24, spread: 0, color: Color32::from_black_alpha(128) });
    egui::Window::new(id)
        .id(egui::Id::new(("screen", id)))
        .title_bar(false)
        .resizable(false)
        .collapsible(false)
        .frame(frame)
        .default_height(area.height() - 32.0)
        .anchor(Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let width = width.min(area.width() - 48.0);
            ui.set_min_width(width);
            ui.set_max_width(width);
            egui::ScrollArea::vertical().max_height(area.height() - 48.0).min_scrolled_height(area.height() - 48.0).show(ui, |ui| {
                ui.set_min_width(width - 16.0);
                add(ui);
            });
        });
}

/// the heading across the top of a panel: an amber bar, a warm wash fading to the right, spaced capitals
pub fn title(ui: &mut egui::Ui, text: &str) {
    let width = ui.available_width();
    let (rect, _) = ui.allocate_exact_size(egui::vec2(width, 44.0), egui::Sense::hover());
    // it runs out to the edges of the panel, past the margin
    let full = egui::Rect::from_min_max(egui::pos2(rect.left() - PAD_X, rect.top() - PAD_Y), egui::pos2(rect.right() + PAD_X, rect.bottom()));
    // the panel's margin is outside the area a screen may draw in, so allow it for the heading
    let kept = ui.clip_rect();
    ui.set_clip_rect(full.expand(2.0));
    let painter = ui.painter().clone();
    let wash = |a: f32| Color32::from_rgba_unmultiplied(240, 168, 58, (255.0 * a) as u8);
    let mut mesh = egui::Mesh::default();
    let to = full.left() + full.width() * 0.7;
    mesh.colored_vertex(full.left_top(), wash(0.16));
    mesh.colored_vertex(full.left_bottom(), wash(0.16));
    mesh.colored_vertex(egui::pos2(to, full.top()), Color32::TRANSPARENT);
    mesh.colored_vertex(egui::pos2(to, full.bottom()), Color32::TRANSPARENT);
    mesh.add_triangle(0, 1, 2);
    mesh.add_triangle(1, 3, 2);
    painter.add(egui::Shape::mesh(mesh));
    painter.rect_filled(egui::Rect::from_min_size(full.left_top(), egui::vec2(full.width(), 2.0)), 0.0, LINE2);
    painter.line_segment([full.left_bottom(), full.right_bottom()], egui::Stroke::new(1.0, LINE));
    painter.rect_filled(egui::Rect::from_min_size(full.left_top() + egui::vec2(0.0, 2.0), egui::vec2(4.0, full.height() - 2.0)), 0.0, AMBER);
    spaced_bold(&painter, egui::pos2(rect.left() + 2.0, full.center().y + 1.0), &text.to_uppercase(), head(22.0), INK, 3.4);
    ui.set_clip_rect(kept);
    ui.add_space(12.0);
}

/// a small heading inside a screen
pub fn section(ui: &mut egui::Ui, text: &str) {
    ui.add_space(8.0);
    let (rect, _) = ui.allocate_exact_size(egui::vec2(ui.available_width(), 16.0), egui::Sense::hover());
    spaced_bold(ui.painter(), rect.left_center(), &text.to_uppercase(), head(12.0), CYAN, 2.2);
    ui.add_space(3.0);
}

/// a front-page entry: cut corners, an accent down the left that turns amber, and a small line of explanation
pub fn entry(ui: &mut egui::Ui, name: &str, note: &str, height: f32) -> bool {
    let (rect, response) = ui.allocate_exact_size(egui::vec2(ui.available_width(), height), egui::Sense::click());
    let hot = ui.ctx().animate_bool_with_time(response.id, response.hovered(), 0.12);
    let (l, t, r, b) = (rect.left(), rect.top(), rect.right(), rect.bottom());
    let cut = 9.0;
    let mix = |a: Color32, c: Color32| Color32::from_rgb((a.r() as f32 + (c.r() as f32 - a.r() as f32) * hot) as u8, (a.g() as f32 + (c.g() as f32 - a.g() as f32) * hot) as u8, (a.b() as f32 + (c.b() as f32 - a.b() as f32) * hot) as u8);
    let outline = vec![egui::pos2(l + cut, t), egui::pos2(r, t), egui::pos2(r, b - cut), egui::pos2(r - cut, b), egui::pos2(l, b), egui::pos2(l, t + cut)];
    let painter = ui.painter();
    painter.add(egui::Shape::convex_polygon(outline, mix(Color32::from_rgb(29, 37, 55), Color32::from_rgb(39, 50, 74)), egui::Stroke::new(1.0, LINE2)));
    painter.rect_filled(egui::Rect::from_min_max(egui::pos2(l, t + cut), egui::pos2(l + 3.0, b)), 0.0, mix(LINE2, AMBER));
    let x = l + 16.0 + 6.0 * hot;
    spaced_bold(painter, egui::pos2(x, t + 15.0), &name.to_uppercase(), head(16.0), INK, 1.9);
    painter.text(egui::pos2(x, t + 33.0), Align2::LEFT_CENTER, note, egui::FontId::proportional(12.0), DIM);
    response.clicked()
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
        let height = ctx.content_rect().height();
        // a short window gets a tighter column, so every entry stays on screen
        let tight = height < 800.0;
        let frame = egui::Frame::new()
            .fill(Color32::from_rgba_unmultiplied(10, 13, 20, 244))
            .stroke(egui::Stroke::new(1.0, LINE))
            .inner_margin(egui::Margin::symmetric(34, if tight { 10 } else { 22 }))
            .shadow(egui::Shadow { offset: [10, 0], blur: 40, spread: 0, color: Color32::from_black_alpha(150) });
        egui::Area::new(egui::Id::new("main-menu")).fixed_pos(egui::pos2(0.0, 0.0)).show(ctx, |ui| {
            frame.show(ui, |ui| {
                ui.set_width(332.0);
                ui.set_height(height - if tight { 20.0 } else { 44.0 });
                egui::ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                    let big = if tight { 36.0 } else { 50.0 };
                    ui.add_space(if tight { 0.0 } else { height * 0.04 });
                    for (word, color) in [("STARFALL", INK), ("REACH", AMBER)] {
                        let (rect, _) = ui.allocate_exact_size(egui::vec2(ui.available_width(), big * 1.12), egui::Sense::hover());
                        spaced_bold(ui.painter(), egui::pos2(rect.left(), rect.center().y), word, head(big), color, big * 0.14);
                    }
                    ui.add_space(8.0);
                    ui.label(RichText::new("Command a fleet, build a base and hold the objectives your faction needs.").size(12.5).color(DIM));
                    ui.add_space(if tight { 6.0 } else { height * 0.04 });
                    let tall = if tight { 42.0 } else { 47.0 };
                    ui.spacing_mut().item_spacing.y = 6.0;
                    if entry(ui, "Tutorial", if done { "Play it again" } else { "Start here" }, tall) {
                        actions.push(AppAction::Start { setup: Box::new(crate::tutorial::setup(&self.data)), after: Screen::Main });
                    }
                    for (name, note, to) in [
                        ("Skirmish", "Build a base against the computer", Screen::Skirmish),
                        ("Fleet battle", "Two fleets, no building", Screen::Fleet),
                        ("Multiplayer", "Up to eight players", Screen::Online),
                        ("Galaxy conquest", "Take the sector system by system", Screen::Conquest),
                        ("Editors", "Ships, weapons, maps and galaxies", Screen::Editors),
                        ("Settings", "Graphics, sound and balance", Screen::Settings),
                        ("Updates", "Get the newest version", Screen::Update),
                    ] {
                        if entry(ui, name, note, tall) {
                            *screen = to;
                            self.warning.clear();
                        }
                    }
                    if entry(ui, "Exit", "Close the game", tall) {
                        actions.push(AppAction::Exit);
                    }
                    ui.add_space(10.0);
                    ui.label(RichText::new("Works offline. Only online multiplayer and updates use a connection.").small().color(DIM));
                });
            });
        });
    }

    /// what each side brings to a fleet battle, and how far its ships are upgraded
    fn fleet_builder(&self, ui: &mut egui::Ui, d: &mut Draft) {
        const TIERS: [&str; 4] = ["None", "Tier I", "Tier II", "Tier III"];
        sort_bar(ui, &self.store, "fleet", "Order ships by");
        ui.horizontal(|ui| {
            ui.label("Starting upgrades");
            egui::ComboBox::from_id_salt("tier").selected_text(TIERS[d.tier.min(3) as usize]).show_ui(ui, |ui| {
                for (i, name) in TIERS.iter().enumerate() {
                    ui.selectable_value(&mut d.tier, i as u32, *name);
                }
            });
        });
        let cap = d.cap;
        let custom = crate::editors::clean_custom(&self.data, &self.store.get("custom").unwrap_or_default());
        for (i, slot) in d.slots.iter_mut().enumerate() {
            if slot.control == "closed" || slot.control == "open" {
                continue;
            }
            let data = &self.data;
            // every ship this player could bring: the faction's, the sub-faction's and your own designs
            let faction = &data.factions[&slot.faction];
            let mut ids = faction.units.clone();
            ids.push(faction.subs[&data.sub_key(&slot.faction, &slot.sub)].unit.clone());
            let mut own: Vec<String> = custom.ships.iter().filter(|(_, u)| u.faction == slot.faction).map(|(id, _)| id.clone()).collect();
            own.sort_unstable();
            ids.extend(own);
            let limit = |u: &crate::data::Unit| {
                let per = if u.role == "capital" { Some(80.0) } else { u.per };
                per.filter(|p| *p != 0.0).map_or(u32::MAX, |p| ((f64::from(cap) / p).floor() as u32).max(1))
            };
            let mut left = cap;
            // (id, name, note, squads, ships, most ships, ships per squad)
            let rows: Vec<(String, String, String, u32, u32, u32, u32)> = ids
                .iter()
                .filter_map(|id| custom.ships.get(id).or_else(|| data.ships.get(id)).map(|u| (id, u)))
                .map(|(id, u)| {
                    let squad = (u.squad as u32).max(1);
                    let squads = slot.fleet.get(id).copied().unwrap_or(0);
                    let ships = squads.saturating_mul(squad).min(limit(u)).min(left);
                    left -= ships;
                    (id.clone(), u.name.clone(), format!("{squad} per squad"), squads, ships, limit(u), squad)
                })
                .collect();
            let total = cap - left;
            // the counts above run in the order of the roster; only what is shown is put in the player's order
            let price = |id: &String| custom.ships.get(id).or_else(|| data.ships.get(id)).and_then(|u| u.cost.as_ref()).map_or(0.0, |c| c.alloy);
            let mut rows = rows;
            match sort_mode(&self.store, "fleet") {
                "name" => rows.sort_by_key(|r| r.1.to_lowercase()),
                "cost" => rows.sort_by(|a, b| price(&b.0).partial_cmp(&price(&a.0)).unwrap_or(std::cmp::Ordering::Equal)),
                _ => {}
            }
            let color = &PLAYER_COLORS[slot.color.min(7)];
            let who = if slot.control == "human" { "Your fleet".to_string() } else { format!("{} fleet", color.name) };
            let note = if slot.fleet.is_empty() { "standard mix".to_string() } else if total > 0 { format!("your own mix, {total} of {cap} ships") } else { "empty: the standard mix will be used".to_string() };
            egui::CollapsingHeader::new(RichText::new(format!("{who}  ·  {note}")).color(color32(color.css))).id_salt(("fleet", i)).show(ui, |ui| {
                if slot.fleet.is_empty() {
                    if ui.button("Choose the ships").clicked() {
                        // start from the standard mix, so it only needs adjusting
                        let share = [0.46, 0.18, 0.2, 0.13];
                        slot.fleet.insert(ids[4].clone(), ((f64::from(cap) / 110.0).round() as u32).max(1));
                        for k in 0..4 {
                            let squad = data.ships[&ids[k]].squad;
                            slot.fleet.insert(ids[k].clone(), ((f64::from(cap) * share[k] / squad).round() as u32).max(1));
                        }
                        if cap >= 100 {
                            slot.fleet.insert(ids[5].clone(), 1);
                        }
                    }
                    return;
                }
                egui::Grid::new(("fleet-rows", i)).num_columns(5).spacing([8.0, 3.0]).show(ui, |ui| {
                    for (id, name, note, squads, ships, most, _) in &rows {
                        ui.label(format!("{name}  ({note})"));
                        if ui.add_enabled(*squads > 0, egui::Button::new(" - ")).clicked() {
                            slot.fleet.insert(id.clone(), squads - 1);
                        }
                        ui.strong(format!("{squads}"));
                        let room = total < cap && !(*squads > 0 && ships >= most);
                        if ui.add_enabled(room, egui::Button::new(" + ")).clicked() {
                            slot.fleet.insert(id.clone(), squads + 1);
                        }
                        ui.label(RichText::new(format!("{ships} ships")).weak());
                        ui.end_row();
                    }
                });
                ui.horizontal(|ui| {
                    if ui.button("Use the standard mix").clicked() {
                        slot.fleet.clear();
                    }
                    if ui.button("Empty").clicked() {
                        for (id, ..) in &rows {
                            slot.fleet.insert(id.clone(), 0);
                        }
                    }
                });
            });
        }
    }

    /// the table of player places; returns true if something changed
    pub fn slot_table(&self, ui: &mut egui::Ui, d: &mut Draft, online: bool, handicap: bool) -> bool {
        let data = self.data.clone();
        let mut changed = false;
        let teams = d.slots.len();
        let mut swap: Vec<(usize, bool, usize)> = Vec::new();
        egui::Grid::new("slots").num_columns(if handicap { 8 } else { 7 }).spacing([10.0, 5.0]).show(ui, |ui| {
            for (i, s) in d.slots.iter_mut().enumerate() {
                let color = &PLAYER_COLORS[s.color.min(7)];
                egui::ComboBox::from_id_salt(("color", i)).selected_text(RichText::new(format!("■ {}", color.name)).color(color32(color.css))).width(96.0).show_ui(ui, |ui| {
                    for (k, c) in PLAYER_COLORS.iter().enumerate() {
                        if ui.selectable_label(s.color == k, RichText::new(format!("■ {}", c.name)).color(color32(c.css))).clicked() {
                            swap.push((i, true, k));
                        }
                    }
                });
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
                egui::ComboBox::from_id_salt(("place", i)).selected_text(format!("Start {}", s.place.unwrap_or(i) + 1)).width(76.0).show_ui(ui, |ui| {
                    for k in 0..teams {
                        if ui.selectable_label(s.place.unwrap_or(i) == k, format!("Start {}", k + 1)).on_hover_text("Where on the map this player starts").clicked() {
                            swap.push((i, false, k));
                        }
                    }
                });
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
                if handicap {
                    if s.bonus <= 0.0 {
                        s.bonus = 100.0;
                    }
                    egui::ComboBox::from_id_salt(("bonus", i)).selected_text(format!("{}% resources", s.bonus)).width(110.0).show_ui(ui, |ui| {
                        for v in BONUSES {
                            changed |= ui.selectable_value(&mut s.bonus, v, format!("{v}%")).changed();
                        }
                    }).response.on_hover_text("Handicap: scales this player's starting resources and income");
                }
                ui.end_row();
            }
        });
        // colours and start spots are never shared: choosing one that is taken swaps with whoever has it
        for (i, is_color, v) in swap {
            changed = true;
            if is_color {
                if let Some(o) = d.slots.iter().position(|s| s.color == v) {
                    d.slots[o].color = d.slots[i].color;
                }
                d.slots[i].color = v;
            } else {
                let mine = d.slots[i].place.unwrap_or(i);
                if let Some(o) = (0..teams).find(|&o| o != i && d.slots[o].place.unwrap_or(o) == v) {
                    d.slots[o].place = Some(mine);
                }
                d.slots[i].place = Some(v);
            }
        }
        self.start_chart(ui, d);
        changed
    }

    /// a small chart of where each player starts
    pub fn start_chart(&self, ui: &mut egui::Ui, d: &Draft) {
        let maps = all_maps(&self.data, &self.store);
        let Some(map) = maps.get(&d.map) else { return };
        let (rect, _) = ui.allocate_exact_size(egui::vec2(150.0, 150.0), egui::Sense::hover());
        let paint = ui.painter_at(rect);
        paint.rect(rect, 6.0, Color32::from_rgb(13, 20, 36), egui::Stroke::new(1.0, Color32::from_rgb(39, 50, 71)), egui::StrokeKind::Inside);
        for (i, s) in d.slots.iter().enumerate() {
            let Some(at) = map.starts.get(s.place.unwrap_or(i)) else { continue };
            if s.control == "closed" {
                continue;
            }
            let c = rect.center() + egui::vec2((at.x / map.size) as f32, (at.z / map.size) as f32) * 66.0;
            paint.circle(c, 8.0, color32(PLAYER_COLORS[s.color.min(7)].css), egui::Stroke::new(1.0, Color32::from_rgb(11, 16, 32)));
            paint.text(c, egui::Align2::CENTER_CENTER, format!("{}", i + 1), egui::FontId::proportional(11.0), Color32::from_rgb(11, 16, 32));
        }
    }

    /// starting resources, speeds and so on
    pub fn rules_panel(&self, ui: &mut egui::Ui, d: &mut Draft) {
        let standard = Rules { bonus: Vec::new(), ..Rules::default() };
        let changed = serde_json::to_string(&d.rules).ok() != serde_json::to_string(&standard).ok();
        egui::CollapsingHeader::new(RichText::new(format!("Match rules  ·  {}", if changed { "changed" } else { "standard" })).strong()).id_salt("rules").default_open(true).show(ui, |ui| {
            egui::Grid::new("rules-grid").num_columns(4).spacing([14.0, 5.0]).show(ui, |ui| {
                for (n, (label, field, choices, unit)) in RULE_ROWS.iter().enumerate() {
                    let show = |v: f64| match *unit {
                        "tier" => ["None", "Tier I", "Tier II", "Tier III"][(v as usize).min(3)].to_string(),
                        "toggle" => if v >= 1.0 { "On" } else { "Off" }.to_string(),
                        _ => format!("{v}{unit}"),
                    };
                    let value = field(&mut d.rules);
                    ui.label(*label);
                    egui::ComboBox::from_id_salt(("rule", n)).selected_text(show(*value)).show_ui(ui, |ui| {
                        for &c in *choices {
                            ui.selectable_value(value, c, show(c));
                        }
                    });
                    if n % 2 == 1 {
                        ui.end_row();
                    }
                }
            });
            if ui.add_enabled(changed, egui::Button::new("Standard rules")).clicked() {
                d.rules = standard;
            }
        });
    }

    pub fn map_and_cap(&self, ui: &mut egui::Ui, d: &mut Draft, maps: &IndexMap<String, Map>) -> Option<String> {
        let mut new_map = None;
        ui.horizontal(|ui| {
            ui.label("Map");
            let mode = sort_mode(&self.store, "pickmaps");
            let rows = arrange(&self.store, "pickmaps", maps.iter().map(|(id, m)| SortRow { item: id, name: m.name.clone(), key: match mode { "players" => m.starts.len() as f64, "size" => m.size, _ => 0.0 }, text: String::new() }).collect());
            egui::ComboBox::from_id_salt("map").selected_text(maps.get(&d.map).map_or("", |m| &m.name)).show_ui(ui, |ui| {
                for row in &rows {
                    let id = row.item;
                    if ui.selectable_label(d.map == *id, &row.name).clicked() {
                        new_map = Some(id.clone());
                    }
                }
            });
            sort_bar(ui, &self.store, "pickmaps", "Order maps by");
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
            self.slot_table(ui, &mut d, false, !fleet);
            ui.add_space(8.0);
            if !fleet {
                self.rules_panel(ui, &mut d);
                ui.add_space(8.0);
            }
            if fleet {
                self.fleet_builder(ui, &mut d);
                ui.add_space(8.0);
            }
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
            section(ui, "Mouse");
            mouse_controls(ui, &self.store);
            ring_control(ui, &self.store);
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

    pub fn pause(&mut self, ctx: &egui::Context, online: bool, volumes: &mut crate::sound::Volumes, playing: &str, actions: &mut Vec<AppAction>) {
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
            section(ui, "Mouse");
            mouse_controls(ui, &self.store);
            ring_control(ui, &self.store);
            ui.horizontal(|ui| {
                ui.label(RichText::new(format!("Now playing: {playing}")).small().weak());
                if ui.button("Next track").clicked() {
                    actions.push(AppAction::NextTrack);
                }
            });
        });
    }
}
