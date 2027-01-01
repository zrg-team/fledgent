//! File-only project tasks and private session handoffs. The caller supplies a single
//! filename, never a path to write. A location change invalidates outstanding saves.
use super::{bytes, hash, random, resolve, save, stamp, task_exclusion, task_git, told, FilesAsk};
use crate::{fault, fault::Res, home::World, paths::shown, project::short};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

const LIMIT: usize = 512 * 1024;

#[derive(Serialize, Deserialize)]
struct Location {
    mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    // Remember a non-default destination while the project tab is switched off.
    #[serde(skip_serializing_if = "Option::is_none")]
    previous: Option<String>,
}

/// Only this installation knows if it added an exclusion. Never send that flag to the UI
/// or remove a user's own ignore rule when the project is shared again.
#[derive(Serialize, Deserialize)]
struct Settings {
    #[serde(flatten)]
    location: Location,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    managed: bool,
}

impl Location {
    fn in_project(&self) -> bool {
        matches!(self.mode.as_str(), "project" | "ignored")
    }

    fn tasks(&self, home: &Path, key: &str, root: &str) -> PathBuf {
        if self.in_project() {
            Path::new(root).join(".tasks")
        } else if self.mode == "custom" {
            PathBuf::from(self.folder.as_deref().unwrap_or(""))
        } else {
            home.join("tasks").join(key)
        }
    }
}

fn directory(base: &Path, name: &str, create: bool) -> Res<PathBuf> {
    let path = base.join(name);
    if create && !path.try_exists()? {
        match fs::create_dir(&path) {
            Ok(()) => crate::home::private(&shown(&path), 0o700)?,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.into()),
        }
    }
    if path.try_exists()? && (!path.is_dir() || fs::canonicalize(&path)? != path) {
        return Err(fault!("folderUnavailable"));
    }
    Ok(path)
}
fn custom(folder: &str) -> Res<PathBuf> {
    let path = Path::new(folder);
    if !path.is_absolute() || !path.is_dir() {
        return Err(fault!("folderUnavailable"));
    }
    Ok(fs::canonicalize(path)?)
}
fn valid(area: &str, name: &str) -> bool {
    let Some(key) = name.strip_suffix(".md") else { return false };
    if area == "tasks" {
        if key == "fledgent-board" {
            return true;
        }
        return key.strip_prefix("t-").is_some_and(|n| {
            !n.is_empty() && n.len() <= 12 && n.bytes().all(|b| b.is_ascii_digit())
        });
    }
    area == "handoffs"
        && key.split_once('-').is_some_and(|(client, id)| {
            crate::types::Client::of(client).is_some()
                && !id.is_empty()
                && id.len() <= 100
                && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        })
}
// Publish a complete file without ever replacing a competing creator.
fn create(dir: &Path, name: &str, text: &str) -> Res<String> {
    let dest = dir.join(name);
    let tmp = dir.join(format!(".fledgent-{}", random(12)));
    let mut opts = OpenOptions::new();
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut out = opts.write(true).create_new(true).open(&tmp)?;
    let result = (|| {
        out.write_all(text.as_bytes())?;
        out.sync_all()?;
        drop(out);
        if fs::canonicalize(dir)? != dir {
            return Err(fault!("folderUnavailable"));
        }
        fs::hard_link(&tmp, &dest).map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                fault!("fileChanged")
            } else {
                e.into()
            }
        })?;
        Ok(hash(text))
    })();
    let _ = fs::remove_file(tmp);
    result
}

fn read_settings(cfg: &Path, name: &str) -> Res<Option<Vec<u8>>> {
    if !cfg.join(name).try_exists()? {
        return Ok(None);
    }
    bytes(&resolve(cfg, name, false)?.0, 256 * 1024).map(Some)
}

