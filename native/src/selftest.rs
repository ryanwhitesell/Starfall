//! End-to-end checks that need no window: `starfall --selftest`.
use crate::data::Data;
use crate::editors::{clean_custom, clean_map, make_ship, Editors, ShipSpec};
use crate::game::Match;
use crate::menu::{draft, make_setup, Menu};
use crate::net::{NetEvent, Session};
use crate::scene::Camera;
use crate::sim::{Action, Command, Mode, OrderKind, Setup, Sim, DT};
use crate::store::Store;
use crate::tutorial::{Tutorial, STEPS};
use std::rc::Rc;
use std::time::Duration;

fn check(ok: bool, what: &str, failures: &mut Vec<String>) {
    println!("{} {what}", if ok { "ok  " } else { "FAIL" });
    if !ok {
        failures.push(what.into());
    }
}

fn run_for(m: &mut Match, seconds: f64, mut done: impl FnMut(&Match) -> bool) -> bool {
    for _ in 0..(seconds / DT) as usize {
        let commands: Vec<Command> = std::mem::take(&mut m.commands);
        m.sim.step(&commands);
        if done(m) {
            return true;
        }
    }
    false
}

fn tutorial(data: &Rc<Data>, failures: &mut Vec<String>) {
    let mut m = Match::new(data.clone(), crate::tutorial::setup(data), None, true);
    let mut cam = Camera::new();
    m.aim_camera(&mut cam);
    let mut t = Tutorial::start(&mut m, &cam);
    let mine = |m: &Match, kind: &str| (0..m.sim.ships.len()).find(|&i| m.sim.ships[i].p == m.me && m.sim.base[m.sim.ships[i].ty].id == kind);
    let fighters = |m: &Match| m.sim.ships.iter().filter(|s| s.p == m.me && s.def.u.role == "interceptor").map(|s| s.id).collect::<Vec<u32>>();
    let build = |m: &mut Match, kind: &str| {
        let ty = m.sim.type_of[kind];
        let start = m.sim.setup.map.starts[m.me];
        let gas = kind == "siphon";
        let mut spots: Vec<(f64, f64)> = if kind == "extractor" || gas { m.sim.nodes.iter().filter(|n| n.gas == gas).map(|n| (n.x, n.z)).collect() } else { Vec::new() };
        spots.sort_by(|a, b| (a.0 - start.x).hypot(a.1 - start.z).total_cmp(&(b.0 - start.x).hypot(b.1 - start.z)));
        for r in [45.0, 60.0, 75.0, 90.0, 110.0] {
            for k in 0..16 {
                let a = k as f64 * 0.4;
                spots.push((start.x + r * a.cos(), start.z + r * a.sin()));
            }
        }
        if let Some((x, z)) = spots.into_iter().find(|&(x, z)| m.sim.placement(m.me, ty, x, z).ok) {
            m.issue(Action::Build { kind: kind.into(), x, z });
        }
    };
    let mut guard = 0;
    while t.index < STEPS && guard < 40 {
        guard += 1;
        let step = t.index;
        match step {
            0 => cam.x += 100.0,
            1 => {
                let ids = fighters(&m);
                m.select(&ids[..1], false);
            }
            2 => {
                let at = m.sim.setup.map.starts[m.me];
                m.order(OrderKind::Move, at.x + 60.0, at.z + 60.0, 0);
            }
            // fighters near a field let an extractor be placed there
            3 => {
                let at = t.mark(&m).unwrap();
                let ids = fighters(&m);
                m.select(&ids, false);
                m.order(OrderKind::Move, at.0, at.1, 0);
                run_for(&mut m, 14.0, |_| false);
                build(&mut m, "extractor");
            }
            4 => build(&mut m, "shipyard"),
            5 => {
                if let Some(yard) = mine(&m, "shipyard") {
                    let id = m.sim.ships[yard].id;
                    let unit = m.sim.data.factions["concord"].units[0].clone();
                    m.issue(Action::Produce { id, unit });
                }
            }
            6 => {
                let at = t.mark(&m).unwrap();
                let ids = fighters(&m);
                m.select(&ids, false);
                m.order(OrderKind::Move, at.0, at.1, 0);
            }
            7 => build(&mut m, "lab"),
            8 => {
                for key in m.sim.data.upgrades.keys().cloned().collect::<Vec<_>>() {
                    if !key.starts_with("doctrine_") && m.sim.next_research(m.me, &key).3.is_empty() {
                        m.issue(Action::Research { key });
                        break;
                    }
                }
            }
            9 => build(&mut m, "pdturret"),
            10 => {
                let at = m.sim.setup.map.starts[m.me];
                m.issue(Action::Ability { x: at.x, z: at.z });
            }
            _ => {
                let nexus = t.mark(&m).unwrap();
                m.select_army();
                m.order(OrderKind::AttackMove, nexus.0, nexus.1, 0);
            }
        }
        // the program checks the step after every frame, so do the same here
        let mut advanced = t.update(&mut m, &cam);
        for _ in 0..(150.0 / DT) as usize {
            if advanced {
                break;
            }
            run_for(&mut m, DT, |_| false);
            advanced = t.update(&mut m, &cam);
        }
        if !advanced {
            break;
        }
    }
    check(t.index >= STEPS, &format!("tutorial can be completed (reached step {} of {STEPS})", t.index.min(STEPS) + usize::from(t.index < STEPS)), failures);
    run_for(&mut m, 2.0, |_| false);
    check(m.check_end() == Some(true), "tutorial ends in victory", failures);
}

