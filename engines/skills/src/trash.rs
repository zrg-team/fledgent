//! Removed skills are moved, never deleted, so that every removal can be undone.
use crate::{
    fault::{disk, Fault, Result},
    kit::Installed,
    store::{now, Store},
};
use fledgent_scan::session::short;
use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

const NOTE: &str = "manifest.json";

#[derive(Serialize)]
pub struct Removed {
    pub id: String,
    pub name: String,
    pub scope: String,
    pub places: Vec<String>,
    pub at: i64,
}
#[derive(Serialize, Deserialize)]
struct Manifest {
    id: String,
    name: String,
    scope: String,
    /// The repo it was in. A skill of the user belongs to all of them.
    root: String,
    at: i64,
    items: Vec<Item>,
}
#[derive(Serialize, Deserialize)]
struct Item {
    from: PathBuf,
    label: String,
    /// The name of its folder in the trash.
    saved: String,
}

fn home(store: &Store) -> PathBuf {
    store.dir.join("skills-trash")
}
/// Moves a folder. A link is moved itself, and what it points to stays where it is.
fn shift(from: &Path, to: &Path) -> io::Result<()> {
    match fs::rename(from, to) {
        Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {}
        done => return done,
    }
    copy(from, to).inspect_err(|_| drop(clear(to)))?;
    clear(from)
}
fn clear(path: &Path) -> io::Result<()> {
    let kind = fs::symlink_metadata(path)?.file_type();
    if kind.is_symlink() {
        // A link to a folder is removed as a folder on Windows only.
        return fs::remove_file(path).or_else(|_| fs::remove_dir(path));
    }
    if kind.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}
