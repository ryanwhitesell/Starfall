//! The window, input and frame loop (port of main.js and the event wiring of input.js).
use crate::data::Data;
use crate::dmath::{wrap_angle, Rng};
use crate::editors::Editors;
use crate::fx::Fx;
use crate::game::Match;
use crate::hud::{self, BUILD_MENU, UNIT_KEYS};
use crate::menu::{self, AppAction, Menu, Screen};
use crate::update::Updater;
use crate::net::{NetEvent, OnlineForm, Session};
use crate::render::{Gpu, Renderer};
use crate::scene::{self, Camera, ModelCache, Scenery, Seen, View};
use crate::sim::{Action, Mode, OrderKind, PlayerSetup, Setup, DT};
use crate::sound::{Listener, Sound};
use crate::store::Store;
use crate::tutorial::Tutorial;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use std::sync::Arc;
use std::time::Instant;
use winit::application::ApplicationHandler;
use winit::event::{ElementState, MouseButton, MouseScrollDelta, TouchPhase, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop};
use winit::keyboard::{KeyCode, PhysicalKey};
use winit::window::{CursorIcon, Window, WindowId};

struct Finger {
    pos: (f64, f64),
    start: (f64, f64),
    moved: bool,
}

#[derive(Default)]
struct Pointer {
    pos: (f64, f64),
    /// the mouse is over the window, which has the keyboard
    inside: bool,
    /// left-button drag that may become a selection box
    drag: Option<(f64, f64)>,
    rotating: Option<(f64, f64)>,
    /// middle-drag in an editor preview
    panning: Option<(f64, f64)>,
    last_click: (f64, f64, f64),
    last_tap: (f64, f64, f64),
    fingers: HashMap<u64, Finger>,
    pinch: Option<(f64, f64, f64, f64)>, // distance, angle, midpoint
}

struct Shell {
    window: Arc<Window>,
    gpu: Gpu,
    renderer: Renderer,
    egui: egui::Context,
    egui_input: egui_winit::State,
    /// where the command windows are and how they look
    layout: hud::HudLayout,
    layout_saved: hud::HudLayout,
    mouse: menu::MouseSettings,
    egui_paint: egui_wgpu::Renderer,
    data: Rc<Data>,
    menu: Menu,
    editors: Editors,
    updater: Updater,
    /// frame, simulation and scene-building milliseconds, for STARFALL_BENCH
    times: Vec<[f64; 3]>,
    sound: Sound,
    fx: Fx,
    cam: Camera,
    view: View,
    scenery: Scenery,
    models: ModelCache,
    seen: Vec<Seen>,
    game: Match,
    tutorial: Option<Tutorial>,
    net: Option<Session>,
    online: OnlineForm,
    focus_chat: bool,
    screen: Screen,
    after: Screen,
    quality: usize,
    keys: HashSet<KeyCode>,
    mods: winit::keyboard::ModifiersState,
    pointer: Pointer,
    touch: bool,
    show_help: bool,
    seen_help: bool,
    last_group: (usize, f64),
    started: Instant,
    last: Instant,
    fps: f64,
    slow_for: f64,
    resolution: f32,
    rand: Rng,
    exit: bool,
    /// capture a picture of the window to this file, then quit (for testing)
    shot: Option<(String, u32)>,
    frames: u32,
    /// drive the controls from a script and report what happened
    scripted: bool,
}

/// a battle that plays itself behind the menu
fn menu_setup(data: &Data, rand: &mut Rng) -> Setup {
    let factions: Vec<&String> = data.factions.keys().collect();
    let a = (rand.next() * 3.0) as usize % 3;
    let b = (a + 1 + (rand.next() * 2.0) as usize) % 3;
    let mut map = data.maps["duel"].clone();
    map.env = ["azure", "ringed", "ember", "void"][(rand.next() * 4.0) as usize % 4].into();
    let players = [a, b]
        .iter()
        .enumerate()
        .map(|(i, &f)| {
            let faction = factions[f].clone();
            let sub = data.factions[&faction].subs.keys().nth((rand.next() * 3.0) as usize % 3).unwrap().clone();
            PlayerSetup { faction, sub, team: i as i32, color: i, level: "normal".into(), control: "ai".into(), name: String::new(), fleet: Default::default() }
        })
        .collect();
    Setup { mode: Mode::Fleet, map, seed: Some((rand.next() * 1e6).floor()), cap: 100.0, fleet_size: 60.0, custom: Default::default(), rules: Default::default(), balance: Default::default(), tier: 0.0, players, tutorial: false }
}

impl Shell {
    fn new(event_loop: &ActiveEventLoop, options: &Options) -> Result<Shell, String> {
        let attributes = Window::default_attributes().with_title("Starfall Reach").with_inner_size(winit::dpi::LogicalSize::new(options.size.0, options.size.1)).with_min_inner_size(winit::dpi::LogicalSize::new(800.0, 520.0));
        let window = Arc::new(event_loop.create_window(attributes).map_err(|e| format!("cannot open a window: {e}"))?);
        let mut gpu = Gpu::new(window.clone())?;
        let data = Rc::new(Data::load());
        let store = Store::open();
        let quality: usize = store.get_or("quality", 2usize).min(2);
        let size = window.inner_size();
        gpu.resize(size.width, size.height);
        let egui = egui::Context::default();
        style(&egui);
        let egui_input = egui_winit::State::new(egui.clone(), egui::ViewportId::ROOT, &*window, Some(window.scale_factor() as f32), None, Some(8192));
        let egui_paint = egui_wgpu::Renderer::new(&gpu.device, gpu.config.format, egui_wgpu::RendererOptions::default());
        let mut renderer = Renderer::new(&gpu, quality);
        scene::load_meshes(&mut renderer, &data);
        let mut fx = Fx::new();
        fx.ring_mode = menu::ring_mode(&store);
        fx.set_quality(&renderer);
        let mut rand = Rng::new(Instant::now().elapsed().as_nanos() as f64 + std::process::id() as f64);
        let game = Match::new(data.clone(), menu_setup(&data, &mut rand), Some(0), false);
        let seen_help = store.get_or("seen-help", false);
        let sound = Sound::new(&store);
        let layout = store.get::<hud::HudLayout>("hudLayout").unwrap_or_else(|| hud::HudLayout { scale: store.get_or("menuSize", 1.0f32), ..Default::default() });
        let mut shell = Shell {
            menu: Menu { data: data.clone(), store: store.clone(), drafts: [None, None], warning: String::new() },
            editors: Editors::new(data.clone(), store.clone()),
            updater: Updater::new(),
            times: Vec::new(),
            window,
            gpu,
            renderer,
            egui,
            egui_input,
            mouse: store.get_or("mouse", menu::MouseSettings::default()),
            layout: layout.clone(),
            layout_saved: layout,
            egui_paint,
            data,
            sound,
            fx,
            cam: Camera::new(),
            view: View::default(),
            scenery: Scenery::default(),
            models: ModelCache::default(),
            seen: Vec::new(),
            game,
            tutorial: None,
            net: None,
            online: OnlineForm::default(),
            focus_chat: false,
            screen: Screen::Main,
            after: Screen::Main,
            quality,
            keys: HashSet::new(),
            mods: Default::default(),
            pointer: Pointer::default(),
            touch: false,
            show_help: false,
            seen_help,
            last_group: (0, 0.0),
            started: Instant::now(),
            last: Instant::now(),
            fps: 60.0,
            slow_for: 0.0,
            resolution: 1.0,
            rand,
            exit: false,
            shot: options.shot.clone(),
            frames: 0,
            scripted: false,
        };
        shell.arrive();
        shell.menu_camera();
        if let Some(demo) = &options.demo {
            shell.demo(demo);
        }
        Ok(shell)
    }

