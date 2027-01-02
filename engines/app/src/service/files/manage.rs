//! Mutations from the project tree. Never follow a link or replace another entry.
use super::{locate, resolve_project, valid_part};
use crate::{fault, fault::Res, paths::shown, programs::show_folder};
use serde::Deserialize;
use std::{
    fs, io,
    path::{Path, PathBuf},
};

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    NewFile,
    NewFolder,
    Move,
    Copy,
    Trash,
    Reveal,
}

fn destination(root: &Path, path: &str) -> Res<PathBuf> {
    let (parent, name) = path.rsplit_once('/').unwrap_or(("", path));
    if path.starts_with('/')
        || !valid_part(name)
        || name.trim().is_empty()
        || name.contains(char::is_control)
        || (cfg!(windows)
            && (name.ends_with(['.', ' ']) || name.contains(['<', '>', '"', '|', '?', '*'])))
    {
        return Err(fault!("fileInvalid"));
    }
    let folder = resolve_project(root, parent, true)?.0;
    Ok(folder.join(name))
}

fn create(result: io::Result<()>) -> Res<()> {
    result.map_err(|e| match e.kind() {
        io::ErrorKind::AlreadyExists => fault!("fileExists"),
        _ => e.into(),
    })
}

/// A failed copy (including a link anywhere inside) never publishes a partial folder.
fn copy_tree(source: &Path, dest: &Path) -> Res<()> {
    let mut todo = vec![(source.to_owned(), dest.to_owned())];
    while let Some((from, to)) = todo.pop() {
        let meta = fs::symlink_metadata(&from)?;
        if fs::canonicalize(&from)? != from {
            return Err(fault!("fileInvalid"));
        }
        if meta.is_dir() {
            fs::create_dir(&to)?;
            for entry in fs::read_dir(from)? {
                let entry = entry?;
                todo.push((entry.path(), to.join(entry.file_name())));
            }
        } else if meta.is_file() {
            let mut input = fs::File::open(from)?;
            let mut output = fs::File::create_new(to)?;
            io::copy(&mut input, &mut output)?;
            output.set_permissions(meta.permissions())?;
        } else {
            return Err(fault!("fileInvalid"));
        }
    }
    Ok(())
}

/// Only to where people can get it back.
pub(super) fn trash(path: &Path) -> Res<()> {
    trash2::delete(path).map_err(|_| fault!("fileTrash"))
}

pub(super) fn apply(root: &Path, action: Action, path: &str, target: Option<&str>) -> Res<String> {
    use Action::*;
    if path.is_empty() && action != Reveal {
        return Err(fault!("fileInvalid"));
    }
    if matches!(action, NewFile | NewFolder) {
        let dest = destination(root, path)?;
        if action == NewFolder {
            create(fs::create_dir(dest))?;
        } else {
            create(fs::File::create_new(dest).map(drop))?;
        }
        return Ok(path.into());
    }
    let source = locate(root, path)?;
    let meta = fs::symlink_metadata(&source)?;
    if !meta.is_file() && !meta.is_dir() {
        return Err(fault!("fileInvalid"));
    }
    match action {
        Reveal => show_folder(&shown(&source), !path.is_empty())?,
        Trash => trash(&source)?,
        Move | Copy => {
            let target = target.ok_or_else(|| fault!("fileInvalid"))?;
            let dest = destination(root, target)?;
            if dest.starts_with(&source) {
                return Err(fault!("fileInvalid"));
            }
            if dest.try_exists()? {
                return Err(fault!("fileExists"));
            }
            if action == Copy {
                let parent = dest.parent().ok_or_else(|| fault!("fileInvalid"))?;
                let stage = tempfile::Builder::new().prefix(".fledgent-").tempdir_in(parent)?;
                let item = stage.path().join("item");
                copy_tree(&source, &item)?;
                if fs::canonicalize(parent)? != parent {
                    return Err(fault!("fileInvalid"));
                }
                create(renamore::rename_exclusive(item, dest))?;
            } else {
                create(renamore::rename_exclusive(source, dest))?;
            }
            return Ok(target.into());
        }
        NewFile | NewFolder => unreachable!(),
    }
    Ok(path.into())
}
