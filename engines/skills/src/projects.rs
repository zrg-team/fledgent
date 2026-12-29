//! Where a new project can go, the likeliest place first: next to the project that was added
//! last, next to the others, then the usual folders of this computer.
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};

const MOST: usize = 6;
/// Where people keep their projects, seen from the home folder. The first one is made when it is
/// needed.
const USUAL: [&str; 7] =
    ["Projects", "Code", "dev", "repos", "source/repos", "Documents/GitHub", "Developer"];

#[derive(Serialize, Debug, PartialEq)]
pub struct Spot {
    pub path: String,
    /// How many projects of this app are in it.
    pub projects: usize,
}

/// `roots` are the folders of the projects, the one that was added last at the end.
pub fn spots(home: &Path, roots: &[String]) -> Vec<Spot> {
    let mut own: Vec<(PathBuf, Spot)> = vec![];
    for dir in roots.iter().rev().filter_map(|root| Path::new(root).parent()) {
        let name = known(dir);
        if let Some((_, spot)) = own.iter_mut().find(|(n, _)| *n == name) {
            spot.projects += 1;
        } else if dir.is_dir() {
            own.push((name, Spot { path: text(dir), projects: 1 }));
        }
    }
    let mut seen: Vec<PathBuf> = own.iter().map(|(name, _)| name.clone()).collect();
    let mut all: Vec<Spot> = own.into_iter().map(|(_, spot)| spot).collect();
    // The folder of one old project must not push the usual ones out.
    if all.len() > 1 {
        all[1..].sort_by_key(|s| std::cmp::Reverse(s.projects));
        all.truncate(3);
    }
    let first = home.join(USUAL[0]);
    let usual = USUAL.iter().map(|name| name.split('/').fold(home.to_owned(), |at, n| at.join(n)));
    for dir in usual.chain(of_system(home)) {
        let there = dir.is_dir();
        let name = known(&dir);
        if (!there && dir != first) || seen.contains(&name) {
            continue;
        }
        all.push(Spot { path: text(if there { &name } else { &dir }), projects: 0 });
        seen.push(name);
    }
    all.truncate(MOST);
    all
}
fn text(dir: &Path) -> String {
    dir.to_string_lossy().into_owned()
}
/// One name for a folder, however it was written.
fn known(dir: &Path) -> PathBuf {
    let Ok(real) = fs::canonicalize(dir) else { return dir.to_owned() };
    let name = text(&real);
    match name.strip_prefix(r"\\?\UNC\") {
        Some(rest) => PathBuf::from(format!(r"\\{rest}")),
        None => PathBuf::from(name.strip_prefix(r"\\?\").unwrap_or(&name)),
    }
}

/// Documents and Desktop, which OneDrive or another language can have moved, and other drives.
#[cfg(windows)]
fn of_system(home: &Path) -> Vec<PathBuf> {
    use std::path::Component;
    use winreg::{enums::*, RegKey};
    let moved = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders");
    let folder = |name: &str, usual: &str| {
        let saved: Option<String> = moved.as_ref().ok().and_then(|key| key.get_value(name).ok());
        saved
            .map(|at| PathBuf::from(crate::programs::expand(&at)))
            .filter(|at| at.is_absolute() && at.is_dir())
            .unwrap_or_else(|| home.join(usual))
    };
    let mut all = vec![folder("Personal", "Documents"), folder("Desktop", "Desktop")];
    let own = match home.components().next() {
        Some(Component::Prefix(drive)) => text(Path::new(drive.as_os_str())).to_uppercase(),
        _ => String::new(),
    };
    // Network drives are not in this list. A lost one would answer very slowly.
    let mounted = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"SYSTEM\MountedDevices");
    let names = mounted.iter().flat_map(|key| key.enum_values().flatten()).map(|(name, _)| name);
    let mut drives: Vec<String> = names
        .filter_map(|n| n.strip_prefix(r"\DosDevices\").map(str::to_uppercase))
        .filter(|d| *d != own && d.len() == 2)
        .collect();
    drives.sort();
    all.extend(drives.into_iter().map(|d| PathBuf::from(d + r"\")).filter(|d| has_space(d)));
    all
}
/// False for an empty reader, and for a disc that nothing can be written to.
#[cfg(windows)]
fn has_space(drive: &Path) -> bool {
    use std::{os::windows::ffi::OsStrExt, ptr::null_mut};
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let name: Vec<u16> = drive.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0u64;
    // SAFETY: `name` ends with a zero, `free` is a number that lives until the call is over, and
    // the two answers that nobody wants may be null.
    unsafe {
        GetDiskFreeSpaceExW(name.as_ptr(), &mut free, null_mut(), null_mut()) != 0 && free > 0
    }
}
#[cfg(not(windows))]
fn of_system(home: &Path) -> Vec<PathBuf> {
    let settings = std::env::var_os("XDG_CONFIG_HOME")
        .filter(|at| !at.is_empty())
        .map_or_else(|| home.join(".config"), PathBuf::from);
    let saved = fs::read_to_string(settings.join("user-dirs.dirs")).unwrap_or_default();
    [("DOCUMENTS", "Documents"), ("DESKTOP", "Desktop")]
        .map(|(name, usual)| {
            let start = format!("XDG_{name}_DIR=\"");
            let at = saved.lines().find_map(|l| l.strip_prefix(&start)?.strip_suffix('"'));
            at.map_or_else(|| home.join(usual), |at| at.replace("$HOME", &text(home)).into())
        })
        .to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Temp;
    #[test]
    fn places_with_projects_come_first() {
        let t = Temp::new("projects");
        let at = |name: &str| {
            let dir = t.0.join(name);
            fs::create_dir_all(&dir).unwrap();
            text(&known(&dir))
        };
        let home = PathBuf::from(at("home"));
        let first = text(&home.join("Projects"));
        // It is offered before it exists.
        assert_eq!(spots(&home, &[])[0], Spot { path: first.clone(), projects: 0 });
        let roots = ["work/one", "work/two", "old/a", "gone/b", "home/Code/three"].map(at);
        fs::remove_dir_all(t.0.join("gone")).unwrap();
        let found = spots(&home, &roots);
        let named: Vec<_> = found.iter().map(|s| (s.path.as_str(), s.projects)).collect();
        let (code, work, old) = (at("home/Code"), at("work"), at("old"));
        assert_eq!(
            named[..4],
            [(code.as_str(), 1), (work.as_str(), 2), (old.as_str(), 1), (first.as_str(), 0)]
        );
        assert!(found.len() <= MOST);
    }
}