    /// prepare the scene for whatever match is current
    fn arrive(&mut self) {
        self.fx.clear();
        self.models.clear();
        // ships designed in the builder need their own meshes
        for (id, unit) in &self.game.sim.setup.custom.ships {
            if let Some(design) = &unit.design {
                for (detail, suffix) in [(true, ""), (false, ":far")] {
                    let mesh = crate::editors::custom_model(design, unit.radius, detail);
                    self.renderer.add_mesh(&format!("{id}{suffix}"), &mesh.data, mesh.engines);
                }
            }
        }
        self.scenery = scene::make_scenery(&self.game.sim, &self.renderer);
        self.renderer.set_environment(&self.game.sim.setup.map.env);
        self.seen.clear();
        self.keys.clear();
        self.pointer.drag = None;
    }
    fn menu_camera(&mut self) {
        (self.cam.x, self.cam.z, self.cam.dist, self.cam.want_dist) = (0.0, 0.0, 150.0, 150.0);
        (self.cam.yaw, self.cam.pitch, self.cam.shift) = (-std::f64::consts::PI / 2.0, 0.55, 0.0);
    }
    fn menu_battle(&mut self) {
        self.game = Match::new(self.data.clone(), menu_setup(&self.data, &mut self.rand), Some(0), false);
        self.arrive();
        self.menu_camera();
    }

    pub fn start_match(&mut self, setup: Setup, after: Screen) {
        let tutorial = setup.tutorial;
        self.after = after;
        self.game = Match::new(self.data.clone(), setup, None, true);
        self.arrive();
        self.editors.on_start(&mut self.game);
        self.game.aim_camera(&mut self.cam);
        self.screen = Screen::None;
        self.show_help = !self.seen_help && after != Screen::Online;
        self.seen_help = true;
        self.menu.store.set("seen-help", &true);
        self.tutorial = tutorial.then(|| Tutorial::start(&mut self.game, &self.cam));
        if tutorial {
            self.show_help = false;
        }
    }

    fn start_online(&mut self, setup: Setup, me: usize) {
        self.start_match(setup, Screen::Online);
        self.game.me = me;
        self.game.online = true;
        self.game.aim_camera(&mut self.cam);
        if let Some(net) = &mut self.net {
            net.loaded();
        }
    }

    fn leave(&mut self) {
        self.net = None;
        self.tutorial = None;
        self.editors.abandon_battle();
        let after = self.after;
        self.after = Screen::Main;
        self.menu_battle();
        self.screen = after;
    }

    fn toggle_pause(&mut self) {
        if !self.game.started {
            return;
        }
        if self.screen == Screen::Pause {
            self.screen = Screen::None;
            self.game.paused = false;
        } else {
            if !self.game.online {
                self.game.paused = true;
            }
            self.screen = Screen::Pause;
        }
    }

    fn act(&mut self, action: AppAction) {
        match action {
            AppAction::Start { setup, after } => self.start_match(*setup, after),
            AppAction::StartOnline { setup, me } => self.start_online(*setup, me),
            AppAction::Restart => {
                let mut setup = self.game.sim.setup.clone();
                setup.seed = Some((self.rand.next() * 1e9).floor());
                let after = self.after;
                self.start_match(setup, after);
            }
            AppAction::Leave => self.leave(),
            AppAction::Resume => self.toggle_pause(),
            AppAction::Pause => self.toggle_pause(),
            AppAction::MenuSize(step) => self.layout.scale = (self.layout.scale + 0.1 * step as f32).clamp(0.6, 1.8),
            AppAction::SetQuality(q) => {
                self.quality = q;
                self.menu.store.set("quality", &q);
                self.renderer = Renderer::new(&self.gpu, q);
                scene::load_meshes(&mut self.renderer, &self.data);
                self.fx.set_quality(&self.renderer);
                self.resolution = 1.0;
                self.arrive();
            }
            AppAction::NextTrack => self.sound.skip(),
            AppAction::Exit => self.exit = true,
        }
    }

    /// open a particular view straight away (used to check the program)
    fn demo(&mut self, name: &str) {
        match name {
            "war" | "tutorial" => {
                let setup = if name == "tutorial" {
                    crate::tutorial::setup(&self.data)
                } else {
                    let d = menu::draft(&self.data, &self.menu.store, "demo");
                    menu::make_setup(&self.data, &self.menu.store, &d, Mode::War)
                };
                self.start_match(setup, Screen::Main);
                // let the battle develop before the picture is taken
                for _ in 0..30 * 20 {
                    self.game.sim.step(&[]);
                }
            }
            "fleet" => {
                let d = menu::draft(&self.data, &self.menu.store, "demo");
                let setup = menu::make_setup(&self.data, &self.menu.store, &d, Mode::Fleet);
                self.start_match(setup, Screen::Main);
                self.game.sim.players[self.game.me].control = "ai".into();
                for _ in 0..30 * 9 {
                    self.game.sim.step(&[]);
                }
                (self.cam.x, self.cam.z, self.cam.want_dist, self.cam.dist) = (0.0, 0.0, 240.0, 240.0);
            }
            "stress" => {
                let mut d = menu::draft(&self.data, &self.menu.store, "demo");
                d.map = "maelstrom".into();
                d.cap = 500;
                d.slots = menu::default_slots(&self.data, &self.data.maps["maelstrom"], &[]);
                for s in &mut d.slots {
                    s.control = "ai".into();
                }
                let setup = menu::make_setup(&self.data, &self.menu.store, &d, Mode::Fleet);
                self.start_match(setup, Screen::Main);
                (self.cam.x, self.cam.z, self.cam.want_dist, self.cam.dist) = (0.0, 0.0, 900.0, 900.0);
                self.show_help = false;
                // STRESS_AT=seconds starts the measurement with the fleets already fighting
                let at: f64 = std::env::var("STRESS_AT").ok().and_then(|s| s.parse().ok()).unwrap_or(0.0);
                for _ in 0..(at / DT) as usize {
                    self.game.sim.step(&[]);
                }
                if let Some(d) = std::env::var("STRESS_DIST").ok().and_then(|s| s.parse().ok()) {
                    (self.cam.want_dist, self.cam.dist) = (d, d);
                }
            }
            "input" => {
                let d = menu::draft(&self.data, &self.menu.store, "demo");
                let setup = menu::make_setup(&self.data, &self.menu.store, &d, Mode::War);
                self.start_match(setup, Screen::Main);
                self.scripted = true;
            }
            // a lineup of models under game lighting: GALLERY=small|large|special|base
            "gallery" => {
                let which = std::env::var("GALLERY").unwrap_or_else(|_| "small".into());
                let players = ["concord", "dominion", "corsairs"].iter().enumerate()
                    .map(|(i, f)| crate::sim::PlayerSetup { faction: (*f).into(), sub: String::new(), team: 0, color: i, level: "normal".into(), control: "none".into(), name: String::new(), fleet: Default::default() })
                    .collect();
                let mut map = self.data.maps["duel"].clone();
                map.nodes.clear();
                map.objectives.clear();
                map.starts = vec![crate::data::Point { x: -900.0, z: 0.0 }, crate::data::Point { x: 900.0, z: 0.0 }, crate::data::Point { x: 0.0, z: 900.0 }];
                // GALLERY=custom shows one ship of every builder hull, with the other parts spread among them
                let mut custom = crate::sim::Custom::default();
                let designs = [("needle", "swept", "lance", "dorsal"), ("blade", "forward", "ram", "twin"), ("slab", "delta", "cannons", "keel"), ("hexframe", "ring", "trident", "crown"), ("saucer", "spikes", "none", "none"),
                    ("dagger", "talons", "none", "twin"), ("hammerhead", "scythe", "cannons", "crown"), ("manta", "bat", "mandibles", "dorsal"), ("catamaran", "sails", "trident", "none"), ("reaper", "scythe", "none", "keel")];
                for (i, (hull, wings, prow, fins)) in designs.iter().enumerate() {
                    let design = crate::data::Design { hull: (*hull).into(), wings: (*wings).into(), prow: (*prow).into(), fins: (*fins).into(), spikes: (i % 4) as u32, plates: ((i + 2) % 4) as u32, turrets: (i % 3) as u32, engines: 1 + (i % 6) as u32, ..Default::default() };
                    let spec = crate::editors::ShipSpec { name: (*hull).into(), faction: ["concord", "dominion", "corsairs"][i % 3].into(), role: "gunship".into(), design, ..Default::default() };
                    let id = format!("s_gal{i:02}");
                    let mut ship = crate::editors::make_ship(&self.data, &spec, &Default::default());
                    ship.model = id.clone();
                    custom.ships.insert(id, ship);
                }
                let setup = Setup { mode: Mode::Range, map, seed: Some(7.0), cap: 500.0, fleet_size: 0.0, custom, rules: Default::default(), balance: Default::default(), tier: 0.0, players, tutorial: false };
                self.start_match(setup, Screen::Main);
                self.game.started = false;
                self.game.paused = true;
                self.screen = Screen::None;
                let (ids, cols, gx, gz, dist): (&[&[&str]; 3], usize, f64, f64, f64) = match which.as_str() {
                    "large" => (&[&["resolve", "dawnbringer", "warden"], &["ossuary", "throne", "cantor"], &["marauder", "leviathan", "magpie"]], 3, 62.0, 40.0, 150.0),
                    "special" => (&[&["mender", "lancer"], &["rotwing", "eraser"], &["ripper", "wraith"]], 2, 30.0, 22.0, 76.0),
                    "base" => (&[&["nexus", "shipyard", "drydock", "bastion", "lab"], &["nexus", "shipyard", "drydock", "bastion", "lab"], &["nexus", "shipyard", "drydock", "bastion", "lab"]], 5, 62.0, 66.0, 300.0),
                    "custom" => (&[&["s_gal00", "s_gal03", "s_gal06", "s_gal09"], &["s_gal01", "s_gal04", "s_gal07"], &["s_gal02", "s_gal05", "s_gal08"]], 4, 14.0, 12.0, 44.0),
                    _ => (&[&["sparrow", "halberd", "sentinel"], &["needle", "maw", "thorn"], &["jackal", "cutlass", "brawler"]], 3, 15.0, 11.5, 38.0),
                };
                for (p, row) in ids.iter().enumerate() {
                    for (i, id) in row.iter().enumerate() {
                        let ty = self.game.sim.type_of[*id];
                        let x = (i as f64 - (cols as f64 - 1.0) / 2.0) * gx;
                        let z = (p as f64 - 1.0) * gz;
                        let squad = self.game.sim.add_squad(p, ty, x, z, 0.62, 1.0, false);
                        for id in self.game.sim.squads[&squad].members.clone() {
                            if let Some(&n) = self.game.sim.index.get(&id) {
                                let ship = &mut self.game.sim.ships[n];
                                ship.y = 0.0;
                                ship.progress = 1.0;
                            }
                        }
                    }
                }
                (self.cam.x, self.cam.z, self.cam.want_dist, self.cam.dist) = (0.0, 0.0, dist, dist);
                (self.cam.yaw, self.cam.pitch) = (-std::f64::consts::FRAC_PI_2, 0.9);
            }
            "skirmish" => self.screen = Screen::Skirmish,
            "settings" => self.screen = Screen::Settings,
            "conquest" => self.screen = Screen::Conquest,
            "weapons" => self.screen = Screen::Weapons,
            "ships" => self.screen = Screen::Ships,
            "maps" => self.screen = Screen::Maps,
            "galaxy" => self.screen = Screen::Galaxy,
            // host a lobby straight away, to check the addresses shown
            "host" => {
                self.screen = Screen::Online;
                self.net = Session::host(&self.data, &self.menu, "Host", crate::net::PORT).ok();
            }
            "online" => self.screen = Screen::Online,
            "update" => self.screen = Screen::Update,
            _ => {}
        }
    }

