//! Online play without a game server (port of net.js, over plain TCP instead of WebRTC).
//!
//! One player hosts; the others connect to the host's address. Everyone runs the same
//! simulation and only commands travel, in turns of 3 steps that the host puts in order.
use crate::data::Data;
use crate::menu::{color32, default_slots, draft, make_setup, panel, solo_side, title, AppAction, Draft, Menu, Screen};
use crate::scene::PLAYER_COLORS;
use crate::sim::{Action, Command, Mode, Setup, DT};
use egui::{Align2, Color32, RichText};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream, ToSocketAddrs, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub const PORT: u16 = 7777;
const TURN: u32 = 3; // simulation steps per turn (100 ms)
const MAX_AHEAD: u64 = 25; // turns the host may run ahead of the slowest player
const MAX_MESSAGE: u64 = 2_000_000;

/// players must run the same rules and content
pub fn version() -> String {
    const PARTS: [&str; 11] = [
        include_str!("sim.rs"), include_str!("ai.rs"), include_str!("powers.rs"), include_str!("tech.rs"), include_str!("dmath.rs"),
        include_str!("../../data/ships.json"), include_str!("../../data/structures.json"), include_str!("../../data/weapons.json"),
        include_str!("../../data/upgrades.json"), include_str!("../../data/factions.json"), env!("CARGO_PKG_VERSION"),
    ];
    let mut h: u32 = 2166136261;
    for part in PARTS {
        // line endings must not matter
        for b in part.bytes().filter(|&b| b != b'\r') {
            h = (h ^ b as u32).wrapping_mul(16777619);
        }
    }
    format!("{h:08x}")
}

#[derive(Serialize, Deserialize)]
enum Msg {
    Hello { name: String, version: String },
    Refuse { why: String },
    Lobby { draft: Draft, map_name: String, you: usize },
    Pick { faction: String, sub: String },
    Say { text: String },
    Chat { p: usize, text: String },
    Start { setup: Box<Setup>, you: usize },
    Ready,
    Cmd { action: Action },
    Turn { n: u64, cmds: Vec<Command>, time: f64 },
    Ack { turn: u64, time: f64, hash: Option<u32> },
}

struct Peer {
    stream: TcpStream,
    send: Sender<String>,
    receive: Receiver<Option<Msg>>,
    slot: Option<usize>,
    acked: u64,
    ready: bool,
    ping: f64,
    gone: bool,
}

impl Peer {
    fn new(stream: TcpStream) -> Option<Peer> {
        stream.set_nodelay(true).ok()?;
        stream.set_nonblocking(false).ok()?;
        let (send, outbox) = channel::<String>();
        let mut writer = stream.try_clone().ok()?;
        writer.set_write_timeout(Some(Duration::from_secs(10))).ok()?;
        std::thread::spawn(move || {
            for line in outbox {
                if writer.write_all(line.as_bytes()).is_err() {
                    break;
                }
            }
        });
        let (inbox, receive) = channel();
        let reader = stream.try_clone().ok()?;
        std::thread::spawn(move || {
            let mut reader = BufReader::new(reader);
            loop {
                let mut line = String::new();
                // a limit, so that a faulty or hostile peer cannot use up all memory
                match (&mut reader).take(MAX_MESSAGE).read_line(&mut line) {
                    Ok(n) if n > 0 && line.ends_with('\n') => {
                        if let Ok(msg) = serde_json::from_str(&line) {
                            if inbox.send(Some(msg)).is_err() {
                                break;
                            }
                        }
                    }
                    _ => {
                        let _ = inbox.send(None);
                        break;
                    }
                }
            }
        });
        Some(Peer { stream, send, receive, slot: None, acked: 0, ready: false, ping: 0.0, gone: false })
    }
    fn send(&self, msg: &Msg) {
        if let Ok(mut line) = serde_json::to_string(msg) {
            line.push('\n');
            let _ = self.send.send(line);
        }
    }
}
impl Drop for Peer {
    fn drop(&mut self) {
        let _ = self.stream.shutdown(Shutdown::Both);
    }
}

