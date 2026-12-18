//! The dedicated server: `starfall --server`. It hosts online matches with no player and no window,
//! so it can run on a machine of its own. Players join it with the usual Multiplayer screen, by
//! its address. It waits for players, starts the match by itself, runs the turns that everyone
//! plays, and when the match is over (or everyone has left) it opens a fresh lobby.
//!
//! Settings are in `server.json` (written beside the program the first time) and can be overridden
//! on the command line: `--port`, `--name`, `--map`, `--players`, `--cap`, `--bind`.
use crate::data::Data;
use crate::menu::{all_maps, default_slots, make_setup, Draft, Menu};
use crate::net::{self, Session};
use crate::sim::{Mode, Rules, Sim};
use crate::store::Store;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::rc::Rc;
use std::time::{Duration, Instant};

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// what the server calls itself in its messages
    pub name: String,
    /// shown to players when they arrive
    pub welcome: String,
    pub bind: String,
    pub port: u16,
    /// the map's name in the game: duel, rings, crossfire, maelstrom, pit, expanse, ...
    pub map: String,
    /// how many places players can take (never more than the map has)
    pub players: usize,
    /// units each player may have
    pub cap: u32,
    /// "coop": the players are one team against the computer. "ffa": everyone for themselves.
    pub teams: String,
    /// what becomes of places nobody takes: "ai" or "closed"
    pub fill: String,
    /// "easy", "normal" or "hard"
    pub ai_level: String,
    /// the match starts once this many have joined and the countdown ends
    pub min_players: usize,
    /// seconds to wait for more players after the minimum has joined
    pub countdown: f64,
    /// seconds after a match ends before the next lobby opens
    pub reset_after: f64,
    /// where the log is kept
    pub log: String,
    pub rules: Rules,
}

impl Default for Config {
    fn default() -> Config {
        Config {
            name: "Starfall Reach server".into(),
            welcome: "Pick a faction and wait for the others. The match starts by itself.".into(),
            bind: "0.0.0.0".into(),
            port: net::PORT,
            map: "crossfire".into(),
            players: 4,
            cap: 100,
            teams: "coop".into(),
            fill: "ai".into(),
            ai_level: "normal".into(),
            min_players: 1,
            countdown: 30.0,
            reset_after: 20.0,
            log: "server.log".into(),
            rules: Rules::default(),
        }
    }
}

impl Config {
    /// settings from a file (made, with the standard values, if it is not there), then the command line
    pub fn load(args: &[String]) -> Config {
        let value = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
        let path = value("--config").unwrap_or_else(|| "server.json".into());
        let mut config = match std::fs::read_to_string(&path) {
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|e| {
                eprintln!("{path}: {e}; using the standard settings");
                Config::default()
            }),
            Err(_) => {
                let standard = Config::default();
                if let Ok(text) = serde_json::to_string_pretty(&standard) {
                    if std::fs::write(&path, text).is_ok() {
                        println!("Wrote the standard settings to {path}; edit it to change them.");
                    }
                }
                standard
            }
        };
        if let Some(v) = value("--name") {
            config.name = v;
        }
        if let Some(v) = value("--bind") {
            config.bind = v;
        }
        if let Some(v) = value("--map") {
            config.map = v;
        }
        if let Some(v) = value("--port").and_then(|v| v.parse().ok()) {
            config.port = v;
        }
        if let Some(v) = value("--players").and_then(|v| v.parse().ok()) {
            config.players = v;
        }
        if let Some(v) = value("--cap").and_then(|v| v.parse().ok()) {
            config.cap = v;
        }
        config.players = config.players.max(1);
        config.min_players = config.min_players.max(1).min(config.players);
        config.countdown = config.countdown.clamp(0.0, 600.0);
        config.reset_after = config.reset_after.clamp(0.0, 600.0);
        config.cap = config.cap.clamp(20, 500);
        config.rules = Rules { bonus: Vec::new(), ..config.rules.clean() };
        config
    }
}

enum Phase {
    /// waiting for players; `countdown` runs once enough have joined
    Lobby { countdown: Option<f64>, told: f64, joined: usize },
    /// a match is on; `over` counts down once it has been decided
    Playing { over: Option<f64>, empty: f64 },
}

pub struct Server {
    pub config: Config,
    data: Rc<Data>,
    menu: Menu,
    session: Option<Session>,
    phase: Phase,
    pub sim: Option<Sim>,
    /// when to try opening the lobby again, if the port was not free
    retry: f64,
    clock: f64,
    status_at: f64,
    log: Option<std::fs::File>,
    quiet: bool,
    pub matches: u32,
}