fn custom(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    let mut weapons = indexmap::IndexMap::new();
    let mut w = data.weapons.values().next().unwrap().clone();
    w.damage = 9999.0;
    w.effects.pierce = true;
    weapons.insert("w_abc123".to_string(), crate::editors::clean_weapon(&w));
    check(weapons["w_abc123"].damage == 400.0, "an over-strong weapon is held to the limit", failures);
    let spec = ShipSpec { name: "Test".into(), faction: "concord".into(), role: "interceptor".into(), guns: vec!["w_abc123".into(); 8], ..ShipSpec::default() };
    let mut ship = make_ship(data, &spec, &weapons);
    ship.model = "s_abc123".into();
    let mut c = crate::sim::Custom::default();
    c.weapons = weapons;
    c.ships.insert("s_abc123".into(), ship);
    let cleaned = clean_custom(data, &c);
    let again = clean_custom(data, &cleaned);
    check(serde_json::to_string(&cleaned).unwrap() == serde_json::to_string(&again).unwrap(), "cleaning custom content twice changes nothing", failures);
    let mut d = draft(data, store, "selftest");
    d.slots[0].control = "ai".into();
    let mut setup = make_setup(data, store, &d, Mode::War);
    setup.custom = cleaned;
    let mut sim = Sim::new(data.clone(), setup);
    let ty = sim.type_of["s_abc123"];
    sim.spawn(0, ty, 0.0, 0.0, 0.0);
    sim.spawn(1, sim.type_of["needle"], 30.0, 0.0, 0.0);
    for _ in 0..300 {
        sim.step(&[]);
    }
    check(sim.ships.iter().all(|s| s.x.is_finite() && s.hull.is_finite()), "a custom ship fights without breaking the simulation", failures);
    let mut huge = ShipSpec { name: "Huge".into(), faction: "dominion".into(), role: "capital".into(), ..ShipSpec::default() };
    huge.design = crate::data::Design { size: 99.0, length: 99.0, width: 99.0, sweep: 99.0, engines: 99, pods: 99, wings2: "xwing".into(), tower: "spire".into(), engine_layout: "ring".into(), ..Default::default() };
    let big = make_ship(data, &huge, &Default::default());
    let usual = make_ship(data, &ShipSpec { faction: "dominion".into(), role: "capital".into(), ..ShipSpec::default() }, &Default::default());
    let mesh = crate::editors::custom_model(big.design.as_ref().unwrap(), big.radius, true);
    check(big.radius <= usual.radius * 1.61 && big.hull > usual.hull && mesh.data.iter().all(|v| v.is_finite()), "the largest possible design stays within limits", failures);
    let mut ruled = make_setup(data, store, &d, Mode::War);
    ruled.rules = crate::sim::Rules { alloy: 3000.0, income: 9999.0, squads: 99.0, bonus: vec![150.0, f64::NAN], ..Default::default() };
    let start = Sim::new(data.clone(), ruled);
    check(start.players[0].alloy == 4500.0 && start.players[1].alloy == 3000.0 && start.players[0].econ == 6.0 && start.ships.iter().filter(|s| s.p == 0 && !s.def.structure).count() >= 6, "match rules set the start, with out-of-range values held to the limit", failures);
    let map = clean_map(&data.maps["maelstrom"]);
    check(map.starts.len() == 8 && map.nodes.len() == data.maps["maelstrom"].nodes.len(), "a built-in map survives cleaning", failures);
    let whole = data.maps.values().all(|m| {
        let c = clean_map(m);
        c.starts.len() == m.starts.len() && c.nodes.len() == m.nodes.len() && c.objectives.len() == m.objectives.len() && c.size == m.size
    });
    check(whole && data.maps.len() >= 15, "every built-in map comes through cleaning whole", failures);
    let _ = Editors::new(data.clone(), store.clone());
}

