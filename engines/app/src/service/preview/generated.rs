//! A client can keep pictures of a session outside the project. Only single, regular image
//! files directly in its own folder are eligible, even if a link names another session.
use super::files::{end_of, Found};
use crate::{
    clients::own,
    home::World,
    learning::documents::places::changed_at,
    paths::{shown, SEPARATOR},
    service::{asks::ResultSession, files::resolve},
};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};

fn directory(world: &World, session: &ResultSession) -> Option<PathBuf> {
    let client = own(session.client);
    let folder = client.generated_images()?;
    let home = fs::canonicalize(client.home(world)).ok()?;
    // The request schema checks the session ID. Resolve also rejects junctions and symlinks.
    Some(resolve(&home, &format!("{folder}/{}", session.key), true).ok()?.0)
}

#[derive(Clone)]
pub(super) struct Image {
    directory: PathBuf,
    name: String,
}
impl Image {
    pub fn name(&self) -> &str {
        &self.name
    }
    fn new(directory: PathBuf, name: &str) -> Option<Self> {
        if name.contains('/')
            || !matches!(end_of(name).as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "avif")
        {
            return None;
        }
        Some(Self { directory, name: name.to_owned() })
    }
    fn path(&self) -> String {
        shown(&self.directory.join(&self.name)).replace(SEPARATOR, "/")
    }
    pub fn selected(world: &World, session: &ResultSession, path: &str) -> Option<Self> {
        let image = Self::new(directory(world, session)?, path.rsplit_once('/')?.1)?;
        (image.path() == path).then_some(image)
    }
    /// Check again when the browser requests the bytes. A link may have replaced the picture.
    pub fn found(&self) -> Option<Found> {
        let (file, is) = resolve(&self.directory, &self.name, false).ok()?;
        Some(Found { file: shown(&file), is })
    }
}

pub(super) fn append(world: &World, session: &ResultSession, files: &mut Vec<Value>) {
    let Some(dir) = directory(world, session) else { return };
    let Ok(entries) = fs::read_dir(&dir) else { return };
    let before = files.len();
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().into_string() else { continue };
        let Some(image) = Image::new(dir.clone(), &name) else { continue };
        let Some(found) = image.found() else { continue };
        files.push(json!({
            "path": image.path(), "kind": "picture", "generated": session, "external": true,
            "size": found.is.len(), "at": changed_at(&found.is) as u64
        }));
    }
    if files.len() > before {
        files.sort_by_key(|x| std::cmp::Reverse(x["at"].as_u64().unwrap_or_default()));
    }
}