    // ------------------------------------------------------------ input
    fn zoom(&mut self, factor: f64) {
        self.cam.want_dist = (self.cam.want_dist * factor).clamp(28.0, self.game.sim.size * 1.7);
    }
    /// slide the view so the point under the finger stays under it
    fn drag_pan(&mut self, from: (f64, f64), to: (f64, f64)) {
        if let (Some(a), Some(b)) = (self.view.ground_at(from.0, from.1), self.view.ground_at(to.0, to.1)) {
            self.cam.x += (a.0 - b.0).clamp(-80.0, 80.0);
            self.cam.z += (a.1 - b.1).clamp(-80.0, 80.0);
        }
    }
    /// a tap on a touch screen means whatever makes most sense there
    fn tap(&mut self, x: f64, y: f64) {
        let now = self.game.now;
        if self.game.click_target(&self.view, x, y, false) {
            return;
        }
        if self.game.attack_armed {
            self.game.attack_armed = false;
            return self.game.order_at(&self.view, &self.seen, true, x, y, true);
        }
        let own = self.game.ship_at(&self.view, &self.seen, true, x, y, |i| self.game.sim.ships[i].p == self.game.me);
        let last = self.pointer.last_tap;
        let double = now - last.0 < 0.32 && (x - last.1).hypot(y - last.2) < 30.0;
        self.pointer.last_tap = (now, x, y);
        match own {
            Some(i) if double => self.game.select_same_type(&self.seen, i),
            Some(i) => {
                let id = self.game.sim.ships[i].id;
                self.game.select(&[id], false);
            }
            None if !self.game.selected.is_empty() => self.game.order_at(&self.view, &self.seen, true, x, y, false),
            None => {
                let foe = self.game.ship_at(&self.view, &self.seen, true, x, y, |i| self.game.hostile(i));
                self.game.inspect = foe.map(|i| self.game.sim.ships[i].id);
            }
        }
    }

    fn playing(&self) -> bool {
        self.game.started && self.screen == Screen::None
    }

    fn mouse_button(&mut self, button: MouseButton, down: bool) {
        let (x, y) = self.pointer.pos;
        if !down {
            if button == MouseButton::Middle {
                self.pointer.rotating = None;
            }
            // the button that selects: the left, or the right when the buttons are swapped
            let selecting = if self.mouse.scheme == "swapped" { MouseButton::Right } else { MouseButton::Left };
            if button != selecting {
                return;
            }
            let Some((ax, ay)) = self.pointer.drag.take() else { return };
            let add = self.mods.shift_key();
            if (x - ax).hypot(y - ay) < 6.0 {
                let own = self.game.ship_at(&self.view, &self.seen, self.touch, x, y, |i| self.game.sim.ships[i].p == self.game.me);
                let now = self.game.now;
                let last = self.pointer.last_click;
                let double = now - last.0 < 0.3 && (x - last.1).hypot(y - last.2) < 8.0;
                self.pointer.last_click = (now, x, y);
                match own {
                    Some(i) if double => self.game.select_same_type(&self.seen, i),
                    Some(i) => {
                        let id = self.game.sim.ships[i].id;
                        self.game.select(&[id], add);
                    }
                    // one button: a click that lands on the ground or an enemy orders what is selected
                    None if self.mouse.scheme == "smart" && !add && !self.game.selected.is_empty() => {
                        self.game.order_at(&self.view, &self.seen, self.touch, x, y, false);
                    }
                    // clicking an enemy looks at it (its health shows) and keeps what you have selected
                    None => {
                        let foe = self.game.ship_at(&self.view, &self.seen, self.touch, x, y, |i| self.game.hostile(i));
                        self.game.inspect = foe.map(|i| self.game.sim.ships[i].id);
                        if foe.is_none() && !add {
                            self.game.selected.clear();
                        }
                    }
                }
                return;
            }
            self.game.select_box(&self.view, (ax, ay), (x, y), add);
            return;
        }
        if !self.playing() {
            return;
        }
        match button {
            MouseButton::Middle => self.pointer.rotating = Some((x, y)),
            MouseButton::Left => {
                if self.game.click_target(&self.view, x, y, self.mods.shift_key()) {
                    return;
                }
                if self.game.attack_armed {
                    self.game.attack_armed = false;
                    self.game.order_at(&self.view, &self.seen, self.touch, x, y, true);
                    return;
                }
                if self.mouse.scheme == "swapped" {
                    self.game.order_at(&self.view, &self.seen, self.touch, x, y, false);
                } else {
                    self.pointer.drag = Some((x, y));
                }
            }
            MouseButton::Right => {
                if self.game.targeting() {
                    self.game.cancel_targeting();
                    return;
                }
                self.game.attack_armed = false;
                if self.mouse.scheme == "swapped" {
                    self.pointer.drag = Some((x, y));
                } else {
                    self.game.order_at(&self.view, &self.seen, self.touch, x, y, false);
                }
            }
            _ => {}
        }
    }