/// repairs cost alloy, restore armour then hull, wait when poor and stop when done
fn repairs(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    use crate::sim::{Action, Command};
    let mut d = draft(data, store, "selftest");
    d.slots[0].control = "human".into();
    d.slots[1].control = "human".into();
    let mut sim = Sim::new(data.clone(), make_setup(data, store, &d, Mode::War));
    let nexus = (0..sim.ships.len()).find(|&i| sim.ships[i].p == 0 && sim.ships[i].def.u.kind == "nexus").unwrap();
    let ship = (0..sim.ships.len()).find(|&i| sim.ships[i].p == 0 && !sim.ships[i].def.structure).unwrap();
    let (nid, sid) = (sim.ships[nexus].id, sim.ships[ship].id);
    for &i in &[nexus, ship] {
        let s = &mut sim.ships[i];
        s.hull *= 0.4;
        s.armor *= 0.3;
    }
    // a damaged commander ship is not mended by itself
    sim.players[0].alloy = 5000.0;
    for _ in 0..60 {
        sim.step(&[]);
    }
    let (hull_before, spent_from) = (sim.ships[ship].hull, sim.players[0].alloy);
    check(sim.ships[nexus].hull < sim.ships[nexus].def.u.hull * 0.5, "damage stays until a repair is ordered", failures);
    sim.step(&[Command { p: 0, action: Action::Repair { ids: vec![nid, sid], on: true } }]);
    for _ in 0..30 * 60 {
        sim.step(&[]);
    }
    let (n, s) = (&sim.ships[nexus], &sim.ships[ship]);
    check(n.hull >= n.def.u.hull - 0.01 && n.armor >= n.def.u.armor - 0.01 && s.hull > hull_before && !n.repairing, "a repair order restores armour and hull, then stops", failures);
    check(sim.players[0].alloy < spent_from, "repairs cost alloy", failures);
    // with no alloy nothing is mended
    let s = &mut sim.ships[ship];
    s.hull *= 0.5;
    s.armor *= 0.5;
    sim.players[0].alloy = 0.0;
    let hurt = sim.ships[ship].hull;
    sim.step(&[Command { p: 0, action: Action::Repair { ids: vec![sid], on: true } }]);
    for _ in 0..300 {
        sim.step(&[]);
        sim.players[0].alloy = 0.0;
    }
    check(sim.ships[ship].hull <= hurt + 0.001, "repairs wait while there is no alloy", failures);
    // another player's order does nothing
    let hull = sim.ships[ship].hull;
    sim.players[0].alloy = 5000.0;
    sim.step(&[Command { p: 1, action: Action::Repair { ids: vec![sid], on: false } }]);
    check(sim.ships[ship].repairing && sim.ships[ship].hull >= hull, "only the owner can order repairs", failures);
}

