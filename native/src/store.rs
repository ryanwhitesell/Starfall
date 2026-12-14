//! Settings and saved creations, as small JSON files in a "starfall-save" folder beside the program.
use serde::{de::DeserializeOwned, Serialize};
use std::path::PathBuf;

#[derive(Clone)]
pub struct Store {
    dir: PathBuf,
}

impl Store {
    pub fn open() -> Store {
        let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|p| p.join("starfall-save")));
        let usable = |d: &PathBuf| std::fs::create_dir_all(d).is_ok() && std::fs::write(d.join(".check"), b"ok").is_ok();
        let dir = match beside {
            Some(d) if usable(&d) => d,
            // installed somewhere read-only: fall back to the user's own folder
            _ => user_folder(),
        };
        let _ = std::fs::create_dir_all(&dir);
        Store { dir }
    }
    pub fn get<T: DeserializeOwned>(&self, key: &str) -> Option<T> {
        let text = std::fs::read_to_string(self.dir.join(format!("{key}.json"))).ok()?;
        serde_json::from_str(&text).ok()
    }
    pub fn get_or<T: DeserializeOwned>(&self, key: &str, fallback: T) -> T {
        self.get(key).unwrap_or(fallback)
    }
    pub fn set<T: Serialize>(&self, key: &str, value: &T) {
        if let Ok(text) = serde_json::to_string(value) {
            let _ = std::fs::write(self.dir.join(format!("{key}.json")), text);
        }
    }
}

/// `balance.json` beside the program, read again for every match
pub fn balance() -> crate::tech::Balance {
    let file = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("balance.json")));
    let read = file.and_then(|f| std::fs::read_to_string(f).ok());
    read.and_then(|t| serde_json::from_str::<crate::tech::Balance>(&t).ok()).unwrap_or_default().clean()
}

/// where to keep files when the program's own folder cannot be written to
fn user_folder() -> PathBuf {
    let env = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from);
    if cfg!(windows) {
        env("APPDATA").unwrap_or_else(std::env::temp_dir).join("StarfallReach")
    } else {
        let data = env("XDG_DATA_HOME").or_else(|| env("HOME").map(|h| h.join(".local/share")));
        data.unwrap_or_else(std::env::temp_dir).join("starfall-reach")
    }
}