    fn touch_event(&mut self, id: u64, phase: TouchPhase, pos: (f64, f64), consumed: bool) {
        self.touch = true;
        match phase {
            TouchPhase::Started => {
                if consumed || !self.playing() {
                    return;
                }
                self.pointer.fingers.insert(id, Finger { pos, start: pos, moved: false });
                if self.pointer.fingers.len() == 2 {
                    self.pointer.pinch = Some(self.pinch());
                    self.pointer.drag = None;
                } else if self.game.box_mode {
                    self.pointer.drag = Some(pos);
                    self.pointer.pos = pos;
                }
            }
            TouchPhase::Moved => {
                let Some(f) = self.pointer.fingers.get_mut(&id) else { return };
                let previous = f.pos;
                f.pos = pos;
                if (pos.0 - f.start.0).hypot(pos.1 - f.start.1) > 12.0 {
                    f.moved = true;
                }
                let moved = f.moved;
                if self.pointer.drag.is_some() {
                    self.pointer.pos = pos;
                }
                if self.pointer.fingers.len() == 2 {
                    if let Some(old) = self.pointer.pinch {
                        let new = self.pinch();
                        if new.0 > 20.0 {
                            self.zoom(old.0 / new.0);
                        }
                        self.cam.yaw -= wrap_angle(new.1 - old.1);
                        self.drag_pan((old.2, old.3), (new.2, new.3));
                        self.pointer.pinch = Some(new);
                        for f in self.pointer.fingers.values_mut() {
                            f.moved = true;
                        }
                    }
                } else if self.pointer.fingers.len() == 1 && moved && self.pointer.drag.is_none() {
                    self.drag_pan(previous, pos);
                }
            }
            TouchPhase::Ended | TouchPhase::Cancelled => {
                let Some(f) = self.pointer.fingers.remove(&id) else { return };
                if self.pointer.fingers.len() < 2 {
                    self.pointer.pinch = None;
                }
                if let Some(a) = self.pointer.drag.take() {
                    if f.moved {
                        self.game.select_box(&self.view, a, pos, false);
                        self.game.box_mode = false;
                        return;
                    }
                }
                if !f.moved && self.pointer.fingers.is_empty() && phase == TouchPhase::Ended {
                    self.tap(pos.0, pos.1);
                }
            }
        }
    }
    fn pinch(&self) -> (f64, f64, f64, f64) {
        let mut fingers: Vec<(u64, (f64, f64))> = self.pointer.fingers.iter().map(|(&id, f)| (id, f.pos)).collect();
        fingers.sort_by_key(|f| f.0);
        let (a, b) = (fingers[0].1, fingers[1].1);
        ((a.0 - b.0).hypot(a.1 - b.1), (b.1 - a.1).atan2(b.0 - a.0), (a.0 + b.0) / 2.0, (a.1 + b.1) / 2.0)
    }

    fn key(&mut self, code: KeyCode, repeat: bool) {
        if code == KeyCode::F11 && !repeat {
            let full = self.window.fullscreen().is_some();
            self.window.set_fullscreen(if full { None } else { Some(winit::window::Fullscreen::Borderless(None)) });
            return;
        }
        if code == KeyCode::Escape && self.screen == Screen::Pause && !repeat {
            return self.toggle_pause();
        }
        if !self.playing() || self.mods.control_key() || self.mods.alt_key() {
            return;
        }
        self.keys.insert(code);
        if repeat {
            return;
        }
        let digit = match code {
            KeyCode::Digit1 => 1,
            KeyCode::Digit2 => 2,
            KeyCode::Digit3 => 3,
            KeyCode::Digit4 => 4,
            KeyCode::Digit5 => 5,
            KeyCode::Digit6 => 6,
            KeyCode::Digit7 => 7,
            KeyCode::Digit8 => 8,
            KeyCode::Digit9 => 9,
            _ => 0,
        };
        if digit > 0 {
            if self.mods.shift_key() {
                self.game.groups[digit] = self.game.selected.iter().copied().collect();
            } else if !self.game.groups[digit].is_empty() {
                let ids: Vec<u32> = self.game.groups[digit].iter().copied().filter(|id| self.game.sim.index.contains_key(id)).collect();
                self.game.select(&ids, false);
                // pressed twice quickly: go there
                if self.last_group.0 == digit && self.game.now - self.last_group.1 < 0.4 {
                    self.game.centre_on_selection(&mut self.cam);
                }
                self.last_group = (digit, self.game.now);
            }
            return;
        }
        match code {
            KeyCode::Enter if self.game.online => self.focus_chat = true,
            KeyCode::Space => {
                if !self.game.online {
                    self.game.paused = !self.game.paused;
                }
            }
            _ if self.base_key(code) => {}
            KeyCode::KeyF if !self.game.selected.is_empty() => self.game.attack_armed = true,
            KeyCode::Backquote if !self.game.selected.is_empty() => self.game.order(OrderKind::Idle, 0.0, 0.0, 0),
            KeyCode::Escape => {
                if !self.game.close_panels() {
                    if self.game.inspect.is_some() {
                        self.game.inspect = None;
                    } else if !self.game.selected.is_empty() || self.game.attack_armed {
                        self.game.attack_armed = false;
                        self.game.selected.clear();
                    } else {
                        self.toggle_pause();
                    }
                }
            }
            KeyCode::KeyZ => self.game.select_army(),
            KeyCode::Quote => self.game.toggle_repair(),
            KeyCode::Home => self.game.centre_on_selection(&mut self.cam),
            KeyCode::Tab => {
                if let Some((x, z)) = self.game.alert_at {
                    self.cam.x = x;
                    self.cam.z = z;
                }
            }
            KeyCode::KeyT if !self.game.online => {
                self.game.speed = match self.game.speed {
                    s if s == 1.0 => 2.0,
                    s if s == 2.0 => 4.0,
                    s if s == 4.0 => 0.5,
                    _ => 1.0,
                }
            }
            KeyCode::Slash => self.show_help = !self.show_help,
            _ => {}
        }
    }

    /// true if the key belonged to base building
    fn base_key(&mut self, code: KeyCode) -> bool {
        if !self.game.sim.war {
            return false;
        }
        let yard = self.game.selected_yard();
        if let Some(yard) = yard {
            if let Some(slot) = UNIT_KEYS.iter().position(|k| k.0 == code) {
                if let Some(&ty) = self.game.yard_units(yard).get(slot) {
                    let id = self.game.sim.ships[yard].id;
                    let unit = self.game.sim.base[ty].id.clone();
                    self.game.issue(Action::Produce { id, unit });
                }
                return true;
            }
        }
        match code {
            KeyCode::Delete | KeyCode::Backspace => {
                if let Some(site) = self.game.selected_site() {
                    let id = self.game.sim.ships[site].id;
                    self.game.issue(Action::Cancel { id });
                } else if let Some(yard) = yard.filter(|&y| self.game.sim.ships[y].queue.as_ref().is_some_and(|q| !q.is_empty())) {
                    let id = self.game.sim.ships[yard].id;
                    self.game.issue(Action::Unqueue { id });
                } else if self.game.sell_list().1 > 0 {
                    self.game.sell_selected();
                } else if let Some(yard) = yard {
                    let id = self.game.sim.ships[yard].id;
                    self.game.issue(Action::Unqueue { id });
                }
                true
            }
            KeyCode::KeyU => {
                self.game.research_open = !self.game.research_open;
                self.game.cancel_targeting();
                true
            }
            KeyCode::Digit0 => {
                if let Some(&(ty, _)) = self.game.sim.players[self.game.me].reserve.first() {
                    self.game.start_warp(self.game.warping.unwrap_or(ty));
                }
                true
            }
            KeyCode::KeyR => {
                self.game.toggle_cast();
                true
            }
            KeyCode::KeyY => {
                if self.game.sim.players[self.game.me].has.flags & crate::tech::flag::STRIKE != 0 {
                    self.game.toggle_aim();
                }
                true
            }
            _ => match BUILD_MENU.iter().find(|b| b.1 == code) {
                Some(item) => {
                    let ty = self.game.sim.type_of[item.0];
                    self.game.start_placing(ty);
                    true
                }
                None => false,
            },
        }
    }