/// Only the launch of a session needs the path. It should never land in shared instructions.
pub(crate) fn task_folder(data: &str, id: &str, root: &str) -> Option<String> {
    let home = fs::canonicalize(data).ok()?;
    let key = short(id);
    let cfg = directory(&home, "task-settings", false).ok()?;
    let data = read_settings(&cfg, &format!("{key}.json")).ok()??;
    let loc: Location = serde_json::from_slice(&data).ok()?;
    match loc.mode.as_str() {
        "project" | "ignored" => Some(".tasks/".into()),
        "private" | "custom" => Some(shown(&loc.tasks(&home, &key, root))),
        _ => None,
    }
}

pub(super) fn request(world: &World, id: &str, root: &str, q: FilesAsk) -> Res<String> {
    let home = fs::canonicalize(&world.data)?;
    let key = short(id);
    let cfg = directory(&home, "task-settings", matches!(q, FilesAsk::FilesTaskSettings { .. }))?;
    let name = format!("{key}.json");
    let old = read_settings(&cfg, &name)?;
    let Settings { location, managed } = match &old {
        Some(data) => serde_json::from_slice(data)?,
        None => Settings {
            location: Location { mode: "off".into(), folder: None, previous: None },
            managed: false,
        },
    };
    if let FilesAsk::FilesTaskSettings { mode, folder } = q {
        let folder = if mode == "custom" {
            Some(shown(&custom(folder.as_deref().unwrap_or(""))?))
        } else {
            None
        };
        let mut loc = Location { mode, folder, previous: None };
        if loc.mode == "off" {
            match location.mode.as_str() {
                "off" => loc = location,
                "ignored" | "private" | "custom" => {
                    loc.previous = Some(location.mode);
                    loc.folder = location.folder;
                }
                _ => {}
            }
        }
        if loc.in_project() {
            directory(&fs::canonicalize(root)?, ".tasks", false)?;
        }
        // Only an explicit switch to sharing can expose local tasks. Switching off or
        // choosing another directory leaves the files and their protection in place.
        let release = managed && loc.mode == "project";
        let added = loc.mode == "ignored" && task_exclusion::enable(world, root)?;
        let next = Settings { location: loc, managed: (managed || added) && !release };
        let text = serde_json::to_string(&next)?;
        let result = match &old {
            Some(old) => save(&cfg, &name, &hash(old), &text).map(|v| v.revision),
            None => create(&cfg, &name, &text),
        };
        if added && result.is_err() {
            task_git::disable(world, root)?;
        }
        let revision = result?;
        if release {
            if let Err(e) = task_git::disable(world, root) {
                // The exclusion is still in place. Restore the previous setting unless
                // another writer has already changed it again.
                if let Some(old) = &old {
                    save(&cfg, &name, &revision, &String::from_utf8_lossy(old))?;
                }
                return Err(e);
            }
        }
        return told(&());
    }
    let (area, write) = match &q {
        FilesAsk::FilesWorkspace { area, .. } => (area.as_str(), false),
        FilesAsk::FilesWriteNote { area, .. } => (area.as_str(), true),
        _ => unreachable!(),
    };
    let private = |name: &str, make: bool| directory(&directory(&home, name, make)?, &key, make);
    let handoffs = private("handoffs", write && area == "handoffs")?;
    let tasks = location.tasks(&home, &key, root);
    let mut reply = json!({"location":location,"path":shown(&tasks),"handoffs":shown(&handoffs)});
    if area == "settings" {
        // A first-use hint only. The picker checks availability and saving verifies it again.
        let project = Path::new(root);
        if old.is_none() && !project.join(".tasks").exists() && task_exclusion::suggest(project) {
            reply["location"]["suggested"] = json!("ignored");
        }
        return told(&reply);
    }
    let dir = if area == "handoffs" {
        handoffs
    } else {
        match location.mode.as_str() {
            "project" | "ignored" => {
                if write && location.mode == "ignored" {
                    task_exclusion::verify(world, root)?;
                }
                directory(&fs::canonicalize(root)?, ".tasks", write)?
            }
            "private" => private("tasks", write)?,
            "custom" => {
                let dest = custom(&shown(&tasks))?;
                if shown(&dest) != shown(&tasks) {
                    return Err(fault!("folderUnavailable"));
                }
                dest
            }
            _ => return Err(fault!("folderUnavailable")),
        }
    };
    match q {
        FilesAsk::FilesWriteNote { area, path, name, revision, text } => {
            if !valid(&area, &name)
                || path != shown(&dir)
                || text.len() > LIMIT
                || text.contains('\0')
            {
                return Err(fault!("fileCannotSave"));
            }
            let revision = if revision.is_empty() {
                create(&dir, &name, &text)?
            } else {
                save(&dir, &name, &revision, &text)?.revision
            };
            told(&revision)
        }
        FilesAsk::FilesWorkspace { ref since, .. } => {
            let mut manifest = Vec::new();
            if dir.try_exists()? {
                for item in fs::read_dir(&dir)? {
                    let item = item?;
                    let Some(name) = item.file_name().to_str().map(str::to_owned) else { continue };
                    if !valid(area, &name) || !item.file_type()?.is_file() {
                        continue;
                    }
                    let meta = item.metadata()?;
                    if meta.len() > LIMIT as u64 {
                        return Err(fault!("fileCannotSave"));
                    }
                    manifest.push((name, stamp(&meta)?));
                }
            }
            manifest.sort_unstable();
            let current = hash(serde_json::to_vec(&(shown(&dir), &manifest))?);
            if since.as_ref() != Some(&current) {
                let mut files = Vec::new();
                let mut size = 0;
                for (name, _) in manifest {
                    let data = bytes(&resolve(&dir, &name, false)?.0, LIMIT + 1)?;
                    size += data.len();
                    if data.len() > LIMIT || size > 32 << 20 {
                        return Err(fault!("fileCannotSave"));
                    }
                    let text = std::str::from_utf8(&data).map_err(|_| fault!("fileNotText"))?;
                    files.push(json!({"name":name,"text":text.trim_start_matches('\u{feff}'),"revision":hash(&data)}));
                }
                reply["files"] = json!(files);
            }
            reply["stamp"] = json!(current);
            told(&reply)
        }
        _ => unreachable!(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[cfg(windows)]
    #[test]
    fn a_short_read_lock_does_not_lose_the_next_summary() {
        use std::os::windows::fs::OpenOptionsExt;
        let d = Desk::new("task-file-busy");
        d.write("notes/one.md", "before");
        let dir = fs::canonicalize(d.at("notes")).unwrap();
        // A reader that does not share deletes prevents an atomic replacement.
        let held = OpenOptions::new().read(true).share_mode(1).open(dir.join("one.md")).unwrap();
        let reader = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(35));
            drop(held);
        });
        save(&dir, "one.md", &hash("before"), "after").unwrap();
        reader.join().unwrap();
        assert_eq!(fs::read_to_string(dir.join("one.md")).unwrap(), "after");
    }
    #[test]
    fn isolated_notes_and_conflicting_saves() {
        let d = Desk::new("task-files");
        d.write("data/exists", "");
        d.write("project/exists", "");
        let world = crate::testing::world(&d, &[("FLEDGENT_HOME", &d.at("data"))]);
        let run = |id: &str, q| request(&world, id, &d.at("project"), q);
        let list = || FilesAsk::FilesWorkspace { area: "tasks".into(), since: None };
        assert!(run("one", list()).is_err());
        run("one", FilesAsk::FilesTaskSettings { mode: "project".into(), folder: None }).unwrap();
        let write = |name: &str, revision: String| FilesAsk::FilesWriteNote {
            area: "tasks".into(),
            name: name.into(),
            path: shown(&fs::canonicalize(d.at("project")).unwrap().join(".tasks")),
            revision,
            text: "title".into(),
        };
        assert!(run("one", write("../a.md", String::new())).is_err());
        run("one", write("t-001.md", String::new())).unwrap();
        assert!(run("one", write("t-001.md", String::new())).is_err());
        d.write("project/.tasks/t-001.md", "external");
        assert!(run("one", write("t-001.md", hash("title"))).is_err());
        assert!(run("one", list()).unwrap().contains("external"));
        assert!(run("two", list()).is_err());
        assert!(valid("handoffs", "claude-session.md"));
        assert!(!valid("handoffs", "codex-..\\note.md"));
    }
}
