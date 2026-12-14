//! Runs computer-vs-computer matches and prints state fingerprints, to compare with the browser game.
use crate::data::Data;
use crate::sim::{Action, Command, Setup, Sim};
use serde_json::json;
use std::rc::Rc;

#[derive(serde::Deserialize)]
struct Case {
    setup: Setup,
    ticks: u32,
    every: u32,
    /// treat every player as a person for large ships, and drop them in at once
    #[serde(default)]
    warp: bool,
}

pub fn run(path: &str) {
    let text = std::fs::read_to_string(path).expect("cannot read cases");
    let cases: Vec<Case> = serde_json::from_str(&text).expect("bad cases");
    let data = Rc::new(Data::load());
    let mut out = Vec::new();
    for case in cases {
        let start = std::time::Instant::now();
        let mut sim = Sim::new(data.clone(), case.setup);
        let mut hashes = Vec::new();
        let mut i = 0;
        let mut warped = 0;
        if case.warp {
            for pl in &mut sim.players {
                pl.control = "net".into();
            }
        }
        while i < case.ticks && sim.winner == -1 {
            let mut cmds = Vec::new();
            for pl in &sim.players {
                if let Some(&(ty, _)) = pl.reserve.first() {
                    let at = sim.setup.map.starts[pl.id];
                    cmds.push(Command { p: pl.id, action: Action::Warpin { unit: sim.base[ty].id.clone(), x: at.x * 0.3, z: at.z * 0.3 } });
                }
            }
            warped += cmds.len();
            sim.step(&cmds);
            i += 1;
            if i % case.every == 0 {
                hashes.push(sim.hash());
            }
        }
        out.push(json!({ "ticks": i, "winner": sim.winner, "ships": sim.ships.len(), "warped": warped, "hashes": hashes, "ms": start.elapsed().as_secs_f64() * 1000.0 / i.max(1) as f64 }));
    }
    println!("{}", serde_json::to_string(&out).unwrap());
}

/// one summary per model: vertex count and weighted sums, to compare with the browser game
pub fn meshes() {
    use crate::{meshes, structures};
    let data = Data::load();
    let sum = |d: &[f32]| {
        let mut s = [0.0f64; 3];
        for (i, v) in d.iter().enumerate() {
            s[0] += *v as f64;
            s[1] += (*v as f64).abs();
            s[2] += *v as f64 * ((i % 97) as f64);
        }
        (d.len() / 7, s)
    };
    let mut out = serde_json::Map::new();
    let mut add = |name: String, d: &[f32]| {
        out.insert(name, json!(sum(d)));
    };
    for detail in [true, false] {
        for name in meshes::ship_names().into_iter().filter(|n| !n.starts_with("kit")) {
            add(format!("{name} {detail}"), &meshes::build_ship(name, detail, data.ships[name].radius).data);
        }
        for name in meshes::KIT_MODELS {
            add(format!("{name} {detail}"), &meshes::build_ship(name, detail, 4.0).data);
        }
        for faction in data.factions.keys() {
            for name in structures::STRUCTURE_MODELS {
                add(format!("{name}_{faction} {detail}"), &structures::build(name, faction, detail).data);
            }
        }
    }
    for (seed, depth) in [(3.0, 1), (11.0, 3), (29.0, 2), (47.0, 1)] {
        add(format!("rock {seed} {depth}"), &meshes::rock(seed, depth).data);
    }
    println!("{}", serde_json::Value::Object(out));
}