impl Server {
    pub fn new(config: Config, data: Rc<Data>, store: Store, quiet: bool) -> Result<Server, String> {
        let menu = Menu { data: data.clone(), store, drafts: [None, None], warning: String::new() };
        let log = (!config.log.is_empty()).then(|| std::fs::OpenOptions::new().create(true).append(true).open(&config.log).ok()).flatten();
        let mut server = Server { config, data, menu, session: None, phase: Phase::Lobby { countdown: None, told: 0.0, joined: 0 }, sim: None, retry: 0.0, clock: 0.0, status_at: 60.0, log, quiet, matches: 0 };
        server.open()?;
        Ok(server)
    }

    fn say(&mut self, text: &str) {
        let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let line = format!("[{:02}:{:02}:{:02}] {text}", secs / 3600 % 24, secs / 60 % 60, secs % 60);
        if !self.quiet {
            println!("{line}");
        }
        if let Some(file) = &mut self.log {
            let _ = writeln!(file, "{line}");
        }
    }

    /// the lobby that every match starts from
    fn lobby(&self) -> Draft {
        let maps = all_maps(&self.data, &self.menu.store);
        let id = if maps.contains_key(&self.config.map) { self.config.map.clone() } else { maps.keys().next().cloned().unwrap_or_else(|| "duel".into()) };
        let map = &maps[&id];
        let mut slots = default_slots(&self.data, map, &[]);
        let humans = self.config.players.min(slots.len());
        // one team of players against the computer only makes sense when there is a computer side
        let coop = self.config.teams != "ffa" && self.config.fill != "closed" && humans < slots.len();
        for (i, s) in slots.iter_mut().enumerate() {
            s.name.clear();
            if i < humans {
                s.control = "open".into();
                s.team = if coop { 0 } else { i as i32 };
            } else {
                if self.config.fill == "closed" {
                    s.control = "closed".into();
                } else {
                    s.control = "ai".into();
                    s.level = self.config.ai_level.clone();
                }
                s.team = if coop { 1 } else { i as i32 };
            }
        }
        Draft { map: id, cap: self.config.cap, slots, tier: 0, rules: self.config.rules.clone() }
    }

    /// open a fresh lobby
    fn open(&mut self) -> Result<(), String> {
        let draft = self.lobby();
        let session = Session::host_dedicated(&self.config.bind, self.config.port, &self.config.name, draft.clone())?;
        let places = draft.slots.iter().filter(|s| s.control == "open").count();
        self.say(&format!("Lobby open on port {}: map {}, {places} places, {} units each.", self.config.port, draft.map, draft.cap));
        self.session = Some(session);
        self.sim = None;
        self.phase = Phase::Lobby { countdown: None, told: 0.0, joined: 0 };
        Ok(())
    }

    /// leave the match behind and open the next lobby, as soon as the port is free
    fn reset(&mut self) {
        self.session = None;
        self.sim = None;
        self.retry = self.clock;
    }

    pub fn session_open(&self) -> bool {
        self.session.is_some()
    }
    pub fn playing(&self) -> bool {
        matches!(self.phase, Phase::Playing { .. })
    }
    /// players waiting in the lobby
    pub fn joined(&self) -> usize {
        self.session.as_ref().map_or(0, Session::joined)
    }

    /// do what is due, given that `real` seconds have passed
    pub fn tick(&mut self, real: f64) {
        self.clock += real;
        if self.session.is_none() {
            if self.clock >= self.retry {
                if let Err(e) = self.open() {
                    self.say(&format!("Cannot open the lobby yet: {e}"));
                    self.retry = self.clock + 2.0;
                }
            }
            return;
        }
        let (data, joined) = (self.data.clone(), self.joined());
        let lines = {
            let session = self.session.as_mut().unwrap();
            let _ = session.poll(&data, &self.menu);
            session.take_log()
        };
        for line in lines {
            self.say(&line);
        }
        if self.clock >= self.status_at {
            self.status_at = self.clock + 300.0;
            let what = match &self.phase {
                Phase::Lobby { .. } => format!("waiting, {joined} joined"),
                Phase::Playing { .. } => format!("a match is on, {joined} playing"),
            };
            self.say(&format!("Status: {what}."));
        }
        if matches!(self.phase, Phase::Lobby { .. }) {
            self.lobby_tick(real, joined);
        } else {
            self.play_tick(real, joined);
        }
    }

