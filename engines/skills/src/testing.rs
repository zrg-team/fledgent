//! Folders for the tests of this program.
use crate::places::Homes;
use std::{
    fs,
    path::{Path, PathBuf},
};

pub struct Temp(pub PathBuf);
impl Temp {
    pub fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("ra skills {name} {}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Temp(dir)
    }
    /// An empty repo and the settings folders of a user next to it.
    pub fn repo(&self) -> (PathBuf, Homes) {
        let at = |name: &str| {
            let dir = self.0.join(name);
            fs::create_dir_all(&dir).unwrap();
            dir
        };
        let text = |p: PathBuf| p.to_string_lossy().into_owned();
        let homes = Homes {
            home: text(at("home")),
            claude: text(at("home/.claude")),
            codex: text(at("home/.codex")),
            opencode: text(at("home/.config/opencode")),
        };
        (at("repo"), homes)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
pub fn write_skill(dir: &Path, name: &str, more: &str) {
    fs::create_dir_all(dir).unwrap();
    let steps = "1. Open the page and compare it with the design.\n".repeat(6);
    let text = format!("---\nname: {name}\ndescription: Checks each screen for contrast and spacing. Use when you change a component.\n---\n# Steps\n\n{steps}{more}");
    fs::write(dir.join("SKILL.md"), text).unwrap();
}
/// Windows only lets some users make links. False when this one may not.
pub fn link(to: &Path, at: &Path) -> bool {
    #[cfg(unix)]
    return std::os::unix::fs::symlink(to, at).is_ok();
    #[cfg(windows)]
    return std::os::windows::fs::symlink_dir(to, at).is_ok();
}
