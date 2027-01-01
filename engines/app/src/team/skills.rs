//! A downloaded skill belongs to a single saved member. Keep all its files in app
//! data, outside both project and client discovery. The roster only holds a token.
use crate::{
    clients::members::Member,
    fault,
    fault::Res,
    home::{private, random, World},
    paths,
    project::hash,
    service::Service,
    types::Agent,
};
use fledgent_js as js;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

#[derive(Serialize, Deserialize)]
pub(crate) struct Info {
    pub name: String,
    pub description: String,
    pub manual: bool,
}

// Only a token on the original member in the original project resolves to these files.
// Moving or duplicating a profile cannot authorize access to another member's package.
fn key(project: &str, member: &str, token: &str) -> String {
    hash(format!("{project}\n{member}\n{token}"))[..32].to_owned()
}
fn root(world: &World) -> PathBuf {
    Path::new(&world.data).join("member-skills")
}
fn directory(dir: &Path) -> bool {
    let Ok(meta) = dir.symlink_metadata() else { return false };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return false;
        }
    }
    meta.is_dir() && !meta.is_symlink()
}

pub(crate) struct Pending(Option<PathBuf>);
impl Pending {
    pub fn commit(mut self) {
        self.0 = None;
    }
}
impl Drop for Pending {
    fn drop(&mut self) {
        // A failed download, conflicting name, or stale team revision leaves no package.
        if let Some(dir) = &self.0 {
            discard(dir);
        }
    }
}

fn discard(dir: &Path) {
    if dir.parent().is_some_and(directory) && directory(dir) {
        let _ = fs::remove_dir_all(dir);
    }
}

/// After a committed edit, discard packages the member no longer references.
/// Deleting the member itself is reversible, so leave those packages in place.
pub(super) fn cleanup(world: &World, project: &str, before: &[Value], after: &[Value]) {
    for old in before {
        let Some(packages) = old["skills"]["packages"].as_object() else { continue };
        let Some(id) = old["id"].as_str() else { continue };
        let Some(current) = after.iter().find(|m| m["id"] == id) else { continue };
        let retained = current["skills"]["packages"].as_object();
        for token in packages.values().filter_map(Value::as_str) {
            if token.len() == 32
                && token.bytes().all(|b| b.is_ascii_hexdigit())
                && !retained.is_some_and(|p| p.values().any(|t| t == token))
            {
                discard(&root(world).join(key(project, id, token)));
            }
        }
    }
}

pub(crate) fn install(app: &Service, a: &Agent, member: &mut Value, q: &Value) -> Res<Pending> {
    if paths::inside(&a.root, &paths::real_or(&app.world.data)) {
        return Err(fault!("personalInRepo"));
    }
    let token = random(16);
    let key = key(&a.id, member["id"].as_str().ok_or(js::Wrong)?, &token);
    let parent = root(&app.world);
    fs::create_dir_all(&parent)?;
    if !directory(&parent) {
        return Err(fault!("pathUnsafe"));
    }
    let dir = parent.join(&key);
    fs::create_dir(&dir)?;
    let pending = Pending(Some(dir.clone()));
    private(&dir.to_string_lossy(), 0o700)?;
    let info = crate::skills::install_member(&app.world, &q["from"], &key, q["risk"] == true)?;
    let name = &info.name;
    let part = &mut member["skills"];
    if part["texts"].get(name).is_some()
        || part["packages"].get(name).is_some()
        || part["own"].as_array().ok_or(js::Wrong)?.iter().any(|id| id == name)
    {
        return Err(fault!("skillExists", name = name));
    }
    fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(dir.join("info.json"))?
        .write_all(&serde_json::to_vec(&info)?)?;
    part["off"].as_array_mut().ok_or(js::Wrong)?.retain(|id| id != name);
    part["own"].as_array_mut().ok_or(js::Wrong)?.push(name.clone().into());
    part["packages"][name] = token.into();
    Ok(pending)
}

pub(crate) struct Package {
    pub info: Info,
    pub dir: PathBuf,
}
impl Package {
    pub fn text(&self) -> Res<String> {
        let file = self.dir.join("SKILL.md");
        let meta = file.symlink_metadata()?;
        if !meta.is_file()
            || meta.len() > 4 << 20
            || crate::clients::vault::links(&file.to_string_lossy()) != 1
        {
            return Err(fault!("skillNotFound"));
        }
        Ok(fs::read_to_string(file)?)
    }
}