struct Listener {
    incoming: Receiver<TcpStream>,
    stop: Arc<AtomicBool>,
}
impl Drop for Listener {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

fn listen(bind: &str, port: u16) -> Result<Listener, String> {
    let socket = TcpListener::bind((bind, port)).map_err(|e| format!("Cannot host on port {port}: {e}"))?;
    socket.set_nonblocking(true).map_err(|e| e.to_string())?;
    let (found, incoming) = channel();
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::spawn(move || {
        while !flag.load(Ordering::Relaxed) {
            match socket.accept() {
                Ok((stream, _)) => {
                    if found.send(stream).is_err() {
                        break;
                    }
                }
                Err(_) => std::thread::sleep(Duration::from_millis(60)),
            }
        }
    });
    Ok(Listener { incoming, stop })
}

/// this computer's address on the local network
fn local_address() -> String {
    // "connecting" a UDP socket sends nothing; it only picks the interface that would be used
    UdpSocket::bind("0.0.0.0:0")
        .and_then(|s| {
            s.connect("10.255.255.255:1")?;
            s.local_addr()
        })
        .map(|a| a.ip().to_string())
        .unwrap_or_else(|_| "unknown (see Windows network settings)".into())
}

pub struct ChatLine {
    who: String,
    text: String,
    color: Color32,
    at: Instant,
}

/// what the program must do after looking at the network
pub enum NetEvent {
    Start { setup: Box<Setup>, me: usize },
}

#[derive(Default)]
pub struct Session {
    pub host: bool,
    name: String,
    pub me: usize,
    pub ping: u32,
    pub waiting: bool,
    pub running: bool,
    lobby: Option<Draft>,
    map_name: String,
    pub status: String,
    chat: Vec<ChatLine>,
    chat_input: String,
    peers: Vec<Peer>,
    listener: Option<Listener>,
    connecting: Option<Receiver<Result<TcpStream, String>>>,
    address: String,
    // in-match state
    turn: u64,
    tick_in_turn: u32,
    clock: f64,
    pending: Vec<Command>,
    turns: HashMap<u64, (Vec<Command>, f64)>,
    hashes: HashMap<u64, u32>,
    last_time: f64,
    born: Option<Instant>,
}

fn clean_name(name: &str) -> String {
    let n: String = crate::editors::clean_text(name).chars().take(18).collect();
    if n.is_empty() {
        "Player".into()
    } else {
        n
    }
}

/// keep coordinates and lists from another computer within sensible limits
fn clean_action(mut a: Action) -> Action {
    let c = |v: &mut f64| *v = if v.is_finite() { v.clamp(-2000.0, 2000.0) } else { 0.0 };
    match &mut a {
        Action::Move { ids, x, z } | Action::AttackMove { ids, x, z } | Action::Rally { ids, x, z } => {
            ids.truncate(700);
            c(x);
            c(z);
        }
        Action::Attack { ids, .. } | Action::Stop { ids } => ids.truncate(700),
        Action::Build { x, z, .. } | Action::Strike { x, z } | Action::Ability { x, z } | Action::Warpin { x, z, .. } => {
            c(x);
            c(z);
        }
        _ => {}
    }
    a
}

/// a lobby received from the host, checked so that it can be shown safely
fn clean_draft(data: &Data, mut d: Draft) -> Draft {
    d.slots.truncate(8);
    d.cap = d.cap.clamp(20, 500);
    for s in &mut d.slots {
        if !data.factions.contains_key(&s.faction) {
            s.faction = "concord".into();
        }
        s.color = s.color.min(7);
        s.team = s.team.clamp(0, 7);
        s.name = crate::editors::clean_text(&s.name).chars().take(18).collect();
    }
    d
}

/// the host's battle, rebuilt field by field before use
fn clean_setup(data: &Data, mut s: Setup) -> Option<Setup> {
    s.map = crate::editors::clean_map(&s.map);
    s.custom = crate::editors::clean_custom(data, &s.custom);
    s.cap = s.cap.clamp(20.0, 500.0);
    s.fleet_size = s.cap;
    if s.mode == Mode::Range || s.players.len() != s.map.starts.len() {
        return None;
    }
    s.tutorial = false;
    for p in &mut s.players {
        if !data.factions.contains_key(&p.faction) {
            return None;
        }
        p.sub = data.sub_key(&p.faction, &p.sub);
        p.color = p.color.min(7);
        p.team = p.team.clamp(0, 7);
        p.name = clean_name(&p.name);
    }
    Some(s)
}

impl Session {
    pub fn host(data: &Data, menu: &Menu, name: &str, port: u16) -> Result<Session, String> {
        Self::host_on("0.0.0.0", data, menu, name, port)
    }
    pub fn host_on(bind: &str, data: &Data, menu: &Menu, name: &str, port: u16) -> Result<Session, String> {
        let listener = listen(bind, port)?;
        let mut d = draft(data, &menu.store, "skirmish");
        for (i, s) in d.slots.iter_mut().enumerate() {
            if i == 0 {
                s.control = "human".into();
                s.name = clean_name(name);
            } else {
                s.control = "open".into();
                s.name.clear();
            }
        }
        Ok(Session { host: true, name: clean_name(name), lobby: Some(d), listener: Some(listener), address: format!("{}:{port}", local_address()), born: Some(Instant::now()), ..Session::default() })
    }

