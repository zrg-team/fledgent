//! What all clients of a project said once. It tells a copy that somebody forgot to update apart
//! from two sides that never said the same. Only hashes are kept, in a file for each project.
use crate::{
    fault::Res,
    home::{private, random, World},
    paths::join,
    types::Agent,
};
use std::{collections::BTreeSet, fs};

fn file(world: &World, a: &Agent) -> String {
    join(&[&world.data, "sync", &format!("{}.json", a.id)])
}
/// Without the file, nobody knows which side has changed. That is all.
pub fn of(world: &World, a: &Agent) -> BTreeSet<String> {
    let text = fs::read_to_string(file(world, a)).unwrap_or_default();
    serde_json::from_str(&text).unwrap_or_default()
}
pub fn keep(world: &World, a: &Agent, all: &BTreeSet<String>) -> Res<()> {
    let to = file(world, a);
    let dir = join(&[&world.data, "sync"]);
    fs::create_dir_all(&dir)?;
    private(&dir, 0o700)?;
    let temp = format!("{to}.{}.tmp", random(8));
    let done = fs::write(&temp, serde_json::to_string(all)?).and_then(|()| {
        private(&temp, 0o600)?;
        fs::rename(&temp, &to)
    });
    if done.is_err() {
        let _ = fs::remove_file(&temp);
    }
    Ok(done?)
}
pub fn forget(world: &World, a: &Agent) {
    // Most projects have none.
    let _ = fs::remove_file(file(world, a));
}