    fn lobby_tick(&mut self, real: f64, joined: usize) {
        let places = self.session.as_ref().and_then(Session::lobby_draft).map_or(0, |d| d.slots.iter().filter(|s| s.control == "open" || s.control == "net").count());
        let Phase::Lobby { countdown, told, joined: known } = &mut self.phase else { return };
        let mut said: Vec<String> = Vec::new();
        if joined != *known {
            if joined > *known {
                said.push(format!("{joined} of {places} players are in. {}", self.config.welcome));
            }
            *known = joined;
        }
        // a full lobby does not need to wait for stragglers
        let wait = if joined >= places { self.config.countdown.min(5.0) } else { self.config.countdown };
        match (joined >= self.config.min_players, countdown.as_mut()) {
            (true, None) => {
                *countdown = Some(wait);
                *told = wait + 0.001;
            }
            (true, Some(left)) => *left = left.min(wait) - real,
            (false, Some(_)) => {
                *countdown = None;
                said.push("Waiting for more players; the countdown is off.".into());
            }
            (false, None) => {}
        }
        let mut go = false;
        if let Some(left) = *countdown {
            for mark in [30.0, 20.0, 10.0, 5.0, 3.0, 2.0, 1.0] {
                if left <= mark && *told > mark {
                    said.push(format!("The match starts in {} second{}.", mark as u32, if mark == 1.0 { "" } else { "s" }));
                    *told = mark;
                    break;
                }
            }
            go = left <= 0.0;
        }
        if let Some(session) = self.session.as_mut() {
            for text in &said {
                session.notice(text);
            }
        }
        if go {
            self.begin_match();
        }
    }

    fn begin_match(&mut self) {
        let Some(session) = self.session.as_mut() else { return };
        let Some(mut draft) = session.lobby_draft() else { return };
        // places nobody took are filled or closed, as set
        let coop = self.config.teams != "ffa";
        for (i, s) in draft.slots.iter_mut().enumerate() {
            if s.control == "open" {
                if self.config.fill == "closed" {
                    s.control = "closed".into();
                } else {
                    s.control = "ai".into();
                    s.level = self.config.ai_level.clone();
                    s.team = if coop { 1 } else { i as i32 };
                }
            }
        }
        // a match needs two sides: if only one is left, everyone plays for themselves
        let mut sides: Vec<i32> = draft.slots.iter().filter(|s| s.control != "closed").map(|s| s.team).collect();
        sides.sort_unstable();
        sides.dedup();
        if sides.len() < 2 {
            for (i, s) in draft.slots.iter_mut().enumerate() {
                s.team = i as i32;
            }
        }
        let setup = make_setup(&self.data, &self.menu.store, &draft, Mode::War);
        let Some(setup) = session.start(&self.data, setup) else {
            self.say("The match could not be set up; opening a new lobby.");
            self.reset();
            return;
        };
        session.notice("The match is starting.");
        let names: Vec<String> = setup.players.iter().filter(|p| p.control == "net").map(|p| p.name.clone()).collect();
        let ai = setup.players.iter().filter(|p| p.control == "ai").count();
        self.sim = Some(Sim::new(self.data.clone(), setup));
        self.matches += 1;
        self.say(&format!("Match {} begins: {} against {ai} computer players.", self.matches, if names.is_empty() { "nobody".into() } else { names.join(", ") }));
        self.phase = Phase::Playing { over: None, empty: 0.0 };
    }

    fn play_tick(&mut self, real: f64, joined: usize) {
        let (Some(session), Some(sim)) = (self.session.as_mut(), self.sim.as_mut()) else { return };
        session.advance(real, |commands, want| {
            sim.step(commands);
            if want {
                sim.hash()
            } else {
                0
            }
        });
        let winner = sim.winner;
        let side_names: Vec<String> = sim.setup.players.iter().filter(|p| p.control != "closed").map(|p| p.name.clone()).collect();
        let (mut finished, mut leave) = (false, false);
        let Phase::Playing { over, empty } = &mut self.phase else { return };
        if over.is_none() && winner != -1 {
            *over = Some(self.config.reset_after);
            finished = true;
        }
        if let Some(left) = over {
            *left -= real;
            leave = *left <= 0.0;
        }
        // nobody left to play: the match is over
        if joined == 0 {
            *empty += real;
            leave |= *empty > 3.0;
        } else {
            *empty = 0.0;
        }
        if finished {
            let text = if winner >= 0 { format!("Match over: the winners are on team {}.", winner + 1) } else { "Match over: a draw.".into() };
            let _ = side_names;
            session.notice(&text);
            session.notice(&format!("A new lobby opens in {} seconds; leave and join again to play another.", self.config.reset_after as u32));
        }
        if leave {
            self.say("Match ended; opening a new lobby.");
            self.reset();
        }
    }
}