    fn pan_keys(&mut self, dt: f64) {
        let held = |k: KeyCode| self.keys.contains(&k);
        let (mut mx, mut mz) = (0.0, 0.0);
        if held(KeyCode::KeyW) || held(KeyCode::ArrowUp) {
            mz += 1.0;
        }
        if held(KeyCode::KeyS) || held(KeyCode::ArrowDown) {
            mz -= 1.0;
        }
        if held(KeyCode::KeyD) || held(KeyCode::ArrowRight) {
            mx += 1.0;
        }
        if held(KeyCode::KeyA) || held(KeyCode::ArrowLeft) {
            mx -= 1.0;
        }
        if held(KeyCode::KeyQ) {
            self.cam.yaw -= dt * 1.4;
        }
        if held(KeyCode::KeyE) {
            self.cam.yaw += dt * 1.4;
        }
        // at the edge of the screen the view slides that way, if that is how the player likes it
        if self.mouse.edge && self.pointer.inside && !self.egui.is_pointer_over_egui() {
            let size = self.window.inner_size();
            let scale = self.window.scale_factor() * f64::from(self.egui.zoom_factor());
            let (w, h) = (size.width as f64 / scale, size.height as f64 / scale);
            let (x, y) = self.pointer.pos;
            if x < 6.0 {
                mx -= 1.0;
            } else if x > w - 6.0 {
                mx += 1.0;
            }
            if y < 4.0 {
                mz += 1.0;
            } else if y > h - 6.0 {
                mz -= 1.0;
            }
        }
        let pan = self.cam.dist * 0.9 * dt;
        let (s, c) = self.cam.yaw.sin_cos();
        self.cam.x += (c * mz - s * mx) * pan;
        self.cam.z += (s * mz + c * mx) * pan;
    }

    /// press the same buttons a player would, and check what they did
    fn script(&mut self) {
        let drag = |s: &mut Shell, a: (f64, f64), b: (f64, f64)| {
            s.pointer.pos = a;
            s.mouse_button(MouseButton::Left, true);
            s.pointer.pos = b;
            s.mouse_button(MouseButton::Left, false);
        };
        let report = |ok: bool, what: &str| println!("{} {what}", if ok { "ok  " } else { "FAIL" });
        let (w, h) = (self.view.w, self.view.h);
        match self.frames {
            30 => {
                drag(self, (2.0, 2.0), (w - 2.0, h - 2.0));
                report(self.game.selected.len() >= 8, "dragging a box selects the fighters");
                self.pointer.pos = (w / 2.0 + 200.0, h / 2.0 - 100.0);
                self.mouse_button(MouseButton::Right, true);
            }
            40 => report(self.game.selected.iter().any(|&id| self.game.sim.get(id).is_some_and(|i| self.game.sim.ships[i].order.kind == OrderKind::Move)), "right click sends them there"),
            41 => {
                self.key(KeyCode::Backquote, false);
                self.keys.clear();
            }
            50 => {
                report(self.game.selected.iter().all(|&id| self.game.sim.get(id).is_some_and(|i| self.game.sim.ships[i].order.kind == OrderKind::Idle)), "` stops them");
                self.mods = winit::keyboard::ModifiersState::SHIFT;
                self.key(KeyCode::Digit2, false);
                self.mods = Default::default();
                self.key(KeyCode::Escape, false);
                report(self.game.selected.is_empty(), "Escape deselects");
                self.key(KeyCode::Digit2, false);
                report(self.game.selected.len() >= 8, "a saved group can be recalled");
                self.key(KeyCode::Escape, false);
                self.key(KeyCode::KeyZ, false);
                report(self.game.selected.len() >= 8, "Z selects the army");
                for k in [KeyCode::KeyW, KeyCode::KeyA, KeyCode::KeyS, KeyCode::KeyD] {
                    let before = (self.cam.x, self.cam.z);
                    self.keys.insert(k);
                    self.pan_keys(0.1);
                    self.keys.remove(&k);
                    report((self.cam.x, self.cam.z) != before, &format!("{k:?} moves the view with ships selected"));
                    (self.cam.x, self.cam.z) = before;
                }
                self.key(KeyCode::KeyF, false);
                self.keys.clear();
                report(self.game.attack_armed, "F arms attack-move");
                self.key(KeyCode::Escape, false);
                self.key(KeyCode::KeyG, false);
                report(self.game.placing.is_some(), "G starts placing a Shipyard");
                // try spots around the base until the placement is legal
                let at = self.game.sim.setup.map.starts[self.game.me];
                let ty = self.game.placing.unwrap_or(0);
                let spot = (0..64).map(|k| (at.x + (45.0 + (k / 16) as f64 * 14.0) * (k as f64 * 0.4).cos(), at.z + (45.0 + (k / 16) as f64 * 14.0) * (k as f64 * 0.4).sin())).find(|&(x, z)| self.game.sim.placement(self.game.me, ty, x, z).ok);
                if let Some(p) = spot.and_then(|(x, z)| self.view.project(x, 0.0, z)) {
                    self.pointer.pos = (p.x, p.y);
                    self.mouse_button(MouseButton::Left, true);
                    self.mouse_button(MouseButton::Left, false);
                }
            }
            60 => {
                let yard = self.game.sim.type_of["shipyard"];
                report(self.game.sim.ships.iter().any(|s| s.p == self.game.me && s.ty == yard), "clicking places the Shipyard");
                let before = self.cam.want_dist;
                self.zoom(0.5);
                report(self.cam.want_dist < before, "the wheel zooms");
                self.key(KeyCode::Space, false);
                report(self.game.paused, "Space pauses");
                self.key(KeyCode::Space, false);
                self.key(KeyCode::KeyU, false);
                report(self.game.research_open, "U opens research");
                self.key(KeyCode::Escape, false);
                report(!self.game.research_open, "Escape closes research");
                self.key(KeyCode::Escape, false);
                report(self.screen == Screen::Pause, "Escape opens the pause menu");
                self.key(KeyCode::Escape, false);
                report(self.screen == Screen::None, "Escape closes it again");
                // a finished large ship waiting in hyperspace
                    let me = self.game.me;
                    let ty = self.game.sim.players[me].roster[4];
                    self.game.sim.players[me].reserve.push((ty, 1.0));
                    self.game.sim.players[me].queued += 1.0;
                    self.key(KeyCode::Digit0, false);
                    self.keys.clear();
                    report(self.game.warping == Some(ty), "0 chooses a waiting ship");
                    self.pointer.pos = (w / 2.0, h / 2.0 - 120.0);
                    self.mouse_button(MouseButton::Left, true);
                    self.mouse_button(MouseButton::Left, false);
                    report(self.game.warping.is_none() && !self.game.commands.is_empty(), "clicking orders the warp");
            }
            2500 => {
                let me = self.game.me;
                let ty = self.game.sim.players[me].roster[4];
                report(self.game.sim.ships.iter().any(|s| s.p == me && s.ty == ty && s.alive), "the ship drops out of light speed");
                self.exit = true;
            }
            _ => {}
        }
    }