pub(crate) fn open(world: &World, project: &str, m: &Member, name: &str) -> Res<Package> {
    let token = m.skills.packages.get(name).ok_or_else(|| fault!("skillNotFound"))?;
    if !m.skills.selection.includes(name) || !m.skills.selection.own.iter().any(|id| id == name) {
        return Err(fault!("skillNotFound"));
    }
    let parent = root(world);
    let at = parent.join(key(project, &m.id, token));
    let dir = at.join("files");
    let file = at.join("info.json");
    if !directory(&parent)
        || !directory(&at)
        || !directory(&dir)
        || !file.symlink_metadata().is_ok_and(|m| m.is_file() && m.len() < 4096)
    {
        return Err(fault!("skillNotFound"));
    }
    let info: Info = serde_json::from_slice(&fs::read(file)?)?;
    if info.name != name {
        return Err(fault!("skillNotFound"));
    }
    Ok(Package { info, dir })
}

pub(crate) fn listed<'a>(
    world: &'a World,
    project: &'a str,
    m: &'a Member,
) -> impl Iterator<Item = Package> + 'a {
    m.skills
        .packages
        .keys()
        .filter_map(move |name| open(world, project, m, name).ok())
        .filter(|p| !p.info.manual)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    use serde_json::json;

    #[test]
    fn package_tokens_are_bound_to_the_project_member_and_skill() {
        let desk = Desk::new("private-packages");
        let w = world(&desk, &[]);
        let token = random(16);
        let mut m: Member = serde_json::from_value(json!({
            "id":"m-lens","name":"Lens","role":"tester","title":"","prompt":"","always":[],
            "skills":{"project":true,"own":["check"],"off":[],"texts":{},"packages":{"check":token}},
            "servers":{"project":true,"own":[],"off":[],"right":"ask","rights":{},"tools":{}},
            "memory":{"mode":"reads"}
        })).unwrap();
        let dir = root(&w).join(key("project", &m.id, &token));
        fs::create_dir_all(dir.join("files")).unwrap();
        fs::write(dir.join("files/SKILL.md"), "instructions").unwrap();
        fs::write(dir.join("info.json"), r#"{"name":"check","description":"note","manual":false}"#)
            .unwrap();
        assert_eq!(listed(&w, "project", &m).count(), 1);
        assert_eq!(open(&w, "project", &m, "check").unwrap().text().unwrap(), "instructions");
        assert!(!m.skills.from_project("check"));
        assert!(open(&w, "other", &m, "check").is_err());
        m.skills.selection.own.push("other".into());
        m.skills.packages.insert("other".into(), token);
        assert!(open(&w, "project", &m, "other").is_err());
        m.skills.selection.off.push("check".into());
        assert_eq!(listed(&w, "project", &m).count(), 0);
        m.skills.selection.off.clear();
        m.id = "m-copy".into();
        assert!(open(&w, "project", &m, "check").is_err());
    }

    #[test]
    fn app_data_inside_the_project_cannot_hold_member_installs() {
        let desk = Desk::new("private-location");
        let mut a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        a.root = app.world.data.clone();
        let mut m = json!({"id":"m-lens"});
        assert!(install(&app, &a, &mut m, &json!({})).is_err());
        assert!(!root(&app.world).exists());
    }

    #[test]
    fn explicit_removal_preserves_other_packages_and_member_undo() {
        let desk = Desk::new("remove-packages");
        let w = world(&desk, &[]);
        let (token, kept) = (random(16), random(16));
        let path = |id, token| root(&w).join(key("project", id, token));
        let removed = path("a", &token);
        let retained = path("a", &kept);
        let undo = path("b", &token);
        let outside = desk.at("outside");
        for dir in [&removed, &retained, &undo, &PathBuf::from(&outside)] {
            fs::create_dir_all(dir).unwrap();
        }
        let before = [
            json!({"id":"a","skills":{"packages":{"one":token,"two":kept,"bad":outside}}}),
            json!({"id":"b","skills":{"packages":{"one":token}}}),
        ];
        let after = [json!({"id":"a","skills":{"packages":{"two":kept}}})];
        cleanup(&w, "project", &before, &after);
        assert!(!removed.exists());
        assert!(retained.is_dir() && undo.is_dir() && Path::new(&outside).is_dir());
    }

    #[test]
    fn failed_saves_roll_back_only_the_new_package() {
        let desk = Desk::new("rollback-packages");
        let w = world(&desk, &[]);
        let saved = root(&w).join("saved");
        let pending = root(&w).join("pending");
        fs::create_dir_all(&saved).unwrap();
        fs::create_dir_all(&pending).unwrap();
        Pending(Some(saved.clone())).commit();
        drop(Pending(Some(pending.clone())));
        assert!(saved.is_dir());
        assert!(!pending.exists());
    }
}
