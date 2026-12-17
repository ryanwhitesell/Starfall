//! Updates from GitHub. Every push to the main branch is built by
//! .github/workflows/build.yml and published as the "latest-build" release, with a
//! version.json naming the commit and the SHA-256 of each file. Nothing is fetched
//! until the player asks, and nothing is replaced until every download has checked out.
use crate::menu::{panel, title, wide_button, AppAction, Screen};
use egui::{Color32, RichText};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::mpsc::{channel, Receiver};

const RELEASE: &str = "https://github.com/ryanwhitesell/Starfall/releases/download/latest-build/";
/// the commit this copy was built from; unset in ordinary developer builds
const COMMIT: Option<&str> = option_env!("STARFALL_COMMIT");
/// the program in the release, and the pages that sit beside it
const PROGRAM: &str = if cfg!(windows) { "starfall-windows.exe" } else { "starfall-linux" };
const PAGES: [&str; 2] = ["starfall.html", "starfall-designer.html"];

#[derive(Deserialize, Clone)]
pub struct Manifest {
    pub commit: String,
    pub date: String,
    pub subject: String,
    pub files: std::collections::HashMap<String, String>,
}

impl Manifest {
    pub fn is_current(&self) -> bool {
        COMMIT == Some(self.commit.as_str())
    }

    pub fn label(&self) -> String {
        format!("{}  ·  {}  ·  {}", self.commit.get(..7).unwrap_or(&self.commit), self.date, self.subject)
    }
}

fn release() -> String {
    // test builds only: point the updater at a local server
    #[cfg(feature = "update-test")]
    if let Ok(url) = std::env::var("STARFALL_UPDATE_URL") {
        return url;
    }
    RELEASE.into()
}

/// download with the system's own curl, so the game needs no web library
fn fetch(name: &str, to: Option<&Path>) -> Result<Vec<u8>, String> {
    // the full path: a curl.exe lying beside the game must never be picked up
    #[cfg(windows)]
    let mut curl = {
        use std::os::windows::process::CommandExt;
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        let mut c = Command::new(Path::new(&root).join("System32").join("curl.exe"));
        c.creation_flags(0x0800_0000); // no console window
        c
    };
    #[cfg(not(windows))]
    let mut curl = Command::new("curl");
    let protocols = if cfg!(feature = "update-test") { "=https,http" } else { "=https" };
    curl.args(["-fsSL", "--proto", protocols, "--proto-redir", protocols, "--connect-timeout", "15", "--max-time", "600"]);
    if let Some(path) = to {
        curl.arg("-o").arg(path);
    }
    let out = curl.arg(format!("{}{name}", release())).output().map_err(|e| format!("cannot run curl: {e}"))?;
    if out.status.success() {
        Ok(out.stdout)
    } else {
        let why = String::from_utf8_lossy(&out.stderr);
        Err(format!("could not reach GitHub ({})", why.trim()))
    }
}

pub fn check() -> Result<Manifest, String> {
    serde_json::from_slice(&fetch("version.json", None)?).map_err(|e| format!("the update information is damaged: {e}"))
}

fn beside(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    path.with_file_name(name)
}

/// replace the program at `exe` and the pages next to it
pub fn install(manifest: &Manifest, exe: &Path) -> Result<(), String> {
    let folder = exe.parent().ok_or("cannot find the game's folder")?;
    let mut files = vec![(PROGRAM, exe.to_path_buf())];
    files.extend(PAGES.iter().map(|&p| (p, folder.join(p))));
    let downloaded = files.iter().try_for_each(|(name, target)| {
        let wanted = manifest.files.get(*name).ok_or_else(|| format!("the release is missing {name}"))?;
        let new = beside(target, ".new");
        fetch(name, Some(&new))?;
        let bytes = std::fs::read(&new).map_err(|e| format!("cannot write to the game's folder: {e}"))?;
        let got: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
        if !got.eq_ignore_ascii_case(wanted) {
            return Err("a download did not match; a new version may be publishing, so try again in a few minutes".into());
        }
        // a program has to be allowed to run
        #[cfg(unix)]
        if *name == PROGRAM {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&new, std::fs::Permissions::from_mode(0o755)).map_err(|e| format!("cannot make the new program runnable: {e}"))?;
        }
        Ok(())
    });
    if let Err(error) = downloaded {
        for (_, target) in &files {
            let _ = std::fs::remove_file(beside(target, ".new"));
        }
        return Err(error);
    }
    // a running program cannot be overwritten, but it can be renamed
    let old = beside(exe, ".old");
    let _ = std::fs::remove_file(&old);
    std::fs::rename(exe, &old).map_err(|e| format!("cannot replace the program: {e}"))?;
    if let Err(e) = std::fs::rename(beside(exe, ".new"), exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(format!("cannot replace the program: {e}"));
    }
    for (name, target) in &files[1..] {
        std::fs::rename(beside(target, ".new"), target).map_err(|e| format!("the program was updated, but {name} was not: {e}"))?;
    }
    Ok(())
}