    // ------------------------------------------------------------ the frame
    fn step(&mut self, real: f64) {
        let t0 = Instant::now();
        let mut steps = 0;
        if self.game.online {
            let Some(mut net) = self.net.take() else { return };
            for cmd in std::mem::take(&mut self.game.outbox) {
                net.issue(cmd);
            }
            net.advance(real, |commands, want_hash| {
                self.game.sim.step(commands);
                self.after_step();
                if want_hash {
                    self.game.sim.hash()
                } else {
                    0
                }
            });
            self.game.accumulator = net.phase() * DT;
            self.net = Some(net);
        } else if !self.game.paused {
            let most = 0.25 * f64::max(1.0, self.game.speed);
            self.game.accumulator = (self.game.accumulator + real * self.game.speed).min(most);
            // never spend so long catching up that the screen stops updating
            while self.game.accumulator >= DT && steps < 12 {
                let commands = std::mem::take(&mut self.game.commands);
                self.game.sim.step(&commands);
                self.after_step();
                self.game.accumulator -= DT;
                steps += 1;
                if t0.elapsed().as_secs_f64() > 0.04 {
                    self.game.accumulator = 0.0;
                    break;
                }
            }
        }
    }
    /// effects, sound and messages for one step of the simulation
    fn after_step(&mut self) {
        self.fx.handle(&self.game.sim.events, &self.game.looks);
        let listener = Listener { cam_x: self.cam.x, cam_z: self.cam.z, cam_dist: self.cam.dist, started: self.game.started, me: self.game.me, view: &self.view };
        self.sound.events(&self.game.sim.events, &listener);
        if self.game.started {
            let names: Vec<String> = self.game.sim.setup.players.iter().map(|p| p.name.clone()).collect();
            self.game.notice(&|p| names[p].clone());
        }
    }

    fn frame(&mut self) {
        let now = Instant::now();
        let real = now.duration_since(self.last).as_secs_f64().min(0.1);
        self.last = now;
        let time = now.duration_since(self.started).as_secs_f64();
        self.game.now = time;
        if real > 0.0 {
            self.fps += (1.0 / real - self.fps) * 0.05;
        }
        let size = self.window.inner_size();
        if size.width < 8 || size.height < 8 {
            return;
        }
        self.gpu.resize(size.width, size.height);
        // menus grow and shrink with the window; everything on screen is measured in the same units
        let system = self.window.scale_factor();
        self.egui.set_zoom_factor(ui_zoom(size.width as f64 / system, size.height as f64 / system));
        let scale = system * f64::from(self.egui.zoom_factor());
        let window = (size.width as f64 / scale, size.height as f64 / scale);

        // weak devices trade resolution for frame rate
        self.slow_for = if self.fps < 42.0 { self.slow_for + real } else if self.fps > 56.0 { self.slow_for.min(0.0) - real } else { 0.0 };
        if self.slow_for > 3.0 && self.resolution > 0.5 {
            self.resolution -= 0.1;
            self.slow_for = 0.0;
        }
        if self.slow_for < -12.0 && self.resolution < 1.0 {
            self.resolution += 0.1;
            self.slow_for = 0.0;
        }

        self.sound.update(time, real, self.game.started);
        if let Some(mut net) = self.net.take() {
            let events = net.poll(&self.data, &self.menu);
            self.net = Some(net);
            for event in events {
                let NetEvent::Start { setup, me } = event;
                self.start_online(*setup, me);
            }
        }
        let stepping = Instant::now();
        self.step(real);
        let stepped = stepping.elapsed().as_secs_f64() * 1000.0;
        if self.game.started {
            if self.screen == Screen::None {
                self.pan_keys(real);
            }
        } else if self.editors.previewing() {
            self.editors.update_preview(&self.game, &mut self.cam, self.screen, real);
        } else {
            self.cam.yaw += real * 0.02;
            if self.game.sim.winner != -1 || self.game.sim.time > 90.0 {
                self.menu_battle();
            }
        }
        if let Some(mut t) = self.tutorial.take() {
            if t.update(&mut self.game, &self.cam) {
                self.sound.result(true);
                if t.index >= crate::tutorial::STEPS {
                    self.menu.store.set("tutorial-done", &true);
                }
            }
            self.tutorial = Some(t);
        }
        let map_size = self.game.sim.size;
        // the view is centred above the bar only while the windows sit docked along the bottom
        self.cam.lift = if self.game.started && self.layout.docked() { f64::from(self.layout.scale * (hud::BAR + hud::HEAD)) / window.1.max(1.0) } else { 0.0 };
        scene::update_camera(&mut self.cam, &mut self.view, &mut self.renderer, &mut self.fx, map_size, window, real, time);
        let alpha = if self.game.paused { 1.0 } else { (self.game.accumulator / DT).clamp(0.0, 1.0) };
        let mark = self.tutorial.as_ref().and_then(|t| t.mark(&self.game));
        let mut stage = scene::Stage {
            sim: &mut self.game.sim,
            looks: &self.game.looks,
            selected: &self.game.selected,
            inspect: self.game.inspect,
            markers: &mut self.game.markers,
            dodges: &mut self.game.dodges,
            me: self.game.me,
            started: self.game.started,
            paused: self.game.paused,
            speed: self.game.speed,
            placing: self.game.placing,
            aiming: self.game.aiming,
            warping: self.game.warping,
            mouse: self.pointer.pos,
            tutorial_mark: mark,
        };
        let building = Instant::now();
        scene::build(&mut stage, &self.scenery, &mut self.models, &mut self.seen, &self.view, self.cam.dist, &mut self.renderer, &mut self.fx, alpha, real, time);
        self.times.push([real * 1000.0, stepped, building.elapsed().as_secs_f64() * 1000.0]);
        if self.times.len() > 600 {
            self.times.remove(0);
        }

        // interface
        let mut raw = self.egui_input.take_egui_input(&self.window);
        // in a match Tab means "go to the attack"; egui would use it to move between buttons, and then hold on to the keyboard
        if self.screen == Screen::None {
            raw.events.retain(|e| !matches!(e, egui::Event::Key { key: egui::Key::Tab, .. }));
        }
        let ctx = self.egui.clone();
        let mut actions = Vec::new();
        if let Some(won) = self.game.started.then(|| self.game.check_end()).flatten() {
            self.editors.battle_over(won);
            self.sound.result(won);
        }
        let output = ctx.run_ui(raw, |ui| {
            let ctx = ui.ctx().clone();
            if self.game.started {
                let input = hud::HudInput {
                    view: &self.view,
                    seen: &self.seen,
                    touch: self.touch,
                    drag: self.pointer.drag.map(|a| (a, self.pointer.pos)),
                    fps: self.fps,
                    ping: self.net.as_ref().filter(|_| self.game.online).map(|n| n.ping),
                    waiting: self.game.online && self.net.as_ref().is_some_and(|n| n.waiting),
                    show_help: self.show_help,
                    show_fps: self.menu.store.get_or("fps", true),
                    menu_size: self.layout.scale,
                };
                hud::draw(&ctx, &mut self.game, &mut self.cam, &input, &mut self.layout, &mut actions);
                if let Some(net) = self.net.as_mut().filter(|_| self.game.online) {
                    net.chat_overlay(&ctx, std::mem::take(&mut self.focus_chat));
                }
                if let Some(mut t) = self.tutorial.take() {
                    if t.panel(&ctx, &mut self.game, &mut self.cam, self.touch) {
                        self.tutorial = Some(t);
                    }
                }
            }
            let mut screen = self.screen;
            match screen {
                Screen::None => {}
                Screen::Main => self.menu.main(&ctx, &mut screen, &mut actions),
                Screen::Skirmish => self.menu.setup(&ctx, false, &mut screen, &mut actions),
                Screen::Fleet => self.menu.setup(&ctx, true, &mut screen, &mut actions),
                Screen::Settings => self.menu.settings(&ctx, self.quality, &mut self.sound.volumes, &mut screen, &mut actions),
                Screen::Pause => {
                    let playing = self.sound.now_playing();
                    self.menu.pause(&ctx, self.game.online, &mut self.sound.volumes, &playing, &mut actions)
                }
                Screen::Online => crate::net::screen(&ctx, &mut self.net, &mut self.online, &mut self.menu, &mut screen, &mut actions),
                Screen::Conquest => self.editors.conquest(&ctx, &mut screen, &mut actions),
                Screen::Editors => self.editors.index(&ctx, &mut screen),
                Screen::Weapons => self.editors.weapons(&ctx, &mut screen),
                Screen::Ships => self.editors.ships(&ctx, &mut screen),
                Screen::Maps => self.editors.maps(&ctx, &mut screen, &mut actions),
                Screen::Galaxy => self.editors.galaxy(&ctx, &mut screen),
                Screen::Update => self.updater.screen(&ctx, &mut screen, &mut actions),
            }
            self.screen = screen;
            // the mouse settings can change on these screens
            if matches!(self.screen, Screen::Settings | Screen::Pause) {
                self.mouse = self.menu.store.get_or("mouse", menu::MouseSettings::default());
                self.fx.ring_mode = menu::ring_mode(&self.menu.store);
            }
        });
        // the editors' live previews are battles of their own behind the panel
        if !self.game.started {
            if let Some(setup) = self.editors.take_preview() {
                self.game = Match::new(self.data.clone(), setup, Some(0), false);
                self.arrive();
                self.editors.preview_ready(&mut self.game, &mut self.renderer, &mut self.cam);
            } else if self.editors.preview_over(self.screen) {
                self.menu_battle();
            }
        }
        if ctx.egui_is_using_pointer() || ctx.input(|i| i.pointer.any_pressed()) && ctx.is_pointer_over_egui() {
            self.pointer.drag = None;
        }
        if ctx.input(|i| i.pointer.any_click()) && ctx.is_pointer_over_egui() {
            self.sound.click();
        }
        // the windows' places and look are remembered, once the mouse is let go
        if self.layout != self.layout_saved && !ctx.input(|i| i.pointer.primary_down()) {
            self.menu.store.set("hudLayout", &self.layout);
            self.layout_saved = self.layout.clone();
        }
        self.egui_input.handle_platform_output(&self.window, output.platform_output);
        if self.playing() && !ctx.is_pointer_over_egui() {
            let aiming = self.game.attack_armed || self.game.targeting();
            self.window.set_cursor(if aiming { CursorIcon::Crosshair } else { CursorIcon::Default });
        }

        // draw: the battle, then the interface on top
        let paint_jobs = ctx.tessellate(output.shapes, output.pixels_per_point);
        for (id, deltas) in &output.textures_delta.set {
            for delta in deltas {
                self.egui_paint.update_texture(&self.gpu.device, &self.gpu.queue, *id, delta);
            }
        }
        let testing = self.shot.is_some();
        self.frames += 1;
        let capture = self.shot.as_ref().is_some_and(|s| self.frames >= s.1);
        let surface = if testing && capture { None } else { self.gpu.frame() };
        let offscreen = capture.then(|| {
            self.gpu.device.create_texture(&wgpu::TextureDescriptor {
                label: None,
                size: wgpu::Extent3d { width: size.width, height: size.height, depth_or_array_layers: 1 },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: self.gpu.config.format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
                view_formats: &[],
            })
        });
        let target = offscreen.as_ref().or(surface.as_ref().map(|s| &s.texture));
        if let Some(target) = target {
            let view = target.create_view(&Default::default());
            let q = self.renderer.quality;
            let wanted = q.scale * self.resolution;
            let shrink = (q.max_width / size.width as f32).min(1.0).min(wanted);
            let internal = ((size.width as f32 * shrink) as u32, (size.height as f32 * shrink) as u32);
            self.renderer.draw(&view, internal);
            let screen = egui_wgpu::ScreenDescriptor { size_in_pixels: [size.width, size.height], pixels_per_point: output.pixels_per_point };
            let mut encoder = self.gpu.device.create_command_encoder(&Default::default());
            let extra = self.egui_paint.update_buffers(&self.gpu.device, &self.gpu.queue, &mut encoder, &paint_jobs, &screen);
            {
                let pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: None,
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment { view: &view, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Load, store: wgpu::StoreOp::Store } })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                self.egui_paint.render(&mut pass.forget_lifetime(), &paint_jobs, &screen);
            }
            self.gpu.queue.submit(extra.into_iter().chain([encoder.finish()]));
        }
        for id in &output.textures_delta.free {
            self.egui_paint.free_texture(id);
        }
        if let Some(frame) = surface {
            self.window.pre_present_notify();
            self.gpu.queue.present(frame);
        }
        if let (true, Some(texture)) = (capture, &offscreen) {
            if let Some((path, _)) = self.shot.take() {
                save_picture(&self.gpu, texture, &path);
                println!("fps {:.1} units {} instances {} sprites {} triangles {} sound {}", self.fps, self.game.sim.ships.len(), self.renderer.instances, self.renderer.sprites.len() / 12, self.renderer.triangles, self.sound.available());
                if std::env::var_os("STARFALL_BENCH").is_some() {
                    report_times(&self.times);
                }
                self.exit = true;
            }
        }
        for action in actions {
            self.act(action);
        }
        if self.scripted {
            self.script();
        }
    }
}

