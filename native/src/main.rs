// no console window in the finished program
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(dead_code, deprecated, clippy::too_many_arguments)]
mod ai;
mod app;
mod data;
mod dmath;
mod editors;
mod fx;
mod game;
mod hud;
mod menu;
mod meshes;
mod net;
mod powers;
mod relay;
mod render;
mod scene;
mod selftest;
mod sim;
mod sound;
mod store;
mod structures;
mod tech;
mod tutorial;
mod udp;
mod verify;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let value = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    match args.first().map(String::as_str) {
        Some("--verify") => return verify::run(args.get(1).expect("--verify cases.json")),
        Some("--meshes") => return verify::meshes(),
        Some("--selftest") => return selftest::run(),
        // only the relay for browser players, with no window
        Some("--relay") => match relay::start(net::PORT) {
            Ok(_relay) => loop {
                std::thread::park();
            },
            Err(error) => {
                eprintln!("{error}");
                std::process::exit(1);
            }
        },
        _ => {}
    }
    let size = value("--size").and_then(|s| s.split_once('x').map(|(w, h)| (w.parse().unwrap_or(1440.0), h.parse().unwrap_or(900.0)))).unwrap_or((1440.0, 900.0));
    let shot = value("--shot").map(|path| (path, value("--frames").and_then(|f| f.parse().ok()).unwrap_or(90)));
    if let Err(error) = app::run(app::Options { size, demo: value("--demo"), shot }) {
        // there is no console in a release build, so leave a note beside the program
        let _ = std::fs::write("starfall-error.txt", &error);
        eprintln!("{error}");
        std::process::exit(1);
    }
}
