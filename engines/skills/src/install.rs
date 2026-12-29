//! Puts a downloaded skill into the folders that the chosen clients read.
use crate::{
    check::State,
    fault::{disk, Fault, Result},
    kit::Agent,
    market,
    package::{self, From, Package},
    places::{self, Homes, Scope},
    store::{now, Store},
    trash::stays_inside,
    web::Web,
};
use fledgent_clients::Client;
use serde::Serialize;
use std::{fs, path::Path};

#[derive(Serialize)]
pub struct Done {
    pub name: String,
    pub places: Vec<String>,
}
pub struct Order<'a> {
    pub from: &'a From,
    pub clients: &'a [Client],
    pub user: bool,
    pub risk: bool,
}
pub fn run(store: &Store, web: &Web, homes: &Homes, agent: &Agent, order: &Order) -> Result<Done> {
    let p = package::fetch(web, order.from)?;
    if !order.risk && risky(store, web, &p) {
        return Err(Fault::new("skillRisky").with("name", &p.name));
    }
    put(store, homes, agent, order, &p)
}
fn risky(store: &Store, web: &Web, p: &Package) -> bool {
    p.skill.checks.iter().any(|c| c.id == "safety" && c.state == State::Fail)
        || market::audits(store, web, p.registry, &p.id).iter().any(|a| a.status == "fail")
}
fn put(store: &Store, homes: &Homes, agent: &Agent, order: &Order, p: &Package) -> Result<Done> {
    let root = Path::new(&agent.root);
    let all = if order.user { places::user(homes) } else { places::repo(root) };
    let targets = places::targets(&all, order.clients);
    if targets.is_empty() || (!order.user && agent.own.contains(&p.name)) {
        return Err(Fault::new("skillNameReserved").with("name", &p.name));
    }
    let mut ready = Vec::new();
    for t in &targets {
        let to = t.dir.join(&p.name);
        if to.symlink_metadata().is_ok() {
            return Err(Fault::new("skillExists").with("name", format!("{}/{}", t.label, p.name)));
        }
        ready.push((t, to));
    }
    let mut done: Vec<&Path> = Vec::new();
    for (t, to) in &ready {
        fs::create_dir_all(&t.dir).map_err(disk)?;
        let placed = if t.scope == Scope::Repo && !stays_inside(root, &t.dir) {
            Err(Fault::new("pathUnsafe"))
        } else {
            place(&t.dir, to, p)
        };
        if let Err(e) = placed {
            // Half an installation would look like a working one.
            done.iter().for_each(|d| drop(fs::remove_dir_all(d)));
            return Err(e);
        }
        done.push(to);
    }
    let origin = serde_json::json!({"registry": p.registry, "id": p.id, "at": now()});
    for (_, to) in &ready {
        store.save_origin(to, &origin)?;
    }
    let places = ready.iter().map(|(t, _)| format!("{}/{}", t.label, p.name)).collect();
    Ok(Done { name: p.name.clone(), places })
}
/// Written next to its place first, so that a client never sees half a skill.
fn place(dir: &Path, to: &Path, p: &Package) -> Result<()> {
    let part = dir.join(format!(".{}.{}.part", p.name, std::process::id()));
    fs::create_dir(&part).map_err(disk)?;
    let write = || {
        for f in &p.files {
            let path = part.join(&f.path);
            path.parent().map_or(Ok(()), fs::create_dir_all)?;
            fs::write(&path, &f.data)?;
            #[cfg(unix)]
            if f.script() {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&path, fs::Permissions::from_mode(0o755))?;
            }
        }
        fs::rename(&part, to)
    };
    write().map_err(|e| {
        let _ = fs::remove_dir_all(&part);
        disk(e)
    })
}
