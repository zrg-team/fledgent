//! A first request for the terminal that is about to open. Terminals read parts of a command in
//! their own way, so the text itself never becomes part of it.
use crate::{
    fault,
    fault::Res,
    home::{private, random, there, World},
    paths::join,
};
use std::{fs, io::Write, time::Duration};

fn folder(world: &World) -> String {
    join(&[&world.data, "tasks"])
}
pub fn keep(world: &World, text: &str) -> Res<String> {
    let dir = folder(world);
    if !there(&dir) {
        fs::create_dir_all(&dir)?;
        private(&dir, 0o700)?;
    }
    // Left behind by terminals that never started.
    for e in fs::read_dir(&dir)?.flatten() {
        let age = e.metadata().and_then(|f| f.modified()).ok().and_then(|at| at.elapsed().ok());
        if age.is_some_and(|age| age > Duration::from_secs(3600)) {
            let _ = fs::remove_file(e.path());
        }
    }
    let id = random(16);
    let file = join(&[&dir, &format!("{id}.txt")]);
    fs::OpenOptions::new().write(true).create_new(true).open(&file)?.write_all(text.as_bytes())?;
    private(&file, 0o600)?;
    Ok(id)
}
/// Reads a kept request once.
pub fn take(world: &World, id: &str) -> Res<String> {
    if id.len() != 32 || !id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return Err(fault!("taskInvalid"));
    }
    let file = join(&[&folder(world), &format!("{id}.txt")]);
    let text = fs::read_to_string(&file);
    let _ = fs::remove_file(&file);
    text.map_err(|_| fault!("taskInvalid"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_request_is_read_once() {
        let desk = crate::testing::Desk::new("task");
        let w = World::new(desk.0.clone(), []).unwrap();
        let id = keep(&w, "Đọc tệp").unwrap();
        assert_eq!(take(&w, &id).unwrap(), "Đọc tệp");
        assert!(take(&w, &id).unwrap_err().is("taskInvalid"));
        assert!(take(&w, "../../agents").unwrap_err().is("taskInvalid"));
    }
}
