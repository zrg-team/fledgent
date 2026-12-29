//! Finds the programs that an app needs, such as ffmpeg or Blender. PATH alone is not enough:
//! some installers do not change it, and this app keeps the PATH it was started with.
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    env, fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const PATIENCE: Duration = Duration::from_secs(8);
/// How long an answer counts for a file that stays the same. A script can start something newer.
const FRESH: u64 = 86400;

/// The versions that programs told. Starting a dozen of them each time takes half a second.
#[derive(Default)]
pub struct Told {
    file: PathBuf,
    all: Mutex<HashMap<String, Version>>,
}
#[derive(Serialize, Deserialize, Clone, PartialEq)]
struct Version {
    /// The date and the size of the file. An update changes them.
    stamp: (u64, u64),
    at: u64,
    version: String,
}
fn seconds(at: SystemTime) -> u64 {
    at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}
impl Told {
    pub fn read(dir: &Path) -> Self {
        let file = dir.join("versions.json");
        let all = fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok());
        Told { file, all: Mutex::new(all.unwrap_or_default()) }
    }
    fn version(&self, file: &Path, args: &[String]) -> Option<String> {
        let meta = fs::metadata(file).ok()?;
        let stamp = (meta.modified().map_or(0, seconds), meta.len());
        let (name, now) = (file.to_string_lossy().into_owned(), seconds(SystemTime::now()));
        let last = self.all.lock().ok()?.get(&name).cloned();
        if let Some(v) = last.filter(|v| v.stamp == stamp && now.saturating_sub(v.at) < FRESH) {
            return Some(v.version);
        }
        let version = version(file, args)?;
        let row = Version { stamp, at: now, version: version.clone() };
        self.all.lock().ok()?.insert(name, row);
        Some(version)
    }
    /// It only saves time, so a problem with the file does not matter.
    fn keep(self) {
        let Ok(mut all) = self.all.into_inner() else { return };
        let now = seconds(SystemTime::now());
        all.retain(|_, v| now.saturating_sub(v.at) < FRESH);
        let part = self.file.with_extension(format!("{}.part", std::process::id()));
        let text = serde_json::to_vec(&all).unwrap_or_default();
        if fs::write(&part, text).and_then(|()| fs::rename(&part, &self.file)).is_err() {
            let _ = fs::remove_file(&part);
        }
    }
}

#[derive(Deserialize, Clone)]
pub struct Want {
    pub id: String,
    /// What it is called in a terminal. The first one that works counts.
    pub names: Vec<String>,
    /// Makes it say its version. Empty for a program that would open a window instead.
    pub args: Vec<String>,
    /// Where installers put it. `{home}`, `{programs}`, `{programs32}` and `{local}` stand for
    /// folders of this computer, and `*` for any part of a name.
    #[serde(default)]
    pub places: Vec<String>,
}
#[derive(Serialize, Debug)]
pub struct Found {
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    /// A terminal finds it by its name.
    pub listed: bool,
}

