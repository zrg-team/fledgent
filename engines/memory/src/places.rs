//! The projects and folders that something is remembered about.
use crate::{
    model::{Place, Where},
    text::hash,
};
use fledgent_scan::places::{Places, Repo};
use std::{cmp::Reverse, collections::BTreeMap, path::Path};

/// The place for everything that counts in all projects.
pub const ALL: &str = "all";

/// All places that are known by now.
pub struct Map<'a> {
    finder: Places<'a>,
    pub all: BTreeMap<String, Place>,
}
/// The folders of the projects. The deepest one is asked first, because one project can be inside
/// another.
pub fn repos(at: &Where) -> Vec<Repo> {
    let mut all: Vec<Repo> = if at.focused() {
        at.roots.iter().map(|(id, root)| Repo { id: id.clone(), root: root.clone() }).collect()
    } else {
        at.projects.iter().map(|p| Repo { id: p.id.clone(), root: p.root.clone() }).collect()
    };
    all.sort_by_key(|r| Reverse(r.root.len()));
    all
}
impl<'a> Map<'a> {
    pub fn new(at: &Where, repos: &'a [Repo]) -> Self {
        let mut all = BTreeMap::new();
        all.insert(ALL.into(), Place { id: ALL.into(), there: true, ..Default::default() });
        for p in &at.projects {
            let (there, name) = (Path::new(&p.root).is_dir(), base(&p.root));
            let (id, agent, folder) = (p.id.clone(), Some(p.id.clone()), Some(p.root.clone()));
            let place = Place { id, agent, folder, name, there, ..Default::default() };
            all.insert(p.id.clone(), place);
        }
        Map { finder: Places::new(repos, &at.neutral, &at.home), all }
    }
    /// The same places as before.
    pub fn again(at: &'a Where, repos: &'a [Repo], all: BTreeMap<String, Place>) -> Self {
        Map { finder: Places::new(repos, &at.neutral, &at.home), all }
    }
    /// The place of a folder. One that has none yet gets one. Without a folder it is the one for all.
    pub fn of(&mut self, dir: Option<&str>) -> String {
        let (agent, folder) = self.finder.of(dir);
        if let Some(agent) = agent {
            return if self.all.contains_key(&agent) { agent } else { ALL.to_owned() };
        }
        let Some(folder) = folder else { return ALL.into() };
        let plain = if cfg!(windows) { folder.to_lowercase() } else { folder.clone() };
        let id = hash(&["folder", plain.trim_end_matches(['/', '\\'])]);
        self.all.entry(id.clone()).or_insert_with(|| {
            let (name, there) = (base(&folder), Path::new(&folder).is_dir());
            Place { id: id.clone(), folder: Some(folder), name, there, ..Default::default() }
        });
        id
    }
    /// The place of a folder of which only a name is left, and perhaps the folder that it was in.
    pub fn lost(&mut self, by: &str, near: Option<String>, name: String) -> String {
        let id = hash(&["name", &by.to_lowercase()]);
        self.all.insert(id.clone(), Place { id: id.clone(), near, name, ..Default::default() });
        id
    }
}
fn base(path: &str) -> String {
    fledgent_scan::text::base(path).to_owned()
}