    pub fn join(name: &str, address: &str) -> Session {
        let address = address.trim().to_string();
        let full = if address.contains(':') { address.clone() } else { format!("{address}:{PORT}") };
        let (done, connecting) = channel();
        std::thread::spawn(move || {
            let result = full
                .to_socket_addrs()
                .map_err(|e| format!("That address was not understood: {e}"))
                .and_then(|mut a| a.next().ok_or_else(|| "That address was not found.".to_string()))
                .and_then(|a| TcpStream::connect_timeout(&a, Duration::from_secs(8)).map_err(|e| format!("Could not connect: {e}")));
            let _ = done.send(result);
        });
        Session { name: clean_name(name), connecting: Some(connecting), status: "Connecting…".into(), born: Some(Instant::now()), ..Session::default() }
    }

    fn now(&self) -> f64 {
        self.born.map_or(0.0, |b| b.elapsed().as_secs_f64() * 1000.0)
    }

    fn say(&mut self, who: &str, text: &str, color: Color32) {
        self.chat.push(ChatLine { who: who.into(), text: text.into(), color, at: Instant::now() });
        if self.chat.len() > 8 {
            self.chat.remove(0);
        }
    }
    fn player(&self, p: usize) -> (String, Color32) {
        let slot = self.lobby.as_ref().and_then(|l| l.slots.get(p));
        let name = slot.map(|s| s.name.clone()).filter(|n| !n.is_empty()).unwrap_or_else(|| "Player".into());
        (name, color32(PLAYER_COLORS[slot.map_or(p, |s| s.color).min(7)].css))
    }

    pub fn chat(&mut self, text: &str) {
        let text = crate::editors::clean_text(text);
        if text.is_empty() {
            return;
        }
        if self.host {
            for peer in &self.peers {
                peer.send(&Msg::Chat { p: self.me, text: text.clone() });
            }
            let (name, color) = self.player(self.me);
            self.say(&name, &text, color);
        } else if let Some(p) = self.peers.first() {
            p.send(&Msg::Say { text });
        }
    }

    fn share_lobby(&mut self, data: &Data, menu: &Menu) {
        let Some(d) = &self.lobby else { return };
        self.map_name = crate::menu::all_maps(data, &menu.store).get(&d.map).map_or_else(String::new, |m| m.name.clone());
        for peer in &self.peers {
            if let Some(you) = peer.slot {
                peer.send(&Msg::Lobby { draft: d.clone(), map_name: self.map_name.clone(), you });
            }
        }
    }

    pub fn issue(&mut self, cmd: Command) {
        if !self.running {
            return;
        }
        if self.host {
            self.pending.push(cmd);
        } else if let Some(p) = self.peers.first() {
            p.send(&Msg::Cmd { action: cmd.action });
        }
    }

    /// tell the host our match has loaded
    pub fn loaded(&mut self) {
        if let (false, Some(p)) = (self.host, self.peers.first()) {
            p.send(&Msg::Ready);
        }
    }