/// teammates can build off each other's buildings, unless the rule is off
/// selling returns half the cost, and the headquarters cannot be sold
fn selling(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    use crate::sim::{Action, Command};
    let mut d = draft(data, store, "selftest");
    d.slots[0].control = "human".into();
    d.slots[1].control = "human".into();
    let mut sim = Sim::new(data.clone(), make_setup(data, store, &d, Mode::War));
    let nexus = (0..sim.ships.len()).find(|&i| sim.ships[i].p == 0 && sim.ships[i].def.u.kind == "nexus").unwrap();
    let (x, z, nid) = (sim.ships[nexus].x, sim.ships[nexus].z, sim.ships[nexus].id);
    sim.players[0].alloy = 5000.0;
    sim.players[0].flux = 2000.0;
    sim.step(&[Command { p: 0, action: Action::Build { kind: "pdturret".into(), x: x + 60.0, z } }]);
    for _ in 0..30 * 60 {
        sim.step(&[]);
    }
    let Some(t) = (0..sim.ships.len()).find(|&i| sim.ships[i].alive && sim.ships[i].p == 0 && sim.ships[i].def.u.kind == "defence") else {
        check(false, "a building was put up to be sold", failures);
        return;
    };
    let (tid, cost) = (sim.ships[t].id, sim.ships[t].def.u.cost.unwrap_or_default());
    let before = sim.players[0].alloy;
    sim.step(&[Command { p: 1, action: Action::Sell { ids: vec![tid] } }]);
    check(sim.get(tid).is_some_and(|i| sim.ships[i].alive), "only the owner can sell a building", failures);
    sim.step(&[Command { p: 0, action: Action::Sell { ids: vec![tid, nid] } }]);
    check(sim.get(tid).is_none_or(|i| !sim.ships[i].alive) && sim.get(nid).is_some_and(|i| sim.ships[i].alive), "a building is sold but the headquarters stays", failures);
    check((sim.players[0].alloy - before - (cost.alloy * 0.5).floor()).abs() < 20.0, "selling returns half the cost", failures);
}

fn allies(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    let mut d = draft(data, store, "selftest");
    d.slots[0].control = "human".into();
    d.slots[1].control = "human".into();
    d.slots[1].team = d.slots[0].team;
    let mut setup = make_setup(data, store, &d, Mode::War);
    let mut results = Vec::new();
    for allies in [1.0, 0.0] {
        setup.rules.allies = allies;
        let mut sim = Sim::new(data.clone(), setup.clone());
        let nexus = (0..sim.ships.len()).find(|&i| sim.ships[i].p == 0 && sim.ships[i].def.u.kind == "nexus").unwrap();
        let (x, z) = (sim.ships[nexus].x, sim.ships[nexus].z);
        let ty = sim.type_of["pdturret"];
        // a spot beside the first player's nexus and far from the second player's own buildings
        let near_mate = sim.placement(1, ty, x + 60.0, z).ok;
        results.push(near_mate);
    }
    check(results[0] && !results[1], "teammates build off each other's buildings only when the rule is on", failures);
}

