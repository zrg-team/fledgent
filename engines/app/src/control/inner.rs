//! Systems with an ignore file for each folder: it lies in our folder and leaves out everything in
//! it, also itself. So nothing of the project changes, and the rule goes wherever the folder goes.
use super::{
    block::{self, Owner},
    Place,
};
use crate::fault::Res;
use std::{fs::OpenOptions, io::Write};

fn rule(at: &Place) -> String {
    block::block(at.name, "*")
}
pub fn stands(at: &Place, file: &str) -> bool {
    block::has(&at.folder().join(file), &rule(at))
}
pub fn add(at: &Place, file: &str) -> Res<()> {
    let path = at.folder().join(file);
    if path.exists() {
        return block::add(&path, Owner::Project, &rule(at), false);
    }
    // At once in its place: a file with another name would be followed by an eager system.
    let mut out = OpenOptions::new().create_new(true).write(true).open(path)?;
    out.write_all(rule(at).as_bytes())?;
    Ok(out.sync_all()?)
}
pub fn take_back(at: &Place, file: &str) -> Res<()> {
    block::remove(&at.folder().join(file), Owner::Project, &rule(at))
}