    /// read everything that has arrived
    pub fn poll(&mut self, data: &Data, menu: &Menu) -> Vec<NetEvent> {
        let mut events = Vec::new();
        // a guest's connection attempt finishing
        if let Some(rx) = &self.connecting {
            if let Ok(result) = rx.try_recv() {
                self.connecting = None;
                match result.and_then(|s| Peer::new(s).ok_or_else(|| "Could not set up the connection.".to_string())) {
                    Ok(peer) => {
                        peer.send(&Msg::Hello { name: self.name.clone(), version: version() });
                        self.peers.push(peer);
                        self.status = "Connected. Waiting for the host to start.".into();
                    }
                    Err(e) => self.status = e,
                }
            }
        }
        // new players knocking
        while let Some(stream) = self.listener.as_ref().and_then(|l| l.incoming.try_recv().ok()) {
            if self.peers.len() < 16 {
                self.peers.extend(Peer::new(stream));
            }
        }
        let mut changed = false;
        for i in 0..self.peers.len() {
            while let Ok(incoming) = self.peers[i].receive.try_recv() {
                let Some(msg) = incoming else {
                    self.peers[i].gone = true;
                    break;
                };
                if self.host {
                    changed |= self.from_guest(data, i, msg);
                } else {
                    self.from_host(data, msg, &mut events);
                }
            }
        }
        // drop anyone who has left
        for i in (0..self.peers.len()).rev() {
            if !self.peers[i].gone {
                continue;
            }
            let peer = self.peers.remove(i);
            if !self.host {
                self.status = if self.status.starts_with("Refused") { self.status.clone() } else { "Connection to the host was lost.".into() };
                if self.running {
                    self.say("Game", "Connection to the host was lost. Open the menu to leave.", Color32::WHITE);
                }
            } else if let Some(slot) = peer.slot {
                let (name, _) = self.player(slot);
                if self.running {
                    self.pending.push(Command { p: slot, action: Action::Resign });
                    self.say("Game", &format!("{name} disconnected"), Color32::WHITE);
                } else if let Some(s) = self.lobby.as_mut().and_then(|l| l.slots.get_mut(slot)) {
                    s.control = "open".into();
                    s.name.clear();
                    changed = true;
                }
            }
        }
        if changed && self.host && !self.running {
            self.share_lobby(data, menu);
        }
        events
    }

    /// returns true if the lobby changed
    fn from_guest(&mut self, data: &Data, i: usize, msg: Msg) -> bool {
        let slot = self.peers[i].slot;
        match msg {
            Msg::Hello { name, version: theirs } if slot.is_none() => {
                if theirs != version() {
                    self.peers[i].send(&Msg::Refuse { why: "Your game is a different version from the host’s.".into() });
                    return false;
                }
                let free = self.lobby.as_ref().and_then(|l| l.slots.iter().position(|s| s.control == "open"));
                let Some(at) = free.filter(|_| !self.running) else {
                    self.peers[i].send(&Msg::Refuse { why: "There is no free place in this match.".into() });
                    return false;
                };
                if let Some(s) = self.lobby.as_mut().map(|l| &mut l.slots[at]) {
                    s.control = "net".into();
                    s.name = clean_name(&name);
                }
                self.peers[i].slot = Some(at);
                let (name, _) = self.player(at);
                self.say("Game", &format!("{name} joined"), Color32::WHITE);
                return true;
            }
            Msg::Pick { faction, sub } if !self.running && data.factions.contains_key(&faction) => {
                if let Some(s) = slot.and_then(|at| self.lobby.as_mut().and_then(|l| l.slots.get_mut(at))) {
                    s.sub = data.sub_key(&faction, &sub);
                    s.faction = faction;
                    return true;
                }
            }
            Msg::Say { text } => {
                let text = crate::editors::clean_text(&text);
                if let (Some(p), false) = (slot, text.is_empty()) {
                    for peer in &self.peers {
                        peer.send(&Msg::Chat { p, text: text.clone() });
                    }
                    let (name, color) = self.player(p);
                    self.say(&name, &text, color);
                }
            }
            Msg::Ready => self.peers[i].ready = true,
            Msg::Cmd { action } => {
                if let (Some(p), true) = (slot, self.running) {
                    if self.pending.len() < 2000 {
                        self.pending.push(Command { p, action: clean_action(action) });
                    }
                }
            }
            Msg::Ack { turn, time, hash } => {
                let now = self.now();
                let peer = &mut self.peers[i];
                peer.acked = turn.min(self.turn);
                peer.ping = (now - time).max(0.0);
                self.ping = self.peers.iter().map(|p| p.ping).fold(0.0, f64::max).round() as u32;
                if let (Some(theirs), Some(&mine)) = (hash, self.hashes.get(&turn)) {
                    if theirs != mine {
                        self.hashes.remove(&turn);
                        let (name, _) = self.player(slot.unwrap_or(0));
                        self.say("Game", &format!("{name}’s game no longer matches yours (desync)."), Color32::WHITE);
                    }
                }
            }
            _ => {}
        }
        false
    }