/// average, and the slow frames that are felt as stutter
fn report_times(times: &[[f64; 3]]) {
    for (i, name) in ["frame", "simulation", "scene"].iter().enumerate() {
        let mut v: Vec<f64> = times.iter().map(|t| t[i]).collect();
        v.sort_by(f64::total_cmp);
        let mean = v.iter().sum::<f64>() / v.len().max(1) as f64;
        println!("{name:>10}: mean {mean:6.2} ms  p50 {:6.2}  p95 {:6.2}  p99 {:6.2}", v[v.len() / 2], v[v.len() * 95 / 100], v[v.len() * 99 / 100]);
    }
}

/// write what was drawn as a PPM picture
fn save_picture(gpu: &Gpu, texture: &wgpu::Texture, path: &str) {
    let (w, h) = (texture.width(), texture.height());
    let stride = (w * 4).div_ceil(256) * 256;
    let buffer = gpu.device.create_buffer(&wgpu::BufferDescriptor { label: None, size: (stride * h) as u64, usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
    let mut enc = gpu.device.create_command_encoder(&Default::default());
    enc.copy_texture_to_buffer(
        texture.as_image_copy(),
        wgpu::TexelCopyBufferInfo { buffer: &buffer, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(stride), rows_per_image: None } },
        wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
    );
    gpu.queue.submit([enc.finish()]);
    buffer.slice(..).map_async(wgpu::MapMode::Read, |_| {});
    let _ = gpu.device.poll(wgpu::PollType::wait_indefinitely());
    let Ok(data) = buffer.slice(..).get_mapped_range() else { return };
    let bgr = matches!(gpu.config.format, wgpu::TextureFormat::Bgra8Unorm);
    let mut out = format!("P6\n{w} {h}\n255\n").into_bytes();
    for y in 0..h {
        let row = &data[(y * stride) as usize..];
        for x in 0..w as usize {
            let p = &row[x * 4..x * 4 + 3];
            if bgr {
                out.extend_from_slice(&[p[2], p[1], p[0]]);
            } else {
                out.extend_from_slice(p);
            }
        }
    }
    let _ = std::fs::write(path, out);
}

/// Segoe UI for text and Bahnschrift for headings, as the browser game uses, where the machine has them
fn install_fonts(ctx: &egui::Context) {
    use egui::{FontData, FontDefinitions, FontFamily};
    let mut fonts = FontDefinitions::default();
    let dir = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into())).join("Fonts");
    let mut load = |name: &str, file: &str| -> bool {
        match std::fs::read(dir.join(file)) {
            Ok(bytes) => {
                fonts.font_data.insert(name.to_string(), std::sync::Arc::new(FontData::from_owned(bytes)));
                true
            }
            Err(_) => false,
        }
    };
    let body = cfg!(windows) && load("segoeui", "segoeui.ttf");
    let heads = cfg!(windows) && load("bahnschrift", "bahnschrift.ttf");
    let mut proportional = fonts.families.get(&FontFamily::Proportional).cloned().unwrap_or_default();
    if body {
        proportional.insert(0, "segoeui".into());
    }
    let mut head = proportional.clone();
    if heads {
        head.insert(0, "bahnschrift".into());
    }
    fonts.families.insert(FontFamily::Proportional, proportional);
    fonts.families.insert(FontFamily::Name("head".into()), head);
    ctx.set_fonts(fonts);
}

