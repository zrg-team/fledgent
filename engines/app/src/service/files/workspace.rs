//! File-only project tasks, their images and private session handoffs. The caller supplies a single
//! filename, never a path to write. A location change invalidates outstanding saves.
use super::{
    super::attachments, bytes, hash, manage::trash, random, resolve, save, stamp, told, FilesAsk,
};
use crate::{
    contracts::limit,
    control::{self, Rule},
    fault,
    fault::Res,
    home::World,
    paths::shown,
    project::short,
    written::Choice,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

const LIMIT: usize = 512 * 1024;
/// The folder for images, beside the tasks. Their Markdown names it, so other programs find them too.
const IMAGES: &str = "images";

#[derive(Serialize, Deserialize)]
struct Location {
    mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    // Remember a non-default destination while the project tab is switched off.
    #[serde(skip_serializing_if = "Option::is_none")]
    previous: Option<String>,
}

/// Only this installation knows which rules it added. Never send them to the UI, and never remove a
/// rule of the user when the project is shared again.
#[derive(Serialize, Deserialize)]
struct Settings {
    #[serde(flatten)]
    location: Location,
    /// An earlier version said only this, and only about Git. It still reads it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    managed: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    rules: Vec<Rule>,
}
impl Settings {
    fn rules(&self, root: &str) -> Vec<Rule> {
        let old = self.managed && self.rules.is_empty();
        let git = || Rule { system: "git".into(), of: shown(&Path::new(root).join(".tasks")) };
        self.rules.iter().cloned().chain(old.then(git)).collect()
    }
}
/// The rules that other projects need. Some count for more than one project.
fn elsewhere(cfg: &Path, name: &str) -> Vec<Rule> {
    let files = fs::read_dir(cfg).into_iter().flatten().flatten();
    let others = files.filter(|item| item.file_name().to_string_lossy() != name);
    let read = |item: fs::DirEntry| -> Option<Settings> {
        serde_json::from_slice(&fs::read(item.path()).ok()?).ok()
    };
    others.filter_map(read).flat_map(|other| other.rules).collect()
}
/// Whether there is nothing in the folder that somebody could miss.
fn bare(dir: &Path) -> bool {
    let ours = |item: fs::DirEntry| {
        let name = item.file_name();
        [".gitignore", ".p4ignore", ".tfignore"].iter().any(|own| name == *own)
            || name == "images" && fs::remove_dir(item.path()).is_ok()
    };
    fs::read_dir(dir).is_ok_and(|all| all.flatten().all(ours))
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
/// What an image really is, whatever its name says. Nothing else is ever sent to the page.
fn image(data: &[u8]) -> Option<&'static str> {
    Some(match data {
        [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n', ..] => "png",
        [0xff, 0xd8, 0xff, ..] => "jpg",
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => "gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "webp",
        _ => return None,
    })
}
fn data_url(file: &Path) -> Res<String> {
    let most = limit("maxImageBytes");
    let data = bytes(file, most + 1)?;
    let kind = image(&data).filter(|_| data.len() <= most);
    let kind = match kind.ok_or_else(|| fault!("resultGone"))? {
        "jpg" => "jpeg",
        kind => kind,
    };
    Ok(format!("data:image/{kind};base64,{}", attachments::encoded(&data)))
}
/// Deletes an image that was taken out of a task, and hands it back for undo. It stays as long as any
/// text beside it names it: another task can show it too, and so can what somebody else just wrote.
fn take_out(dir: &Path, name: &str) -> Res<Option<String>> {
    let Ok((file, _)) = resolve(dir, &format!("{IMAGES}/{name}"), false) else { return Ok(None) };
    if named(dir, name)? {
        return Ok(None);
    }
    let url = data_url(&file)?;
    fs::remove_file(file)?;
    Ok(Some(url))
}
/// Whether any text in the folder of the tasks names this image.
fn named(dir: &Path, name: &str) -> Res<bool> {
    for item in fs::read_dir(dir)? {
        let path = item?.path();
        let text = path.extension().is_some_and(|end| end.eq_ignore_ascii_case("md"));
        if text && path.is_file() && String::from_utf8_lossy(&fs::read(&path)?).contains(name) {
            return Ok(true);
        }
    }
    Ok(false)
}
/// Whether the app gave this name to an image, like `t-007-0a1b2c3d.png`. Others belong to somebody.
fn pasted(name: &str) -> bool {
    let Some((stem, _)) = name.rsplit_once('.') else { return false };
    let mut parts = stem.split('-');
    parts.next() == Some("t")
        && parts.next().is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
        && parts.next().is_some_and(|n| n.len() == 8 && n.bytes().all(|b| b.is_ascii_hexdigit()))
        && parts.next().is_none()
}
/// The images that were pasted into a task and that no text shows now that it is gone.
fn orphans(dir: &Path, text: &str) -> Res<Vec<PathBuf>> {
    let mut found = vec![];
    for item in fs::read_dir(dir.join(IMAGES))? {
        let Ok(name) = item?.file_name().into_string() else { continue };
        if pasted(&name) && text.contains(&name) && !named(dir, &name)? {
            found.push(resolve(dir, &format!("{IMAGES}/{name}"), false)?.0);
        }
    }
    Ok(found)
}
/// Deletes a task as people last saw it. `drop` says where to, so that a test leaves the trash alone.
fn remove(dir: &Path, name: &str, revision: &str, drop: impl Fn(&Path) -> Res<()>) -> Res<()> {
    // Somebody else was faster, for example with Git.
    if !dir.join(name).try_exists()? {
        return Ok(());
    }
    let (file, _) = resolve(dir, name, false)?;
    let data = bytes(&file, LIMIT + 1)?;
    if hash(&data) != revision {
        return Err(fault!("fileChanged"));
    }
    drop(&file)?;
    // The task is gone now. An image that cannot follow it just stays.
    for image in orphans(dir, &String::from_utf8_lossy(&data)).unwrap_or_default() {
        let _ = drop(&image);
    }
    Ok(())
}
// Publish a complete file without ever replacing a competing creator.
fn create(dir: &Path, name: &str, data: &[u8]) -> Res<String> {
    let dest = dir.join(name);
    let tmp = dir.join(format!(".fledgent-{}", random(12)));
    let mut opts = OpenOptions::new();
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut out = opts.write(true).create_new(true).open(&tmp)?;
    let result = (|| {
        out.write_all(data)?;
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
        Ok(hash(data))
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

pub(super) fn request(
    world: &World,
    id: &str,
    root: &str,
    own: Choice,
    q: FilesAsk,
) -> Res<String> {
    let home = fs::canonicalize(&world.data)?;
    let key = short(id);
    let cfg = directory(&home, "task-settings", matches!(q, FilesAsk::FilesTaskSettings { .. }))?;
    let name = format!("{key}.json");
    let old = read_settings(&cfg, &name)?;
    let before: Settings = match &old {
        Some(data) => serde_json::from_slice(data)?,
        None => Settings {
            location: Location { mode: "off".into(), folder: None, previous: None },
            managed: false,
            rules: vec![],
        },
    };
    let rules = before.rules(root);
    let location = before.location;
    if let FilesAsk::FilesTaskSettings { mode, folder, agreed } = q {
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
        let dir = fs::canonicalize(root)?.join(".tasks");
        let leaves = matches!(loc.mode.as_str(), "private" | "custom") && !rules.is_empty();
        let release = loc.mode == "project" || leaves && bare(&dir);
        let others = elsewhere(&cfg, &name);
        let (next, gone) = if loc.mode == "ignored" {
            let known: Vec<_> = others.iter().chain(&rules).cloned().collect();
            (control::leave_out(world, root, ".tasks", &agreed, &known)?, vec![])
        } else if release {
            (vec![], rules.iter().filter(|rule| !others.contains(rule)).cloned().collect())
        } else {
            (rules.clone(), vec![])
        };
        let added: Vec<_> =
            next.iter().filter(|r| !rules.contains(r) && !others.contains(r)).collect();
        let managed = next.iter().any(|rule| rule.system == "git");
        let text =
            serde_json::to_string(&Settings { location: loc, managed, rules: next.clone() })?;
        let result = match &old {
            Some(old) => save(&cfg, &name, &hash(old), &text).map(|v| v.revision),
            None => create(&cfg, &name, text.as_bytes()),
        };
        if result.is_err() && !added.is_empty() {
            let added: Vec<_> = added.into_iter().cloned().collect();
            control::take_back(world, root, ".tasks", &added)?;
        }
        let revision = result?;
        if !gone.is_empty() {
            if let Err(e) = control::take_back(world, root, ".tasks", &gone) {
                // A rule is still in place. Restore the previous setting unless
                // another writer has already changed it again.
                if let Some(old) = &old {
                    save(&cfg, &name, &revision, &String::from_utf8_lossy(old))?;
                }
                return Err(e);
            }
            if leaves {
                // Without tasks, nobody needs the folder any more. It only goes when it is empty.
                let _ = fs::remove_dir(&dir);
            }
        }
        return told(&());
    }
    let (area, write) = match &q {
        FilesAsk::FilesWorkspace { area, .. } => (area.as_str(), false),
        FilesAsk::FilesWriteNote { area, .. } => (area.as_str(), true),
        FilesAsk::FilesAddImage { .. } => ("tasks", true),
        FilesAsk::FilesRemoveImage { .. } | FilesAsk::FilesRemoveTask { .. } => ("tasks", false),
        FilesAsk::FilesImage { .. } => ("tasks", false),
        _ => unreachable!(),
    };
    let private = |name: &str, make: bool| directory(&directory(&home, name, make)?, &key, make);
    let handoffs = private("handoffs", write && area == "handoffs")?;
    let tasks = location.tasks(&home, &key, root);
    let mut reply = json!({"location":location,"path":shown(&tasks),"handoffs":shown(&handoffs)});
    if area == "settings" {
        // A first-use hint only. The picker checks availability and saving verifies it again.
        let project = Path::new(root);
        // Somebody who has chosen a place for the other files wants the same one for tasks. Every
        // project starts with Fledgent, so that one says nothing.
        let fits = match own {
            Choice::Project => false,
            Choice::Ignored => true,
            Choice::Managed => control::suggested(world, root),
        };
        if old.is_none() && !project.join(".tasks").exists() && fits {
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
                    control::verify(world, root, ".tasks")?;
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
                create(&dir, &name, text.as_bytes())?
            } else {
                save(&dir, &name, &revision, &text)?.revision
            };
            told(&revision)
        }
        FilesAsk::FilesAddImage { path, name, data } => {
            let data = attachments::decoded(&data);
            // The name has passed the contracts, so its ending is one of those that `image` knows.
            if path != shown(&dir)
                || data.len() > limit("maxImageBytes")
                || image(&data) != name.rsplit_once('.').map(|(_, end)| end)
            {
                return Err(fault!("fileCannotSave"));
            }
            create(&directory(&dir, IMAGES, true)?, &name, &data)?;
            told(&())
        }
        FilesAsk::FilesRemoveImage { path, name } => {
            if path != shown(&dir) {
                return Err(fault!("fileCannotSave"));
            }
            told(&take_out(&dir, &name)?)
        }
        FilesAsk::FilesRemoveTask { path, name, revision } => {
            // The name has passed the contracts, so it is never the board.
            if path != shown(&dir) {
                return Err(fault!("fileCannotSave"));
            }
            told(&remove(&dir, &name, &revision, trash)?)
        }
        FilesAsk::FilesImage { src } => {
            // A task in the project can also show an image of the project itself.
            let (base, name) = match src.strip_prefix("../") {
                Some(name) if location.in_project() => (fs::canonicalize(root)?, name),
                _ => (dir, &*src),
            };
            told(&data_url(&resolve(&base, name, false)?.0)?)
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
        let run = |id: &str, q| request(&world, id, &d.at("project"), Choice::Managed, q);
        let list = || FilesAsk::FilesWorkspace { area: "tasks".into(), since: None };
        assert!(run("one", list()).is_err());
        run(
            "one",
            FilesAsk::FilesTaskSettings { mode: "project".into(), folder: None, agreed: vec![] },
        )
        .unwrap();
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
    #[test]
    fn a_deleted_task_takes_only_its_own_images_along() {
        let d = Desk::new("task-remove");
        let (own, both) = ("t-001-0a1b2c3d.png", "t-001-0a1b2c3e.png");
        let text = format!("![](images/{own}) ![](images/{both}) ![](images/t-shirt.png)");
        d.write("tasks/t-001.md", &text);
        d.write("tasks/t-002.md", &format!("![](images/{both})"));
        for name in [own, both, "t-shirt.png", "t-001-0a1b2c3f.png"] {
            d.write(&format!("tasks/images/{name}"), "image");
        }
        let dir = fs::canonicalize(d.at("tasks")).unwrap();
        let gone = std::cell::RefCell::new(vec![]);
        let drop = |file: &Path| {
            gone.borrow_mut().push(file.file_name().unwrap().to_string_lossy().into_owned());
            fs::remove_file(file).map_err(Into::into)
        };
        let run = |revision: &str| remove(&dir, "t-001.md", revision, drop);
        assert!(run(&hash("as it was before")).is_err(), "an agent has changed it meanwhile");
        assert!(gone.borrow().is_empty());
        let refused = remove(&dir, "t-001.md", &hash(&text), |_| Err(fault!("fileTrash")));
        assert!(refused.is_err() && dir.join("t-001.md").exists(), "it stays as it was");
        run(&hash(&text)).unwrap();
        assert_eq!(*gone.borrow(), ["t-001.md", own]);
        run(&hash(&text)).unwrap();
        assert_eq!(gone.borrow().len(), 2, "it is gone already");
    }
    #[test]
    fn an_image_lies_beside_the_tasks_and_is_shown_from_there_alone() {
        const PNG: &[u8] = b"\x89PNG\r\n\x1a\nrest";
        let d = Desk::new("task-images");
        d.write("data/exists", "");
        d.write("project/exists", "");
        d.write("secret.png", "no");
        let world = crate::testing::world(&d, &[("FLEDGENT_HOME", &d.at("data"))]);
        let run = |q| request(&world, "one", &d.at("project"), Choice::Managed, q);
        let to = |mode: &str| {
            run(FilesAsk::FilesTaskSettings { mode: mode.into(), folder: None, agreed: vec![] })
                .unwrap();
            let q = FilesAsk::FilesWorkspace { area: "settings".into(), since: None };
            let told: serde_json::Value = serde_json::from_str(&run(q).unwrap()).unwrap();
            told["data"]["path"].as_str().unwrap().to_owned()
        };
        let show = |src: &str| run(FilesAsk::FilesImage { src: src.into() });
        let add = |path: &str, name: &str, data: &[u8]| {
            let data = attachments::encoded(data);
            run(FilesAsk::FilesAddImage { path: path.into(), name: name.into(), data })
        };
        let name = "t-001-0a1b2c3d.png";
        assert!(add("", name, PNG).is_err(), "Tasks is off");
        let path = to("project");
        add(&path, name, PNG).unwrap();
        assert_eq!(fs::read(d.at(&format!("project/.tasks/images/{name}"))).unwrap(), PNG);
        assert!(add(&path, name, PNG).is_err(), "an image is never replaced");
        assert!(add(&path, "t-001-0a1b2c3e.jpg", PNG).is_err(), "it is no JPEG");
        assert!(add(&path, "t-001-0a1b2c3e.png", b"<svg>").is_err());
        let shown = show(&format!("images/{name}")).unwrap();
        assert!(shown.contains("data:image/png;base64,iVBORw0KGgpyZXN0"), "{shown}");
        // The project has images too, but nothing outside of it is read.
        fs::write(d.at("project/logo.png"), PNG).unwrap();
        show("../logo.png").unwrap();
        for src in ["../exists", "../../secret.png", "../.tasks/../logo.png", "/logo.png", "images"]
        {
            assert!(show(src).is_err(), "{src}");
        }
        // It goes with the last text that names it, and comes back for undo.
        let remove =
            |path: &str| run(FilesAsk::FilesRemoveImage { path: path.into(), name: name.into() });
        let there = || fs::exists(d.at(&format!("project/.tasks/images/{name}"))).unwrap();
        d.write("project/.tasks/t-002.md", &format!("![Image](images/{name})"));
        assert!(remove(&path).unwrap().contains("null") && there(), "another task shows it");
        d.write("project/.tasks/t-002.md", "no image");
        assert_eq!(remove(&path).unwrap(), shown);
        assert!(!there() && remove(&path).unwrap().contains("null"));
        add(&path, name, PNG).unwrap();
        let other = to("private");
        assert!(remove(&path).is_err() && there(), "the folder is another one now");
        assert!(add(&path, "t-001-0a1b2c3e.png", PNG).is_err());
        assert!(show("../logo.png").is_err() && show(&format!("images/{name}")).is_err());
        add(&other, name, PNG).unwrap();
        show(&format!("images/{name}")).unwrap();
    }
}