    fn from_host(&mut self, data: &Data, msg: Msg, events: &mut Vec<NetEvent>) {
        match msg {
            Msg::Lobby { draft, map_name, you } => {
                self.lobby = Some(clean_draft(data, draft));
                self.map_name = crate::editors::clean_text(&map_name);
                self.me = you.min(7);
                self.status = "Connected. Waiting for the host to start.".into();
            }
            Msg::Refuse { why } => self.status = format!("Refused: {}", crate::editors::clean_text(&why)),
            Msg::Chat { p, text } => {
                let (name, color) = self.player(p.min(7));
                self.say(&name, &crate::editors::clean_text(&text), color);
            }
            Msg::Start { setup, you } => match clean_setup(data, *setup) {
                Some(setup) if you < setup.players.len() => {
                    self.me = you;
                    self.begin();
                    events.push(NetEvent::Start { setup: Box::new(setup), me: you });
                }
                _ => self.status = "The host's match could not be loaded.".into(),
            },
            Msg::Turn { n, cmds, time } => {
                if self.turns.len() < 5000 {
                    self.turns.insert(n, (cmds, time));
                }
            }
            _ => {}
        }
    }

    fn begin(&mut self) {
        self.running = true;
        self.turn = 0;
        self.tick_in_turn = 0;
        self.clock = 0.0;
        self.pending.clear();
        self.turns.clear();
        self.hashes.clear();
    }

    /// host: send everyone the same battle
    pub fn start(&mut self, data: &Data, setup: Setup) -> Option<Setup> {
        // host and guests must start from identical content, so it is tidied once
        let setup = clean_setup(data, setup)?;
        self.begin();
        self.me = 0;
        self.listener = None;
        for peer in &mut self.peers {
            peer.ready = false;
            peer.acked = 0;
            if let Some(you) = peer.slot {
                peer.send(&Msg::Start { setup: Box::new(setup.clone()), you });
            }
        }
        Some(setup)
    }

    /// advance the match by up to `real` seconds. `step` runs one tick of the simulation and,
    /// when asked, returns the state's fingerprint.
    pub fn advance(&mut self, real: f64, mut step: impl FnMut(&[Command], bool) -> u32) {
        let mut steps = 0;
        self.clock = (self.clock + real).min(0.5);
        if self.host {
            // hold the game until everyone has loaded, and never run far ahead
            let turn = self.turn;
            self.waiting = self.peers.iter().any(|p| p.slot.is_some() && (!p.ready || turn - p.acked > MAX_AHEAD));
            if self.waiting {
                self.clock = 0.0;
                return;
            }
            while self.clock >= DT && steps < 12 {
                let mut commands = Vec::new();
                if self.tick_in_turn == 0 {
                    commands = std::mem::take(&mut self.pending);
                    let time = self.now();
                    for peer in &self.peers {
                        if peer.slot.is_some() {
                            peer.send(&Msg::Turn { n: self.turn, cmds: commands.clone(), time });
                        }
                    }
                }
                let last = self.tick_in_turn + 1 == TURN;
                let hash = step(&commands, last && self.turn % 30 == 0);
                self.clock -= DT;
                steps += 1;
                self.tick_in_turn += 1;
                if last {
                    if self.turn % 30 == 0 {
                        self.hashes.insert(self.turn, hash);
                        if self.turn >= 600 {
                            self.hashes.remove(&(self.turn - 600));
                        }
                    }
                    self.tick_in_turn = 0;
                    self.turn += 1;
                }
            }
        } else {
            // run a little faster when turns have piled up
            let backlog = self.turns.len() as i64;
            let mut budget = (self.clock / DT).floor() as i64 + if backlog > 6 { (backlog - 4).min(6) } else { 0 };
            self.waiting = !self.peers.is_empty() && !self.turns.contains_key(&self.turn) && self.tick_in_turn == 0 && self.clock > 0.4;
            while budget > 0 && steps < 15 {
                let mut commands = Vec::new();
                if self.tick_in_turn == 0 {
                    let Some((cmds, time)) = self.turns.get(&self.turn) else { break };
                    commands = cmds.clone();
                    self.last_time = *time;
                }
                let last = self.tick_in_turn + 1 == TURN;
                let hash = step(&commands, last && self.turn % 30 == 0);
                self.clock = (self.clock - DT).max(0.0);
                steps += 1;
                budget -= 1;
                self.tick_in_turn += 1;
                if last {
                    self.turns.remove(&self.turn);
                    if let Some(p) = self.peers.first() {
                        if self.turn % 5 == 0 {
                            p.send(&Msg::Ack { turn: self.turn, time: self.last_time, hash: (self.turn % 30 == 0).then_some(hash) });
                        }
                    }
                    self.tick_in_turn = 0;
                    self.turn += 1;
                }
            }
        }
    }