/// `avoid` holds the project folders. A program that a project brings along is never started.
/// Without `told` nothing is started at all, so the versions stay unknown.
pub fn find(wants: &[Want], avoid: &[String], told: Option<Told>) -> BTreeMap<String, Found> {
    let path: Vec<PathBuf> = env::var_os("PATH").map_or(vec![], |p| env::split_paths(&p).collect());
    let more = later();
    let avoid: Vec<PathBuf> = avoid.iter().filter_map(|a| fs::canonicalize(a).ok()).collect();
    let one = |w: &Want| {
        let named = |dirs: &[PathBuf], listed: bool| -> Vec<(PathBuf, bool)> {
            let dirs = dirs.iter().filter(|d| d.is_absolute());
            dirs.flat_map(|d| w.names.iter().flat_map(|n| files(d, n)).collect::<Vec<_>>())
                .map(|f| (f, listed))
                .collect()
        };
        let mut all = named(&path, true);
        all.extend(named(&more, false));
        all.extend(w.places.iter().flat_map(|p| matching(p)).map(|f| (f, false)));
        all.into_iter().filter(|(f, _)| usable(f, &avoid)).find_map(|(file, listed)| {
            let version = match &told {
                Some(told) if !w.args.is_empty() => Some(told.version(&file, &w.args)?),
                _ => None,
            };
            Some(Found { path: file.to_string_lossy().into_owned(), version, listed })
        })
    };
    let found = std::thread::scope(|s| {
        let threads: Vec<_> = wants.iter().map(|w| (w, s.spawn(|| one(w)))).collect();
        threads
            .into_iter()
            .map(|(w, t)| (w.id.clone(), t.join().ok().flatten()))
            .collect::<Vec<_>>()
    });
    if let Some(told) = told {
        told.keep();
    }
    found.into_iter().filter_map(|(id, f)| Some((id, f?))).collect()
}
fn usable(file: &Path, avoid: &[PathBuf]) -> bool {
    // Windows has an empty `python.exe` that only opens its store.
    let Ok(meta) = fs::metadata(file) else { return false };
    let real = fs::canonicalize(file).unwrap_or_else(|_| file.to_owned());
    meta.is_file() && meta.len() > 0 && !avoid.iter().any(|a| real.starts_with(a))
}
fn files(dir: &Path, name: &str) -> Vec<PathBuf> {
    if cfg!(windows) {
        [".exe", ".cmd"].iter().map(|end| dir.join(format!("{name}{end}"))).collect()
    } else {
        vec![dir.join(name)]
    }
}
/// Folders that belong to PATH but were added after this app started, or that apps started from
/// the desktop do not get.
fn later() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::{enums::*, RegKey};
        let places = [
            (HKEY_CURRENT_USER, "Environment"),
            (HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
        ];
        let read = |(root, key): (_, &str)| -> Option<String> {
            RegKey::predef(root).open_subkey(key).ok()?.get_value("Path").ok()
        };
        let text: Vec<String> = places.into_iter().filter_map(read).collect();
        text.iter().flat_map(|t| env::split_paths(&expand(t)).collect::<Vec<_>>()).collect()
    }
    #[cfg(not(windows))]
    {
        let home = PathBuf::from(env::var_os("HOME").unwrap_or_default());
        let mut out: Vec<_> =
            [".local/bin", ".cargo/bin", ".bun/bin"].iter().map(|d| home.join(d)).collect();
        out.extend(["/opt/homebrew/bin", "/usr/local/bin", "/snap/bin"].map(PathBuf::from));
        out
    }
}
/// `%NAME%` in a saved path.
#[cfg(windows)]
pub fn expand(text: &str) -> String {
    let mut out = String::new();
    for (i, part) in text.split('%').enumerate() {
        match env::var(part) {
            Ok(value) if i % 2 == 1 => out.push_str(&value),
            _ => out.push_str(part),
        }
    }
    out
}
/// The files for a place with `*`, with the highest version first.
fn matching(place: &str) -> Vec<PathBuf> {
    let var = |name: &str| env::var(name).unwrap_or_default();
    let home = if cfg!(windows) { var("USERPROFILE") } else { var("HOME") };
    let place = place
        .replace("{home}", &home)
        .replace("{programs}", &var("ProgramFiles"))
        .replace("{programs32}", &var("ProgramFiles(x86)"))
        .replace("{local}", &var("LOCALAPPDATA"));
    let mut found = vec![PathBuf::new()];
    for part in Path::new(&place).components() {
        let name = part.as_os_str().to_string_lossy();
        found = match name.split_once('*') {
            None => found.into_iter().map(|dir| dir.join(part)).collect(),
            Some((start, end)) => found.iter().flat_map(|dir| children(dir, start, end)).collect(),
        };
    }
    found.retain(|f| f.is_absolute() && f.is_file());
    found
}
fn children(dir: &Path, start: &str, end: &str) -> Vec<PathBuf> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.len() >= start.len() + end.len() && n.starts_with(start) && n.ends_with(end))
        .collect();
    // 4.10 comes after 4.9.
    let numbers = |n: &String| -> Vec<u32> {
        n.split(|c: char| !c.is_ascii_digit()).filter_map(|p| p.parse().ok()).collect()
    };
    names.sort_by_key(|n| std::cmp::Reverse(numbers(n)));
    names.iter().map(|n| dir.join(n)).collect()
}
/// Asks a program for its version. None when it does not work.
fn version(file: &Path, args: &[String]) -> Option<String> {
    let mut run = Command::new(file);
    run.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // Not in a project, where a program could pick up settings.
    run.current_dir(env::temp_dir());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        run.creation_flags(0x0800_0000);
    }
    let mut child = run.spawn().ok()?;
    let listen = |mut from: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut text = Vec::new();
            let _ = from.by_ref().take(1 << 16).read_to_end(&mut text);
            // The rest has to be read too, or the program would wait for it.
            let _ = std::io::copy(&mut from, &mut std::io::sink());
            String::from_utf8_lossy(&text).into_owned()
        })
    };
    let out = listen(Box::new(child.stdout.take()?));
    let err = listen(Box::new(child.stderr.take()?));
    let start = Instant::now();
    let status = loop {
        match child.try_wait().ok()? {
            Some(status) => break status,
            None if start.elapsed() > PATIENCE => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
            None => std::thread::sleep(Duration::from_millis(8)),
        }
    };
    if !status.success() {
        return None;
    }
    number(&out.join().ok()?).or_else(|| number(&err.join().ok()?))
}
/// The first thing that looks like 8.0 or 24.11.1.
fn number(text: &str) -> Option<String> {
    let bare = |w: &str| {
        let start = w.find(|c: char| c.is_ascii_digit())?;
        let rest = &w[start..];
        let end = rest.find(|c: char| !c.is_ascii_digit() && c != '.').unwrap_or(rest.len());
        let found = rest[..end].trim_end_matches('.');
        (found.contains('.') && found.len() < 24).then(|| found.to_owned())
    };
    text.split_whitespace().find_map(bare)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Temp;
    fn want(names: &[&str], places: Vec<String>) -> Want {
        let names = names.iter().map(|n| n.to_string()).collect();
        Want { id: "x".into(), names, args: vec!["--version".into()], places }
    }
    #[test]
    fn versions_are_read_from_any_wording() {
        for (text, is) in [
            ("ffmpeg version 8.0-full_build-www.gyan.dev Copyright", "8.0"),
            ("v22.23.1\n", "22.23.1"),
            ("Blender 4.5.3 LTS\n\tbuild date: 2025", "4.5.3"),
            ("Python 3.13.1", "3.13.1"),
            ("git version 2.51.0.windows.1", "2.51.0"),
        ] {
            assert_eq!(number(text).as_deref(), Some(is));
        }
        assert_eq!(number("no version, only 7"), None);
    }
    #[test]
    fn the_newest_of_several_versions_comes_first() {
        let t = Temp::new("programs");
        for v in ["Tool 4.9", "Tool 4.10", "Tool 3.6", "Other 9.0"] {
            fs::create_dir_all(t.0.join(v)).unwrap();
            fs::write(t.0.join(v).join("tool.exe"), "x").unwrap();
        }
        let found = matching(&t.0.join("Tool *").join("tool.exe").to_string_lossy());
        let names: Vec<_> = found
            .iter()
            .map(|f| f.parent().unwrap().file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, ["Tool 4.10", "Tool 4.9", "Tool 3.6"]);
    }
    #[test]
    fn programs_of_a_project_are_never_used() {
        let t = Temp::new("own programs");
        let file = t.0.join("tool.exe");
        fs::write(&file, "x").unwrap();
        let place = vec![file.to_string_lossy().into_owned()];
        let wants = [want(&["fledgent-missing"], place)];
        assert!(find(&wants, &[], None).contains_key("x"));
        let root = t.0.to_string_lossy().into_owned();
        assert!(find(&wants, &[root], None).is_empty());
        // It is no program at all, so asking it for a version fails.
        assert!(find(&wants, &[], Some(Told::default())).is_empty());
        // A browser is not started, because it would open a window.
        let quiet = [Want { args: vec![], ..wants[0].clone() }];
        assert!(find(&quiet, &[], Some(Told::default()))["x"].version.is_none());
    }
    #[test]
    fn a_real_program_tells_its_version() {
        let t = Temp::new("told programs");
        let ask = || find(&[want(&["cargo"], vec![])], &[], Some(Told::read(&t.0)));
        let found = ask();
        assert!(found["x"].version.as_ref().unwrap().contains('.'), "{found:?}");
        assert!(found["x"].listed);
        // The answer is used again until the file changes.
        let saved = t.0.join("versions.json");
        let edit = |from: &str, to: &str| {
            let text = fs::read_to_string(&saved).unwrap();
            assert!(text.contains(from), "{text}");
            fs::write(&saved, text.replace(from, to)).unwrap();
        };
        let real = found["x"].version.clone().unwrap();
        edit(&format!("\"{real}\""), "\"0.0.7\"");
        assert_eq!(ask()["x"].version.as_deref(), Some("0.0.7"));
        edit("\"stamp\":[", "\"stamp\":[1");
        assert_eq!(ask()["x"].version, found["x"].version);
    }
}
