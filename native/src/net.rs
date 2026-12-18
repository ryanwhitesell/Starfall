//! Online play without a game server (port of net.js, over UDP; see udp.rs).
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
use crate::udp::{Endpoint, Link};
use std::time::{Duration, Instant};

pub const PORT: u16 = 7777;
const TURN: u32 = 3; // simulation steps per turn (100 ms)
const MAX_AHEAD: u64 = 25; // turns the host may run ahead of the slowest player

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
    Pick { faction: String, sub: String, color: usize },
    Say { text: String },
    Chat { p: usize, text: String },
    Start { setup: Box<Setup>, you: usize },
    Ready,
    Cmd { action: Action },
    Turn { n: u64, cmds: Vec<Command>, time: f64 },
    Ack { turn: u64, time: f64, hash: Option<u32> },
    /// something the server wants every player to read
    Notice { text: String },
}

struct Peer {
    link: Link,
    slot: Option<usize>,
    acked: u64,
    ready: bool,
    ping: f64,
    gone: bool,
}

impl Peer {
    fn new(link: Link) -> Peer {
        Peer { link, slot: None, acked: 0, ready: false, ping: 0.0, gone: false }
    }
    fn send(&self, msg: &Msg) {
        if let Ok(text) = serde_json::to_string(msg) {
            let _ = self.link.send.send(text);
        }
    }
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
    endpoint: Option<Endpoint>,
    /// a guest still waiting for the host to answer
    calling: bool,
    /// what the host has typed to let a friend in
    invite: String,
    /// a dedicated server has no player of its own, and keeps a log of what happens
    pub dedicated: bool,
    log: Vec<String>,
    // in-match state
    turn: u64,
    tick_in_turn: u32,
    clock: f64,
    /// a guest plays turns out of a small buffer, so uneven arrival does not show on screen
    playing: bool,
    stalled: f64,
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
        Action::Attack { ids, .. } | Action::Stop { ids } | Action::Repair { ids, .. } | Action::Sell { ids } => ids.truncate(700),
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
    crate::menu::fix_slots(&mut d.slots);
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
        let endpoint = Endpoint::host(bind, port)?;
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
        Ok(Session { host: true, name: clean_name(name), lobby: Some(d), endpoint: Some(endpoint), born: Some(Instant::now()), ..Session::default() })
    }

    /// a host with no player of its own: it waits for guests, and `Server` decides when to start
    pub fn host_dedicated(bind: &str, port: u16, name: &str, lobby: Draft) -> Result<Session, String> {
        let endpoint = Endpoint::host(bind, port)?;
        Ok(Session { host: true, dedicated: true, name: clean_name(name), lobby: Some(lobby), endpoint: Some(endpoint), born: Some(Instant::now()), ..Session::default() })
    }

    /// guests that have taken a place
    pub fn joined(&self) -> usize {
        self.peers.iter().filter(|p| p.slot.is_some()).count()
    }
    pub fn lobby_draft(&self) -> Option<Draft> {
        self.lobby.clone()
    }
    pub fn take_log(&mut self) -> Vec<String> {
        std::mem::take(&mut self.log)
    }
    /// say something to everyone connected
    pub fn notice(&mut self, text: &str) {
        for peer in &self.peers {
            if peer.slot.is_some() {
                peer.send(&Msg::Notice { text: text.to_string() });
            }
        }
        self.log.push(format!("Server: {text}"));
    }

    pub fn join(name: &str, address: &str) -> Session {
        let base = Session { name: clean_name(name), born: Some(Instant::now()), ..Session::default() };
        match Endpoint::call(address, PORT) {
            Ok(endpoint) => Session { endpoint: Some(endpoint), calling: true, status: "Connecting…".into(), ..base },
            Err(e) => Session { status: e, ..base },
        }
    }

    fn now(&self) -> f64 {
        self.born.map_or(0.0, |b| b.elapsed().as_secs_f64() * 1000.0)
    }

    fn say(&mut self, who: &str, text: &str, color: Color32) {
        if self.dedicated {
            self.log.push(format!("{who}: {text}"));
        }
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
        // new connections: players knocking on the host, or the host answering a guest
        while let Some(result) = self.endpoint.as_ref().and_then(|e| e.links.try_recv().ok()) {
            match result {
                Ok(link) => {
                    let peer = Peer::new(link);
                    if !self.host {
                        self.calling = false;
                        peer.send(&Msg::Hello { name: self.name.clone(), version: version() });
                        self.status = "Connected. Waiting for the host to start.".into();
                    }
                    self.peers.push(peer);
                }
                Err(e) => {
                    self.calling = false;
                    self.status = e;
                }
            }
        }
        let mut changed = false;
        for i in 0..self.peers.len() {
            while let Ok(incoming) = self.peers[i].link.receive.try_recv() {
                let Some(text) = incoming else {
                    self.peers[i].gone = true;
                    break;
                };
                let Ok(msg) = serde_json::from_str::<Msg>(&text) else { continue };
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
            Msg::Pick { faction, sub, color } if !self.running && data.factions.contains_key(&faction) => {
                if let (Some(at), Some(l)) = (slot, self.lobby.as_mut()) {
                    if let Some(s) = l.slots.get_mut(at) {
                        s.sub = data.sub_key(&faction, &sub);
                        s.faction = faction;
                    }
                    // a guest chooses their own colour; if someone has it, they trade
                    if color < 8 && at < l.slots.len() && l.slots[at].color != color {
                        let old = l.slots[at].color;
                        if let Some(o) = l.slots.iter().position(|s| s.color == color) {
                            l.slots[o].color = old;
                        }
                        l.slots[at].color = color;
                    }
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
            Msg::Notice { text } => self.say("Server", &crate::editors::clean_text(&text), Color32::from_rgb(240, 168, 58)),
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
        self.playing = false;
        self.stalled = 0.0;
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
        if let Some(e) = &self.endpoint {
            e.close();
        }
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
        // the guest's clock runs a little slow when few turns are waiting and a little fast when many are, so the buffer holds steady
        let queued = self.turns.len();
        let rate = if self.host { 1.0 } else if queued <= 1 { 0.85 } else if queued <= 4 { 1.0 } else { 1.0 + ((queued - 4) as f64 * 0.12).min(0.5) };
        self.clock = (self.clock + real * rate).min(0.5);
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
            // start once a few turns are in hand, and again after a long gap
            if !self.playing {
                self.stalled += real;
                if self.turns.len() < 3 && self.stalled < 1.5 {
                    self.clock = 0.0;
                    self.waiting = !self.peers.is_empty() && self.stalled > 1.0;
                    return;
                }
                self.playing = true;
            }
            let mut budget = (self.clock / DT).floor() as i64;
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
            // a turn that is late must not store up time to be spent in a rush when it arrives
            if !self.turns.contains_key(&self.turn) && self.tick_in_turn == 0 {
                self.clock = self.clock.min(DT);
                self.stalled += real;
                if self.stalled > 1.2 {
                    self.playing = false;
                }
            } else {
                self.stalled = 0.0;
            }
            self.waiting = !self.peers.is_empty() && self.stalled > if self.playing { 0.8 } else { 1.0 };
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
    /// lets browser players join by IP address while it runs
    relay: Option<crate::relay::Relay>,
    /// asked for this computer's addresses, to show them beside the relay
    lookup: Option<Endpoint>,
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
                ui.add(egui::TextEdit::singleline(&mut form.address).hint_text("192.168.1.20:7777").desired_width(220.0));
                join = ui.button("Join").clicked();
            });
            ui.label(RichText::new("Type the address the host gives you and press Join. If it does not connect within a few seconds, send the host your address, shown on the next screen, so they can let you in. No router settings are needed.").small().weak());
            ui.separator();
            crate::menu::section(ui, "Browser players (starfall.html)");
            if form.relay.is_none() {
                ui.label("A web page cannot accept connections by itself. Start the relay here and browser players can join by your IP address.");
                if ui.button("Start the browser relay").clicked() {
                    match crate::relay::start(PORT) {
                        Ok(r) => {
                            form.relay = Some(r);
                            form.lookup = Endpoint::host("0.0.0.0", 0).ok();
                            form.error.clear();
                        }
                        Err(e) => form.error = e,
                    }
                }
            } else {
                ui.label("Relay running. On this computer, open starfall.html and choose Host. Friends choose Join and type:");
                let found = form.lookup.as_ref().map(|l| l.addresses()).unwrap_or_default();
                let ip = |a: &str| a.rsplit_once(':').map_or(a, |p| p.0).to_string();
                for (label, value) in [("Same network:", Some(ip(&found.local))), ("Over the internet:", found.public.as_deref().map(ip))] {
                    ui.horizontal(|ui| {
                        ui.label(label);
                        match value {
                            Some(v) => {
                                ui.strong(v);
                            }
                            None => {
                                ui.label(RichText::new("finding it…").weak());
                            }
                        }
                    });
                }
                ui.label(RichText::new(format!("Over the internet you also have to forward TCP port {PORT} to this computer on your router. Keep this program open while you play. If Windows asks about the firewall, allow it.")).small().weak());
                if ui.button("Stop the relay").clicked() {
                    form.relay = None;
                    form.lookup = None;
                }
            }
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
        let addresses = s.endpoint.as_ref().map(|e| e.addresses()).unwrap_or_default();
        let address_row = |ui: &mut egui::Ui, label: &str, value: Option<&str>| {
            ui.horizontal(|ui| {
                ui.label(label);
                match value {
                    Some(v) => {
                        ui.strong(v);
                        if ui.small_button("Copy").clicked() {
                            ui.ctx().copy_text(v.to_string());
                        }
                    }
                    None => {
                        ui.label(RichText::new("finding it…").weak());
                    }
                }
            });
        };
        if !s.host && s.calling {
            ui.label("Calling the host. If nothing happens within a few seconds, send the host one of these:");
            address_row(ui, "Over the internet:", addresses.public.as_deref());
            address_row(ui, "Same network:", Some(&addresses.local));
        }
        if s.host {
            address_row(ui, "Friends over the internet join with:", addresses.public.as_deref());
            address_row(ui, "Friends on your network join with:", Some(&addresses.local));
            ui.horizontal(|ui| {
                ui.label("A friend cannot get in? Paste their address:");
                ui.add(egui::TextEdit::singleline(&mut s.invite).hint_text("203.0.113.5:51234").desired_width(190.0));
                if ui.button("Let them in").clicked() {
                    if let Some(e) = &s.endpoint {
                        match e.invite(&s.invite) {
                            Ok(()) => {
                                s.status = "Opening the way for them. They should appear within a few seconds.".into();
                                s.invite.clear();
                            }
                            Err(why) => s.status = why,
                        }
                    }
                }
            });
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
                menu.slot_table(ui, d, true, true);
                menu.rules_panel(ui, d);
                share = serde_json::to_string(d).unwrap_or_default() != before;
            }
        } else if let Some(d) = &s.lobby {
            ui.label(RichText::new(format!("Map: {} · {} units per player", s.map_name, d.cap)).weak());
            let mut pick: Option<(String, String, usize)> = None;
            egui::Grid::new("lobby").num_columns(5).spacing([12.0, 4.0]).show(ui, |ui| {
                for (i, slot) in d.slots.iter().enumerate() {
                    if i == s.me {
                        egui::ComboBox::from_id_salt("pickcolor").selected_text(RichText::new(format!("■ {}", PLAYER_COLORS[slot.color].name)).color(color32(PLAYER_COLORS[slot.color].css))).show_ui(ui, |ui| {
                            for (k, c) in PLAYER_COLORS.iter().enumerate() {
                                if ui.selectable_label(slot.color == k, RichText::new(format!("■ {}", c.name)).color(color32(c.css))).clicked() {
                                    pick = Some((slot.faction.clone(), data.sub_key(&slot.faction, &slot.sub), k));
                                }
                            }
                        });
                    } else {
                        ui.colored_label(color32(PLAYER_COLORS[slot.color].css), PLAYER_COLORS[slot.color].name);
                    }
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
                                        pick = Some((id.clone(), String::new(), slot.color));
                                    }
                                }
                            });
                            egui::ComboBox::from_id_salt("picksub").selected_text(data.factions[&slot.faction].subs[&sub].name.clone()).show_ui(ui, |ui| {
                                for (id, x) in &data.factions[&slot.faction].subs {
                                    if ui.selectable_label(*id == sub, &x.name).clicked() {
                                        pick = Some((slot.faction.clone(), id.clone(), slot.color));
                                    }
                                }
                            });
                        });
                    } else {
                        ui.label(format!("{} · {}", data.factions[&slot.faction].name, data.factions[&slot.faction].subs[&sub].name));
                    }
                    ui.label(format!("Team {} · Start {}", slot.team + 1, slot.place.unwrap_or(i) + 1));
                    ui.end_row();
                }
            });
            menu.start_chart(ui, d);
            if let (Some((faction, sub, color)), Some(p)) = (pick, s.peers.first()) {
                p.send(&Msg::Pick { faction, sub, color });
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