    /// how far between two simulation steps the screen is
    pub fn phase(&self) -> f64 {
        (self.clock / DT).clamp(0.0, 1.0)
    }

    /// recent messages and a box to type in, during a match
    pub fn chat_overlay(&mut self, ctx: &egui::Context, focus: bool) {
        egui::Area::new(egui::Id::new("chat")).anchor(Align2::LEFT_TOP, [8.0, 74.0]).show(ctx, |ui| {
            ui.set_width(320.0);
            for line in self.chat.iter().filter(|l| l.at.elapsed() < Duration::from_secs(20)) {
                ui.horizontal_wrapped(|ui| {
                    ui.label(RichText::new(format!("{}:", line.who)).strong().color(line.color));
                    ui.label(&line.text);
                });
            }
            let edit = ui.add(egui::TextEdit::singleline(&mut self.chat_input).hint_text("Say something (Enter)").char_limit(160).desired_width(300.0));
            if focus {
                edit.request_focus();
            }
            if edit.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                let text = std::mem::take(&mut self.chat_input);
                self.chat(&text);
            }
        });
    }
}

/// what is typed on the online screens
#[derive(Default)]
pub struct OnlineForm {
    pub name: String,
    pub address: String,
    pub error: String,
}

/// the online screens: choose, lobby
pub fn screen(ctx: &egui::Context, session: &mut Option<Session>, form: &mut OnlineForm, menu: &mut Menu, screen: &mut Screen, actions: &mut Vec<AppAction>) {
    let data = menu.data.clone();
    if form.name.is_empty() {
        form.name = menu.store.get_or("name", "Player".to_string());
        form.address = menu.store.get_or("address", String::new());
    }
    let red = Color32::from_rgb(255, 154, 154);
    let Some(s) = session else {
        let (mut host, mut join) = (false, false);
        panel(ctx, "online", 520.0, |ui| {
            title(ui, "Online multiplayer");
            ui.label("Up to 8 players. No game server: one player hosts and the others connect to that computer.");
            ui.horizontal(|ui| {
                ui.label("Your name");
                ui.add(egui::TextEdit::singleline(&mut form.name).char_limit(18));
            });
            ui.add_space(8.0);
            host = ui.button("Host a match").clicked();
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                ui.label("Host's address");
                ui.add(egui::TextEdit::singleline(&mut form.address).hint_text("192.168.1.20:7777"));
                join = ui.button("Join").clicked();
            });
            ui.label(RichText::new(format!("On the same network this works as it is. Over the internet the host has to forward TCP port {PORT} on their router, or both players can use a private network tool. Windows may ask the host to allow the connection.")).small().weak());
            if !form.error.is_empty() {
                ui.colored_label(red, &form.error);
            }
            if ui.button("Back").clicked() {
                *screen = Screen::Main;
            }
        });
        if host || join {
            menu.store.set("name", &form.name);
            menu.store.set("address", &form.address);
            form.error.clear();
        }
        if host {
            match Session::host(&data, menu, &form.name, PORT) {
                Ok(s) => *session = Some(s),
                Err(e) => form.error = e,
            }
        } else if join && !form.address.trim().is_empty() {
            *session = Some(Session::join(&form.name, &form.address));
        }
        return;
    };
    let (mut leave, mut start, mut share) = (false, false, false);
    let maps = crate::menu::all_maps(&data, &menu.store);
    panel(ctx, "lobby", 820.0, |ui| {
        title(ui, if s.host { "Host a match" } else { "Lobby" });
        if s.host {
            ui.label(format!("Friends on your network join with this address: {}", s.address));
            if ui.small_button("Copy address").clicked() {
                ui.ctx().copy_text(s.address.clone());
            }
            if let Some(d) = &mut s.lobby {
                let before = serde_json::to_string(d).unwrap_or_default();
                if let Some(id) = menu.map_and_cap(ui, d, &maps) {
                    // a smaller map must not strand players who already joined
                    let map = &maps[&id];
                    let guests: Vec<(usize, crate::menu::Slot)> = d.slots.iter().cloned().enumerate().filter(|(_, s)| s.control == "net").collect();
                    if guests.len() + 1 > map.starts.len() {
                        s.status = format!("That map has too few places for the {} players here.", guests.len() + 1);
                    } else {
                        d.slots = default_slots(&data, map, &d.slots);
                        d.map = id;
                        for slot in d.slots.iter_mut().skip(1) {
                            if slot.control == "human" {
                                slot.control = "open".into();
                            }
                        }
                        for (at, guest) in guests.into_iter().filter(|g| g.0 >= map.starts.len()) {
                            if let Some(to) = (1..d.slots.len()).find(|&i| d.slots[i].control != "net") {
                                let slot = &mut d.slots[to];
                                (slot.control, slot.name, slot.faction, slot.sub) = ("net".into(), guest.name, guest.faction, guest.sub);
                                for peer in &mut s.peers {
                                    if peer.slot == Some(at) {
                                        peer.slot = Some(to);
                                    }
                                }
                            }
                        }
                    }
                }
                menu.slot_table(ui, d, true);
                share = serde_json::to_string(d).unwrap_or_default() != before;
            }
        } else if let Some(d) = &s.lobby {
            ui.label(RichText::new(format!("Map: {} · {} units per player", s.map_name, d.cap)).weak());
            let mut pick = None;
            egui::Grid::new("lobby").num_columns(4).spacing([12.0, 4.0]).show(ui, |ui| {
                for (i, slot) in d.slots.iter().enumerate() {
                    ui.colored_label(color32(PLAYER_COLORS[slot.color].css), "●");
                    ui.label(match slot.control.as_str() {
                        "net" | "human" => slot.name.clone(),
                        "ai" => format!("AI {}", slot.level),
                        other => other.to_string(),
                    });
                    let sub = data.sub_key(&slot.faction, &slot.sub);
                    if i == s.me {
                        ui.horizontal(|ui| {
                            egui::ComboBox::from_id_salt("pick").selected_text(data.factions[&slot.faction].name.clone()).show_ui(ui, |ui| {
                                for (id, f) in &data.factions {
                                    if ui.selectable_label(*id == slot.faction, &f.name).clicked() {
                                        pick = Some((id.clone(), String::new()));
                                    }
                                }
                            });
                            egui::ComboBox::from_id_salt("picksub").selected_text(data.factions[&slot.faction].subs[&sub].name.clone()).show_ui(ui, |ui| {
                                for (id, x) in &data.factions[&slot.faction].subs {
                                    if ui.selectable_label(*id == sub, &x.name).clicked() {
                                        pick = Some((slot.faction.clone(), id.clone()));
                                    }
                                }
                            });
                        });
                    } else {
                        ui.label(format!("{} · {}", data.factions[&slot.faction].name, data.factions[&slot.faction].subs[&sub].name));
                    }
                    ui.label(format!("Team {}", slot.team + 1));
                    ui.end_row();
                }
            });
            if let (Some((faction, sub)), Some(p)) = (pick, s.peers.first()) {
                p.send(&Msg::Pick { faction, sub });
            }
        }
        if !s.status.is_empty() {
            ui.colored_label(red, &s.status);
        }
        ui.separator();
        for line in &s.chat {
            ui.horizontal_wrapped(|ui| {
                ui.label(RichText::new(format!("{}:", line.who)).strong().color(line.color));
                ui.label(&line.text);
            });
        }
        let mut send = false;
        ui.horizontal(|ui| {
            let edit = ui.add(egui::TextEdit::singleline(&mut s.chat_input).hint_text("Say something").char_limit(160).desired_width(360.0));
            send = ui.button("Send").clicked() || edit.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
        });
        if send {
            let text = std::mem::take(&mut s.chat_input);
            s.chat(&text);
        }
        if s.host {
            ui.label(RichText::new("Open places nobody joins are left empty.").small().weak());
        }
        ui.horizontal(|ui| {
            if s.host {
                start = ui.button("Start the match").clicked();
            }
            leave = ui.button(if s.host { "Back" } else { "Leave" }).clicked();
        });
    });
    if share {
        s.share_lobby(&data, menu);
    }
    if start {
        if let Some(d) = &s.lobby {
            let setup = make_setup(&data, &menu.store, d, Mode::War);
            if solo_side(&setup) {
                s.status = "At least two different teams need to take part.".into();
            } else if let Some(setup) = s.start(&data, setup) {
                actions.push(AppAction::StartOnline { setup: Box::new(setup), me: 0 });
            }
        }
    }
    if leave {
        *session = None;
    }
}