fn style(ctx: &egui::Context) {
    use egui::{Color32, Stroke};
    install_fonts(ctx);
    let (line, edge, cyan) = (Color32::from_rgb(39, 50, 71), Color32::from_rgb(59, 74, 102), Color32::from_rgb(63, 208, 240));
    let mut visuals = egui::Visuals::dark();
    visuals.window_fill = Color32::from_rgba_premultiplied(9, 12, 19, 244);
    visuals.panel_fill = visuals.window_fill;
    visuals.window_stroke = Stroke::new(1.0, line);
    visuals.extreme_bg_color = Color32::from_rgb(8, 11, 18);
    visuals.window_corner_radius = 2.into();
    visuals.menu_corner_radius = 2.into();
    for (widget, fill, stroke) in [
        (&mut visuals.widgets.inactive, Color32::from_rgb(29, 37, 55), edge),
        (&mut visuals.widgets.hovered, Color32::from_rgb(39, 50, 74), cyan),
        (&mut visuals.widgets.active, Color32::from_rgb(58, 43, 18), Color32::from_rgb(240, 168, 58)),
        (&mut visuals.widgets.open, Color32::from_rgb(29, 37, 55), cyan),
    ] {
        widget.weak_bg_fill = fill;
        widget.bg_stroke = Stroke::new(1.0, stroke);
        widget.corner_radius = 2.into();
    }
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, line);
    // what is chosen: tabs, ticks and lists
    visuals.selection.bg_fill = Color32::from_rgb(74, 55, 22);
    visuals.selection.stroke = Stroke::new(1.0, Color32::from_rgb(255, 227, 176));
    visuals.override_text_color = Some(Color32::from_rgb(230, 237, 247));
    ctx.set_visuals(visuals);
    // the window sets the size, so Ctrl +/- must not fight it
    ctx.options_mut(|o| o.zoom_with_keyboard = false);
    ctx.all_styles_mut(|s| {
        s.spacing.button_padding = egui::vec2(10.0, 4.0);
        s.interaction.selectable_labels = false;
    });
}

/// how large the interface is drawn for a window of this many logical pixels: 1.0 at 1280x800,
/// smaller windows shrink it (but not past readable) so that nothing is cut off
fn ui_zoom(width: f64, height: f64) -> f32 {
    (width / 1280.0).min(height / 800.0).clamp(0.7, 1.8) as f32
}

pub struct Options {
    pub size: (f64, f64),
    /// open straight into a view
    pub demo: Option<String>,
    /// save a picture after this many frames, then quit
    pub shot: Option<(String, u32)>,
}

struct App {
    options: Options,
    shell: Option<Shell>,
    error: Option<String>,
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.shell.is_some() {
            return;
        }
        match Shell::new(event_loop, &self.options) {
            Ok(shell) => self.shell = Some(shell),
            Err(e) => {
                self.error = Some(e);
                event_loop.exit();
            }
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(s) = &mut self.shell else { return };
        let response = s.egui_input.on_window_event(&s.window, &event);
        let scale = s.window.scale_factor() * f64::from(s.egui.zoom_factor());
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::RedrawRequested => {
                s.frame();
                if s.exit {
                    event_loop.exit();
                }
            }
            WindowEvent::Resized(size) => s.gpu.resize(size.width, size.height),
            WindowEvent::Focused(false) => {
                s.pointer.inside = false;
                s.keys.clear();
                s.pointer.drag = None;
                s.pointer.rotating = None;
                s.pointer.fingers.clear();
                s.pointer.pinch = None;
            }
            WindowEvent::ModifiersChanged(m) => s.mods = m.state(),
            WindowEvent::CursorLeft { .. } => s.pointer.inside = false,
            WindowEvent::CursorMoved { position, .. } => {
                let pos = (position.x / scale, position.y / scale);
                s.pointer.pos = pos;
                s.pointer.inside = true;
                if let Some(from) = s.pointer.rotating {
                    s.cam.yaw += (pos.0 - from.0) * 0.005;
                    s.cam.pitch = (s.cam.pitch + (pos.1 - from.1) * 0.004).clamp(0.3, 1.45);
                    s.pointer.rotating = Some(pos);
                }
                if let Some(from) = s.pointer.panning {
                    s.drag_pan(from, pos);
                    s.pointer.panning = Some(pos);
                }
            }
            WindowEvent::MouseInput { state, button, .. } => {
                let down = state == ElementState::Pressed;
                // presses over the interface belong to the interface; releases always count
                if !down {
                    s.pointer.panning = None;
                    if button == MouseButton::Right {
                        s.pointer.rotating = None;
                    }
                }
                let preview = !s.game.started && s.editors.previewing();
                if !down || !s.egui.is_pointer_over_egui() {
                    if preview && down && matches!(button, MouseButton::Right | MouseButton::Middle) {
                        let at = Some(s.pointer.pos);
                        if button == MouseButton::Right {
                            s.pointer.rotating = at;
                        } else {
                            s.pointer.panning = at;
                        }
                        s.editors.camera_taken();
                    } else {
                        s.mouse_button(button, down);
                    }
                }
            }
            WindowEvent::MouseWheel { delta, .. } => {
                let preview = !s.game.started && s.editors.previewing();
                if (s.playing() || preview) && !s.egui.is_pointer_over_egui() {
                    let y = match delta {
                        MouseScrollDelta::LineDelta(_, y) => -y as f64 * 100.0,
                        MouseScrollDelta::PixelDelta(p) => -p.y,
                    };
                    let factor = (y * 0.0012).exp();
                    if preview {
                        // small ships need to be looked at from closer than the battlefield allows
                        s.cam.want_dist = (s.cam.want_dist * factor).clamp(8.0, 600.0);
                    } else {
                        s.zoom(factor);
                    }
                }
            }
            WindowEvent::Touch(t) => {
                let pos = (t.location.x / scale, t.location.y / scale);
                let over = s.egui.is_pointer_over_egui();
                s.touch_event(t.id, t.phase, pos, over && t.phase == TouchPhase::Started);
            }
            WindowEvent::KeyboardInput { event, .. } => {
                if let PhysicalKey::Code(code) = event.physical_key {
                    if event.state == ElementState::Released {
                        s.keys.remove(&code);
                    } else if !s.egui.egui_wants_keyboard_input() {
                        // Tab would otherwise move between buttons
                        if code == KeyCode::Tab || !response.consumed {
                            s.key(code, event.repeat);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    fn about_to_wait(&mut self, event_loop: &ActiveEventLoop) {
        event_loop.set_control_flow(ControlFlow::Poll);
        if let Some(s) = &self.shell {
            s.window.request_redraw();
        }
    }
}

pub fn run(options: Options) -> Result<(), String> {
    let event_loop = EventLoop::new().map_err(|e| e.to_string())?;
    let mut app = App { options, shell: None, error: None };
    event_loop.run_app(&mut app).map_err(|e| e.to_string())?;
    app.error.map_or(Ok(()), Err)
}