/// `starfall --server`: runs until it is stopped
pub fn run(args: &[String]) {
    console();
    if args.iter().any(|a| a == "--help") {
        println!("Starfall Reach dedicated server\n  --config FILE   settings file (default server.json, made on first run)\n  --port N        UDP port (default {})\n  --name TEXT     the server's name\n  --map NAME      duel, rings, crossfire, maelstrom, pit, expanse, dust, bounty, diagonal, trident, quarters, pentagon, hexgate, arena, ringfort\n  --players N     places for players\n  --cap N         units each player may have\n  --bind ADDRESS  which address to listen on (default 0.0.0.0)", net::PORT);
        return;
    }
    let config = Config::load(args);
    let data = Rc::new(Data::load());
    let mut server = match Server::new(config, data, Store::open(), false) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };
    server.say(&format!("{} is up. Players join with the address of this machine and port {}.", server.config.name, server.config.port));
    let mut last = Instant::now();
    loop {
        let now = Instant::now();
        let dt = now.duration_since(last).as_secs_f64().min(0.25);
        last = now;
        server.tick(dt);
        std::thread::sleep(Duration::from_millis(4));
    }
}

/// `starfall --probe ADDRESS [seconds]`: joins a server as a player with no window and plays along,
/// for checking that a server works and that its matches stay in step
pub fn probe(args: &[String]) {
    console();
    let address = args.get(1).cloned().unwrap_or_else(|| "127.0.0.1".into());
    let seconds: f64 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(30.0);
    let data = Rc::new(Data::load());
    let menu = Menu { data: data.clone(), store: Store::open(), drafts: [None, None], warning: String::new() };
    let mut session = Session::join("Probe", &address);
    let began = Instant::now();
    let (mut sim, mut shown, mut checks) = (None::<Sim>, 0.0, Vec::new());
    let mut last = Instant::now();
    println!("Joining {address}...");
    while began.elapsed().as_secs_f64() < seconds {
        let now = Instant::now();
        let dt = now.duration_since(last).as_secs_f64().min(0.25);
        last = now;
        for e in session.poll(&data, &menu) {
            let net::NetEvent::Start { setup, me } = e;
            println!("The match started; this probe is player {}.", me + 1);
            sim = Some(Sim::new(data.clone(), *setup));
            session.loaded();
        }
        if !session.status.is_empty() && shown == 0.0 {
            println!("{}", session.status);
            shown = 1.0;
        }
        if let Some(sim) = sim.as_mut() {
            session.advance(dt, |commands, _| {
                sim.step(commands);
                if sim.tick % 300 == 0 {
                    checks.push((sim.tick, sim.hash()));
                    println!("tick {} fingerprint {:08x}", sim.tick, sim.hash());
                }
                sim.hash()
            });
            if sim.winner != -1 {
                println!("The match is over.");
                break;
            }
        }
        std::thread::sleep(Duration::from_millis(4));
    }
    println!("Done after {:.0} seconds: {} checkpoints.", began.elapsed().as_secs_f64(), checks.len());
}

/// a program with no window still gets to print in the terminal that started it
#[cfg(windows)]
fn console() {
    use std::os::windows::io::AsRawHandle;
    extern "system" {
        fn AttachConsole(process: u32) -> i32;
        fn GetStdHandle(which: u32) -> *mut std::ffi::c_void;
        fn SetStdHandle(which: u32, handle: *mut std::ffi::c_void) -> i32;
    }
    // SAFETY: plain Windows calls with a handle that stays open for the life of the program
    unsafe {
        // output that was already sent to a file or another program is left alone
        let current = GetStdHandle(-11i32 as u32);
        if !current.is_null() && current as isize != -1 {
            return;
        }
        if AttachConsole(u32::MAX) != 0 {
            if let Ok(out) = std::fs::OpenOptions::new().write(true).open("CONOUT$") {
                let handle = out.as_raw_handle();
                SetStdHandle(-11i32 as u32, handle.cast());
                SetStdHandle(-12i32 as u32, handle.cast());
                std::mem::forget(out);
            }
        }
    }
}
#[cfg(not(windows))]
fn console() {}