fn copy(from: &Path, to: &Path) -> io::Result<()> {
    let kind = fs::symlink_metadata(from)?.file_type();
    if kind.is_symlink() {
        let target = fs::read_link(from)?;
        #[cfg(unix)]
        return std::os::unix::fs::symlink(target, to);
        #[cfg(windows)]
        return std::os::windows::fs::symlink_dir(target, to);
    }
    if !kind.is_dir() {
        return fs::copy(from, to).map(drop);
    }
    fs::create_dir(to)?;
    for item in fs::read_dir(from)? {
        let item = item?;
        copy(&item.path(), &to.join(item.file_name()))?;
    }
    Ok(())
}
/// A repo can bring a link that leads somewhere else. Nothing is moved through it.
pub fn stays_inside(root: &Path, dir: &Path) -> bool {
    let (Ok(root), Ok(dir)) = (fs::canonicalize(root), fs::canonicalize(dir)) else { return false };
    dir.starts_with(root)
}
pub fn remove(store: &Store, root: &str, skills: &[&Installed]) -> Result<()> {
    for s in skills {
        let outside = |p: &PathBuf| p.parent().is_none_or(|d| !stays_inside(Path::new(root), d));
        if s.scope == "repo" && s.paths.iter().any(outside) {
            return Err(Fault::new("pathUnsafe"));
        }
    }
    for s in skills {
        let at = now();
        let id = short(&format!("{}\n{at}", s.id));
        let dir = home(store).join(&id);
        fs::create_dir_all(&dir).map_err(disk)?;
        let items = s.paths.iter().zip(&s.places).enumerate().map(|(i, (from, label))| Item {
            from: from.clone(),
            label: label.clone(),
            saved: i.to_string(),
        });
        let m = Manifest {
            id,
            name: s.name.clone(),
            scope: s.scope.into(),
            root: root.into(),
            at,
            items: items.collect(),
        };
        // Written first: if the move stops half way, the note still says what belongs where.
        let note = serde_json::to_vec_pretty(&m).unwrap_or_default();
        fs::write(dir.join(NOTE), note).map_err(disk)?;
        for (n, item) in m.items.iter().enumerate() {
            if let Err(e) = shift(&item.from, &dir.join(&item.saved)) {
                let back = m.items[..n].iter().rev();
                let undone =
                    back.fold(true, |ok, i| shift(&dir.join(&i.saved), &i.from).is_ok() && ok);
                if undone {
                    let _ = fs::remove_file(dir.join(NOTE)).and_then(|_| fs::remove_dir(&dir));
                }
                return Err(disk(e));
            }
        }
    }
    Ok(())
}
fn read(store: &Store) -> Vec<Manifest> {
    let Ok(list) = fs::read_dir(home(store)) else { return vec![] };
    list.flatten()
        .filter_map(|d| serde_json::from_slice(&fs::read(d.path().join(NOTE)).ok()?).ok())
        .collect()
}
pub fn list(store: &Store, root: &str) -> Vec<Removed> {
    let mut out: Vec<_> = read(store)
        .into_iter()
        .filter(|m| m.scope == "user" || m.root == root)
        .map(|m| Removed {
            id: m.id,
            name: m.name,
            scope: m.scope,
            places: m.items.into_iter().map(|i| i.label).collect(),
            at: m.at,
        })
        .collect();
    out.sort_by_key(|r| std::cmp::Reverse(r.at));
    out
}
/// Gives back the name of the restored skill.
pub fn restore(store: &Store, root: &str, id: &str) -> Result<String> {
    let mut all = read(store).into_iter();
    let m = all
        .find(|m| m.id == id && (m.scope == "user" || m.root == root))
        .ok_or(Fault::new("skillNotFound"))?;
    let dir = home(store).join(&m.id);
    let left: Vec<_> =
        m.items.iter().filter(|i| dir.join(&i.saved).symlink_metadata().is_ok()).collect();
    if let Some(i) = left.iter().find(|i| i.from.symlink_metadata().is_ok()) {
        return Err(Fault::new("skillExists").with("name", &i.label));
    }
    for i in left {
        if let Some(parent) = i.from.parent() {
            fs::create_dir_all(parent).map_err(disk)?;
        }
        shift(&dir.join(&i.saved), &i.from).map_err(disk)?;
    }
    fs::remove_file(dir.join(NOTE)).and_then(|_| fs::remove_dir(&dir)).map_err(disk)?;
    Ok(m.name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        kit::{self, Agent},
        testing::{link, write_skill, Temp},
    };
    #[test]
    fn a_removed_skill_can_come_back() {
        let t = Temp::new("trash");
        let (root, homes) = t.repo();
        let real = root.join(".agents/skills/ui");
        write_skill(&real, "ui", "");
        fs::write(real.join("extra.txt"), "kept").unwrap();
        fs::create_dir_all(root.join(".claude/skills")).unwrap();
        let linked = link(&real, &root.join(".claude/skills/ui"));
        let store = Store::memory(&t.0);
        let agent = Agent { root: root.to_string_lossy().into(), ..Default::default() };
        let all = kit::list(&agent, &homes);
        assert_eq!(all[0].linked, linked);
        remove(&store, &agent.root, &[&all[0]]).unwrap();
        assert!(kit::list(&agent, &homes).is_empty() && !real.exists());
        let gone = list(&store, &agent.root);
        assert_eq!((gone.len(), gone[0].name.as_str()), (1, "ui"));
        assert!(list(&store, "/another").is_empty());
        assert!(restore(&store, "/another", &gone[0].id).is_err());
        assert_eq!(restore(&store, &agent.root, &gone[0].id).unwrap(), "ui");
        assert_eq!(fs::read_to_string(real.join("extra.txt")).unwrap(), "kept");
        assert_eq!(kit::list(&agent, &homes)[0].linked, linked);
        assert!(list(&store, &agent.root).is_empty());
    }
    #[test]
    fn a_new_skill_with_the_same_name_is_never_replaced() {
        let t = Temp::new("trash taken");
        let (root, homes) = t.repo();
        let dir = root.join(".claude/skills/ui");
        write_skill(&dir, "ui", "");
        let store = Store::memory(&t.0);
        let agent = Agent { root: root.to_string_lossy().into(), ..Default::default() };
        remove(&store, &agent.root, &[&kit::list(&agent, &homes)[0]]).unwrap();
        write_skill(&dir, "ui", "Newer.");
        let id = list(&store, &agent.root)[0].id.clone();
        assert_eq!(restore(&store, &agent.root, &id).unwrap_err().code, "skillExists");
        assert!(fs::read_to_string(dir.join("SKILL.md")).unwrap().contains("Newer."));
        assert_eq!(list(&store, &agent.root).len(), 1);
    }
}
