//! Adds lines of ours to a file of somebody else, and takes exactly these away again.
use crate::{fault::Res, home::random};
use memchr::memmem::find;
use std::{
    fs::{self, OpenOptions},
    io::{Error, ErrorKind, Write},
    path::{Path, PathBuf},
};

const MOST: u64 = 1 << 20;
const START: &str = "# Fledgent: ";
const END: &str = "# End Fledgent";

/// Whose file it is decides what happens with a link.
#[derive(Clone, Copy)]
pub enum Owner {
    /// A link in a project can lead anywhere, so it is refused.
    Project,
    /// Many people keep their settings elsewhere and link to them.
    User,
}

/// Our lines, with a line before and after them.
pub fn block(name: &str, lines: &str) -> String {
    format!("{START}{name} stays out of source control\n{lines}\n{END}\n")
}
fn windows(text: &[u8]) -> Vec<u8> {
    String::from_utf8_lossy(text).replace('\n', "\r\n").into_bytes()
}
/// An editor can have changed the line ends of the whole file.
fn place_of(text: &[u8], block: &[u8]) -> Option<std::ops::Range<usize>> {
    let other = windows(block);
    let at = |b: &[u8]| find(text, b).map(|at| at..at + b.len());
    at(block).or_else(|| at(&other))
}
pub fn has(file: &Path, block: &str) -> bool {
    read(file).is_ok_and(|text| text.is_some_and(|t| place_of(&t, block.as_bytes()).is_some()))
}
/// `first` puts it before everything else.
pub fn with(text: &[u8], block: &str, first: bool) -> Option<Vec<u8>> {
    if place_of(text, block.as_bytes()).is_some() {
        return None;
    }
    let block = block.as_bytes();
    Some(match first {
        true => [block, text].concat(),
        // The line before it stays a line of its own, and goes back to what it was.
        false if text.is_empty() => block.to_vec(),
        false => [text, b"\n", block].concat(),
    })
}
/// Takes it away and nothing around it.
pub fn cut(text: &[u8], block: &str) -> Option<Vec<u8>> {
    let at = place_of(text, block.as_bytes())?;
    Some([&text[..at.start], &text[at.end..]].concat())
}
pub fn without(text: &[u8], block: &str) -> Option<Vec<u8>> {
    let at = place_of(text, block.as_bytes())?;
    let before = &text[..at.start];
    // The line end that we put before it goes as well, but two lines never become one.
    let end = if text[at.clone()].ends_with(b"\r\n") { b"\r\n".as_slice() } else { b"\n" };
    let rest = &text[at.end..];
    // Another block of ours after this one brings its own line end.
    let next = rest.strip_prefix(end).is_some_and(|rest| rest.starts_with(START.as_bytes()));
    let less = before
        .strip_suffix(end)
        .filter(|b| rest.is_empty() || next || b.ends_with(b"\n"))
        // This line end belongs to the block before it. Without it, nobody would find that one again.
        .filter(|b| !b.ends_with(END.as_bytes()));
    Some([less.unwrap_or(before), rest].concat())
}

fn read(file: &Path) -> Res<Option<Vec<u8>>> {
    match fs::symlink_metadata(file) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Ok(meta) if meta.is_file() && meta.len() <= MOST => Ok(Some(fs::read(file)?)),
        Err(e) => Err(e.into()),
        _ => Err(Error::from(ErrorKind::InvalidInput).into()),
    }
}

/// Changes a file. `edit` says None when there is nothing to do. A file without anything left goes.
pub fn change(file: &Path, owner: Owner, edit: impl Fn(&[u8]) -> Option<Vec<u8>>) -> Res<bool> {
    let real: PathBuf = match (owner, fs::canonicalize(file)) {
        (Owner::User, Ok(real)) => real,
        _ => file.into(),
    };
    let dir = real.parent().ok_or(ErrorKind::InvalidInput).map_err(Error::from)?;
    if let Owner::Project = owner {
        if fs::canonicalize(dir)? != dir {
            return Err(Error::from(ErrorKind::InvalidInput).into());
        }
    }
    let old = read(&real)?;
    let Some(next) = edit(old.as_deref().unwrap_or_default()) else { return Ok(false) };
    let other = dir.join(format!(".fledgent-{}", random(6)));
    let result = (|| -> Res<bool> {
        let mut out = OpenOptions::new().create_new(true).write(true).open(&other)?;
        out.write_all(&next)?;
        if old.is_some() {
            out.set_permissions(fs::metadata(&real)?.permissions())?;
        }
        out.sync_all()?;
        drop(out);
        // Somebody else can have written it meanwhile.
        if read(&real)? != old {
            return Err(Error::from(ErrorKind::ResourceBusy).into());
        }
        if next.is_empty() {
            fs::remove_file(&real)?;
        } else {
            fs::rename(&other, &real)?;
        }
        Ok(true)
    })();
    let _ = fs::remove_file(other);
    result
}
pub fn add(file: &Path, owner: Owner, block: &str, first: bool) -> Res<()> {
    change(file, owner, |text| with(text, block, first)).map(|_| ())
}
pub fn remove(file: &Path, owner: Owner, block: &str) -> Res<()> {
    change(file, owner, |text| without(text, block)).map(|_| ())
}
