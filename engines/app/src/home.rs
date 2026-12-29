//! Where the app keeps its data.
use crate::{
    fault::Res,
    paths::{dirname, join, resolve, SEPARATOR, WINDOWS},
};
use rusqlite::{Connection, OpenFlags};
use std::{collections::BTreeMap, env, fs, path::Path, time::Duration};

pub fn there(path: &str) -> bool {
    Path::new(path).exists()
}
/// Only for the user. Windows gives a folder in the home folder these rights by itself.
pub fn private(path: &str, mode: u32) -> std::io::Result<()> {
    #[cfg(unix)]
    fs::set_permissions(path, std::os::unix::fs::PermissionsExt::from_mode(mode))?;
    #[cfg(not(unix))]
    let _ = (path, mode);
    Ok(())
}
/// Copies the databases of the earlier folder. SQLite makes the copies, so this is safe while an
/// older version is still running. The earlier folder is never changed.
fn adopt(from: &str, home: &str) -> Res<()> {
    let names = ["agents.db", "local-mcps.db", "meter.db"];
    let names: Vec<_> = names.into_iter().filter(|name| there(&join(&[from, name]))).collect();
    if names.is_empty() {
        return Ok(());
    }
    let temp = format!("{home}-{}", random(3));
    fs::create_dir(&temp)?;
    let copied = || -> Res<()> {
        private(&temp, 0o700)?;
        for name in names {
            let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
            let db = Connection::open_with_flags(join(&[from, name]), flags)?;
            db.busy_timeout(Duration::from_secs(5))?;
            let copy = join(&[&temp, name]);
            db.execute("VACUUM INTO ?", [&copy])?;
            private(&copy, 0o600)?;
        }
        // All files appear at once, so nobody can see half of the data.
        Ok(fs::rename(&temp, home)?)
    };
    copied().or_else(|e| {
        let _ = fs::remove_dir_all(&temp);
        // Another process was faster. Its copy is as good as this one.
        if there(home) {
            Ok(())
        } else {
            Err(e)
        }
    })
}
/// Who runs this program, where the settings are and what the environment says. Everything that
/// depends on it gets it from here, so that a test can have surroundings of its own.
#[derive(Clone, Debug)]
pub struct World {
    /// This program. The others of this app lie beside it.
    pub app: String,
    pub home: String,
    /// Where this app keeps its data. `FLEDGENT_HOME` moves it.
    pub data: String,
    /// By their name without capital letters that do not matter, with the name as it was given.
    vars: BTreeMap<String, (String, String)>,
}
/// Windows does not care about capital letters in the name of a variable.
fn plain(name: &str) -> String {
    if WINDOWS {
        name.to_uppercase()
    } else {
        name.to_owned()
    }
}
impl World {
    pub fn now() -> Res<Self> {
        let home = env::home_dir().map(|dir| crate::paths::shown(&dir)).unwrap_or_default();
        let text = |v: std::ffi::OsString| v.to_string_lossy().into_owned();
        let mut world = Self::new(home, env::vars_os().map(|(k, v)| (text(k), text(v))))?;
        world.app = crate::paths::shown(&env::current_exe()?);
        Ok(world)
    }
    pub fn new(home: String, vars: impl IntoIterator<Item = (String, String)>) -> Res<Self> {
        let vars = vars.into_iter().map(|(k, v)| (plain(&k), (k, v))).collect();
        let app = join(&[&home, "app", "fledgent-app"]);
        let mut world = World { app, data: join(&[&home, ".fledgent"]), home, vars };
        match world.var("FLEDGENT_HOME") {
            Some(dir) => world.data = resolve(&[dir]),
            None if !there(&world.data) => adopt(&world.earlier(), &world.data)?,
            None => {}
        }
        Ok(world)
    }
    /// The data folder from when the app was called RepoAgent.
    fn earlier(&self) -> String {
        join(&[&self.home, ".repoagent-ts"])
    }
    /// An empty variable is the same as none.
    pub fn var(&self, name: &str) -> Option<&str> {
        self.vars.get(&plain(name)).map(|(_, v)| v.as_str()).filter(|v| !v.is_empty())
    }
    /// The same surroundings without one variable.
    pub fn without(mut self, name: &str) -> Self {
        self.vars.remove(&plain(name));
        self
    }
    pub fn is(&self, name: &str, value: &str) -> bool {
        self.var(name) == Some(value)
    }
    /// The folder in a variable, or this one in the home folder.
    fn folder(&self, name: &str, usual: &str) -> String {
        self.var(name).map_or_else(|| join(&[&self.home, usual]), str::to_owned)
    }
    pub fn claude(&self) -> String {
        self.folder("CLAUDE_CONFIG_DIR", ".claude")
    }
    /// What Claude Code knows about each project, with the MCP servers of the user.
    pub fn claude_state(&self) -> String {
        join(&[self.var("CLAUDE_CONFIG_DIR").unwrap_or(&self.home), ".claude.json"])
    }
    pub fn codex(&self) -> String {
        self.folder("CODEX_HOME", ".codex")
    }
    pub fn opencode(&self) -> String {
        join(&[&self.folder("XDG_CONFIG_HOME", ".config"), "opencode"])
    }
    pub fn freehand(&self) -> String {
        self.folder("FREEHAND_HOME", ".freehand")
    }
    pub fn temp(&self) -> String {
        let names = if WINDOWS { ["TEMP", "TMP", ""] } else { ["TMPDIR", "TMP", "TEMP"] };
        let named = names.iter().find_map(|name| self.var(name));
        let usual = || match self.var("SystemRoot") {
            Some(system) => join(&[system, "temp"]),
            None => "/tmp".to_owned(),
        };
        let dir = named.map_or_else(usual, str::to_owned);
        if dir.len() > 3 {
            dir.trim_end_matches(['/', SEPARATOR]).to_owned()
        } else {
            dir
        }
    }
    /// All variables, for a program that gets a few others.
    pub fn vars(&self) -> impl Iterator<Item = (&str, &str)> {
        self.vars.values().map(|(k, v)| (&**k, &**v))
    }
    /// One of the other programs of this app.
    pub fn sibling(&self, name: &str) -> String {
        let end = if WINDOWS { ".exe" } else { "" };
        join(&[&dirname(&self.app), &format!("fledgent-{name}{end}")])
    }
    /// The private Python of `scripts/setup-engine.mjs`. That of the earlier folder still works.
    pub fn private_python(&self) -> Option<String> {
        let file = if WINDOWS { "python/Scripts/python.exe" } else { "python/bin/python" };
        let mut dirs = vec![self.data.clone()];
        if self.var("FLEDGENT_HOME").is_none() {
            dirs.push(self.earlier());
        }
        dirs.iter().map(|dir| join(&[dir, file])).find(|file| there(file))
    }
}
pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the system has random numbers");
    bytes
}
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
/// Twice as many signs as `bytes`.
pub fn random(bytes: usize) -> String {
    hex(&random_bytes::<32>()[..bytes])
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn data_of_the_earlier_name_is_copied_once() {
        let desk = Desk::new("adopt");
        let (from, to) = (desk.at("old"), desk.at("new"));
        fs::create_dir(&from).unwrap();
        assert!(adopt(&from, &to).is_ok() && !there(&to));
        let db = Connection::open(join(&[&from, "agents.db"])).unwrap();
        db.execute_batch("CREATE TABLE a(b); INSERT INTO a VALUES(7)").unwrap();
        adopt(&from, &to).unwrap();
        let copy = Connection::open(join(&[&to, "agents.db"])).unwrap();
        assert_eq!(copy.query_row("SELECT b FROM a", [], |r| r.get::<_, i64>(0)), Ok(7));
        assert_eq!(fs::read_dir(&desk.0).unwrap().count(), 2);
        // Another program has made the folder in the meantime.
        fs::write(join(&[&to, "own"]), "").unwrap();
        assert!(adopt(&from, &to).is_ok() && there(&join(&[&to, "own"])));
        assert_eq!(fs::read_dir(&desk.0).unwrap().count(), 2);
    }
    #[test]
    fn a_variable_can_move_the_folders() {
        let desk = Desk::new("world");
        let vars = |all: &[(&str, &str)]| {
            let all = all.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect::<Vec<_>>();
            World::new(desk.0.clone(), all).unwrap()
        };
        let w = vars(&[("CODEX_HOME", "")]);
        assert_eq!((w.data.clone(), w.codex()), (desk.at(".fledgent"), desk.at(".codex")));
        assert_eq!((w.claude(), w.claude_state()), (desk.at(".claude"), desk.at(".claude.json")));
        let other = desk.at("x");
        let w = vars(&[("FLEDGENT_HOME", &other), ("CLAUDE_CONFIG_DIR", &other)]);
        assert_eq!((w.data.clone(), w.claude()), (other.clone(), other));
        assert_eq!(w.claude_state(), desk.at("x/.claude.json"));
        assert_eq!(vars(&[("Path", "a")]).var("PATH").is_some(), WINDOWS);
    }
    #[test]
    fn random_texts_are_different() {
        assert_eq!(random(12).len(), 24);
        assert_ne!(random(12), random(12));
        assert_eq!(hex(&[0, 171]), "00ab");
    }
}