/// run sessions until a condition holds
fn pump(data: &Data, menu: &Menu, sessions: &mut [Session], events: &mut Vec<NetEvent>, mut until: impl FnMut(&[Session], &[NetEvent]) -> bool) -> bool {
    for _ in 0..600 {
        for s in sessions.iter_mut() {
            events.extend(s.poll(data, menu));
        }
        if until(sessions, events) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    false
}

fn online(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    let menu = Menu { data: data.clone(), store: store.clone(), drafts: [None, None], warning: String::new() };
    // one packet in five is thrown away, as on a poor connection
    crate::udp::LOSS.store(20, std::sync::atomic::Ordering::Relaxed);
    let host = match Session::host_on("127.0.0.1", data, &menu, "Host", 47777) {
        Ok(s) => s,
        Err(e) => return check(false, &e, failures),
    };
    let mut sessions = vec![host, Session::join("Guest", "127.0.0.1:47777"), Session::join("Third", "127.0.0.1:47777")];
    let mut events = Vec::new();
    // the default map has two places, so the third player must be turned away
    let refused = pump(data, &menu, &mut sessions, &mut events, |s, _| s[1..].iter().any(|g| g.status.starts_with("Refused")));
    check(refused, "a full lobby turns the extra player away", failures);
    if sessions[1].status.starts_with("Refused") {
        sessions.swap(1, 2);
    }
    sessions.truncate(2);
    sessions[1].chat("hello from the guest");
    pump(data, &menu, &mut sessions, &mut events, |_, _| false);

    let mut d = draft(data, store, "skirmish");
    d.slots[0].control = "human".into();
    d.slots[1].control = "net".into();
    let setup = make_setup(data, store, &d, Mode::War);
    let Some(host_setup) = sessions[0].start(data, setup) else { return check(false, "the host can start", failures) };
    events.clear();
    let started = pump(data, &menu, &mut sessions, &mut events, |_, e| !e.is_empty());
    check(started, "the guest receives the match", failures);
    let Some(NetEvent::Start { setup: guest_setup, me }) = events.pop() else { return };
    let mut sims = [Sim::new(data.clone(), host_setup), Sim::new(data.clone(), *guest_setup)];
    sessions[1].loaded();
    let players = [0, me];
    let mut marks: [Vec<(u64, u32)>; 2] = Default::default();
    // thirty seconds of play with orders from both sides
    for frame in 0..1800 {
        if frame % 200 == 100 {
            for (k, s) in sessions.iter_mut().enumerate() {
                let p = players[k];
                let ids: Vec<u32> = sims[k].ships.iter().filter(|x| x.p == p && !x.def.structure).map(|x| x.id).collect();
                let at = if frame < 900 { (0.0, 80.0) } else { (0.0, -80.0) };
                s.issue(Command { p, action: Action::AttackMove { ids, x: at.0, z: at.1 } });
                let start = sims[k].setup.map.starts[p];
                s.issue(Command { p, action: Action::Ability { x: start.x, z: start.z } });
            }
        }
        for k in 0..2 {
            events.extend(sessions[k].poll(data, &menu));
            let sim = &mut sims[k];
            let marks = &mut marks[k];
            sessions[k].advance(1.0 / 60.0, |commands, _| {
                sim.step(commands);
                if sim.tick % 90 == 0 {
                    marks.push((sim.tick, sim.hash()));
                }
                sim.hash()
            });
        }
        // paced like a real match, so that a lost packet has time to be sent again
        std::thread::sleep(Duration::from_millis(14));
    }
    let shared = marks[0].iter().zip(&marks[1]).count();
    let same = marks[0].iter().zip(&marks[1]).all(|(a, b)| a == b);
    check(shared >= 5 && same, &format!("host and guest stay identical ({shared} checkpoints, ticks {} and {})", sims[0].tick, sims[1].tick), failures);
    // drop the guest: the host should have them resign
    sessions.truncate(1);
    for _ in 0..200 {
        events.extend(sessions[0].poll(data, &menu));
        sessions[0].advance(1.0 / 60.0, |commands, _| {
            sims[0].step(commands);
            sims[0].hash()
        });
        std::thread::sleep(Duration::from_millis(2));
    }
    check(!sims[0].players[me].alive, "a player who disconnects is removed from the match", failures);
}

/// a dedicated server: two players join, the match starts by itself, everyone stays in step, and a new lobby opens afterwards
fn dedicated(data: &Rc<Data>, store: &Store, failures: &mut Vec<String>) {
    use crate::server::{Config, Server};
    let config = Config { bind: "127.0.0.1".into(), port: 17_888, map: "duel".into(), players: 2, min_players: 2, countdown: 1.0, reset_after: 1.0, log: String::new(), ..Config::default() };
    let Ok(mut server) = Server::new(config, data.clone(), store.clone(), true) else { return check(false, "the dedicated server opens its lobby", failures) };
    let menu = Menu { data: data.clone(), store: store.clone(), drafts: [None, None], warning: String::new() };
    let mut guests = [Session::join("Ann", "127.0.0.1:17888"), Session::join("Bo", "127.0.0.1:17888")];
    let mut starts: Vec<(Box<crate::sim::Setup>, usize)> = Vec::new();
    let mut waited = 0;
    while starts.len() < 2 && waited < 1500 {
        server.tick(0.02);
        for (k, g) in guests.iter_mut().enumerate() {
            for e in g.poll(data, &menu) {
                let NetEvent::Start { setup, me } = e;
                starts.push((setup, me));
                let _ = k;
            }
        }
        std::thread::sleep(Duration::from_millis(5));
        waited += 1;
    }
    check(starts.len() == 2 && server.playing(), "the server starts the match once its players are in", failures);
    if starts.len() < 2 {
        return;
    }
    // the guests get places in the order they started; match each to its session by the place it was given
    let mut order = [0usize, 1];
    for (k, g) in guests.iter_mut().enumerate() {
        g.loaded();
        let _ = k;
    }
    let mut sims: Vec<Sim> = starts.iter().map(|(s, _)| Sim::new(data.clone(), (**s).clone())).collect();
    let mut marks: [Vec<(u64, u32)>; 2] = Default::default();
    for _ in 0..1500 {
        server.tick(1.0 / 60.0);
        for k in 0..2 {
            let _ = guests[k].poll(data, &menu);
            let (sim, mark) = (&mut sims[k], &mut marks[k]);
            guests[k].advance(1.0 / 60.0, |commands, _| {
                sim.step(commands);
                if sim.tick % 90 == 0 {
                    mark.push((sim.tick, sim.hash()));
                }
                sim.hash()
            });
        }
        std::thread::sleep(Duration::from_millis(14));
    }
    order.sort_unstable();
    let shared = marks[0].len().min(marks[1].len());
    let same = marks[0].iter().zip(&marks[1]).all(|(a, b)| a == b);
    let at = server.sim.as_ref().map_or(0, |s| s.tick);
    check(shared >= 5 && same && at > 600, &format!("players and server stay in step ({shared} checkpoints, server at tick {at})"), failures);
    // everyone leaves: the server notices and opens a fresh lobby
    drop(guests);
    let mut back = false;
    for _ in 0..600 {
        server.tick(0.02);
        std::thread::sleep(Duration::from_millis(10));
        if !server.playing() && server.session_open() {
            back = true;
            break;
        }
    }
    check(back && server.matches == 1, "the server opens a new lobby when the players are gone", failures);
}

pub fn run() {
    let data = Rc::new(Data::load());
    let store = Store::open();
    let mut failures = Vec::new();
    tutorial(&data, &mut failures);
    custom(&data, &store, &mut failures);
    repairs(&data, &store, &mut failures);
    allies(&data, &store, &mut failures);
    selling(&data, &store, &mut failures);
    online(&data, &store, &mut failures);
    dedicated(&data, &store, &mut failures);
    let _: Option<Setup> = None;
    println!("{}", if failures.is_empty() { "all checks passed".to_string() } else { format!("{} failed", failures.len()) });
    std::process::exit(i32::from(!failures.is_empty()));
}