/// remove what an earlier update left behind
pub fn clean_up() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(beside(&exe, ".old"));
    }
}

/// `starfall --update`: the same steps without a window
pub fn command_line() {
    let result = std::env::current_exe().map_err(|e| e.to_string()).and_then(|exe| {
        let manifest = check()?;
        if manifest.is_current() {
            println!("already up to date: {}", manifest.label());
            return Ok(());
        }
        install(&manifest, &exe)?;
        println!("updated to {}", manifest.label());
        Ok(())
    });
    if let Err(error) = result {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

enum State {
    Idle,
    Checking,
    Found(Manifest),
    Installing,
    Installed,
    Failed(String),
}

pub struct Updater {
    state: State,
    news: Option<Receiver<State>>,
    /// remembered at start: after the swap the system may report the renamed file
    exe: Option<PathBuf>,
}

impl Updater {
    pub fn new() -> Updater {
        Updater { state: State::Idle, news: None, exe: std::env::current_exe().ok() }
    }

    fn work(&mut self, now: State, job: impl FnOnce() -> State + Send + 'static) {
        let (send, receive) = channel();
        std::thread::spawn(move || {
            let _ = send.send(job());
        });
        self.state = now;
        self.news = Some(receive);
    }

    pub fn screen(&mut self, ctx: &egui::Context, screen: &mut Screen, actions: &mut Vec<AppAction>) {
        if let Some(state) = self.news.as_ref().and_then(|r| r.try_recv().ok()) {
            self.state = state;
            self.news = None;
        }
        let dim = Color32::from_rgb(135, 148, 171);
        let mut next = None;
        panel(ctx, "update", 560.0, |ui| {
            title(ui, "Updates");
            let version = COMMIT.map_or("a developer build", |c| c.get(..7).unwrap_or(c));
            ui.label(RichText::new(format!("This copy: {version}")).color(dim));
            ui.add_space(8.0);
            {
                match &self.state {
                    State::Idle => {
                        ui.label("Looks on GitHub for a newer version. Your saved ships, weapons, maps and settings are kept.");
                        if wide_button(ui, "Check for updates") {
                            next = Some("check");
                        }
                    }
                    State::Checking => {
                        ui.label("Checking…");
                    }
                    State::Found(m) if m.is_current() => {
                        ui.label("You have the newest version.");
                        ui.label(RichText::new(m.label()).color(dim));
                    }
                    State::Found(m) => {
                        ui.label("A newer version is ready.");
                        ui.label(RichText::new(m.label()).color(dim));
                        ui.label("Everyone playing together online needs the same version.");
                        if wide_button(ui, "Download and install") {
                            next = Some("install");
                        }
                    }
                    State::Installing => {
                        ui.label("Downloading… this can take a minute.");
                    }
                    State::Installed => {
                        ui.label("Installed. Restart to play the new version.");
                        if wide_button(ui, "Restart now") {
                            next = Some("restart");
                        }
                    }
                    State::Failed(why) => {
                        ui.label(RichText::new(why).color(Color32::from_rgb(240, 120, 90)));
                        if wide_button(ui, "Try again") {
                            next = Some("check");
                        }
                    }
                }
            }
            ui.add_space(8.0);
            if wide_button(ui, "Back") {
                *screen = Screen::Main;
            }
        });
        match next {
            Some("check") => self.work(State::Checking, || check().map_or_else(State::Failed, State::Found)),
            Some("install") => {
                if let (State::Found(m), Some(exe)) = (&self.state, self.exe.clone()) {
                    let manifest = m.clone();
                    self.work(State::Installing, move || install(&manifest, &exe).map_or_else(State::Failed, |_| State::Installed));
                }
            }
            Some("restart") => match self.exe.as_ref().map(|exe| Command::new(exe).spawn()) {
                Some(Ok(_)) => actions.push(AppAction::Exit),
                _ => self.state = State::Failed("could not restart; close the game and open it again".into()),
            },
            _ => {}
        }
    }
}
