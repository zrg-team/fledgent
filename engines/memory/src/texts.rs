//! The texts of notes, in one small database for each folder. Without them, every start would open each
//! single file again, and a virus scanner looks at each one of them. They are only copies: what the
//! files say counts. So a database that is broken or from another version is made again.
use crate::{
    files::{open_all, File},
    now,
    text::hash,
};
use rusqlite::{params, Connection, ErrorCode, OpenFlags, OptionalExtension};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

/// Another number makes all of them again.
const VERSION: i64 = 1;
/// A file can change twice at the same time of its clock. One that is this new is read again after the
/// next start.
const YOUNG: i64 = 3000;
/// More than this are read at once.
const MANY: usize = 40;
/// A folder with more notes than this always has copies.
const LARGE: usize = 128;
const PATIENCE: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct Texts {
    dir: PathBuf,
    /// Without it only large folders have copies, and other texts come from their files.
    on: bool,
}
impl Texts {
    /// `kept` is the folder in which the app keeps something about memories.
    pub fn new(kept: &Path, on: bool) -> Self {
        Texts { dir: kept.join("index"), on }
    }
    fn keeps(&self, notes: usize) -> bool {
        self.on || notes > LARGE
    }
    fn file(&self, folder: &Path) -> PathBuf {
        self.dir.join(hash(&[&folder.to_string_lossy()]) + ".db")
    }
    fn open(&self, folder: &Path) -> Option<Connection> {
        let file = self.file(folder);
        fs::create_dir_all(&self.dir).ok()?;
        prepare(&file)
            .or_else(|e| {
                // Another program is writing to it. This time it works without it.
                if matches!(
                    e.sqlite_error_code(),
                    Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked)
                ) {
                    return Err(e);
                }
                remove(&file);
                prepare(&file)
            })
            .ok()
    }
    /// What each of these files in a folder says, in the same order. Only those that are new or that
    /// have changed are opened.
    pub fn read(&self, folder: &Path, files: &[File]) -> Vec<Option<String>> {
        let mut db = self.keeps(files.len()).then(|| self.open(folder)).flatten();
        let known = db.as_ref().and_then(|db| all(db).ok());
        let mut known = known.unwrap_or_default();
        let mut open = Vec::new();
        let mut out: Vec<Option<String>> = Vec::with_capacity(files.len());
        for (i, file) in files.iter().enumerate() {
            let own = file.name.to_str().and_then(|name| known.remove(name));
            let text =
                own.filter(|row| (row.size, row.at) == (file.size, file.at)).map(|row| row.text);
            if text.is_none() {
                open.push(i);
            }
            out.push(text);
        }
        let read = open_all(open.iter().map(|i| folder.join(&files[*i].name)).collect());
        // What is left now belongs to files that are gone.
        if let Some(db) = db.as_mut().filter(|_| !open.is_empty() || !known.is_empty()) {
            let new = open.iter().zip(&read).map(|(i, text)| (&files[*i], text.as_deref()));
            // Without it, the same files are only opened again next time.
            let _ = keep(db, known.keys().map(String::as_str), new);
        }
        for (i, text) in open.into_iter().zip(read) {
            out[i] = text;
        }
        out
    }
    /// The same for a few files, of which only the name and the time are known.
    pub fn some(&self, folder: &Path, files: &[(PathBuf, i64)]) -> Vec<String> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let db = Connection::open_with_flags(self.file(folder), flags).ok();
        let db = db.filter(|db| db.busy_timeout(PATIENCE).is_ok());
        // To go through all of them is faster than to look for each of many.
        let mut rows = db.as_ref().filter(|_| files.len() > MANY).and_then(|db| all(db).ok());
        let mut ask = db
            .as_ref()
            .filter(|_| rows.is_none())
            .and_then(|db| db.prepare("SELECT text FROM note WHERE name = ? AND at = ?").ok());
        let mut one = |(name, at): &(PathBuf, i64)| {
            let row = name.to_str().and_then(|name| match &mut rows {
                Some(rows) => rows.remove(name).filter(|row| row.at == *at).map(|row| row.text),
                None => {
                    let row = ask.as_mut()?.query_row(params![name, at], |row| row.get(0));
                    row.optional().ok()?
                }
            });
            let file = || fs::read(folder.join(name)).ok();
            row.or_else(|| Some(String::from_utf8_lossy(&file()?).into_owned())).unwrap_or_default()
        };
        files.iter().map(&mut one).collect()
    }
    /// The next look opens this file again, although its folder says that it is as before.
    pub fn forget(&self, folder: &Path, name: &Path) {
        if !self.file(folder).exists() {
            return;
        }
        if let Some((db, name)) = self.open(folder).zip(name.to_str()) {
            let _ = db.execute("DELETE FROM note WHERE name = ?", [name]);
        }
    }
    /// Removes the databases of all other folders. Each folder comes with the number of its notes.
    pub fn only<'a>(&self, folders: impl Iterator<Item = (&'a Path, usize)>) {
        let large = folders.filter(|(_, notes)| self.keeps(*notes));
        let there: HashSet<PathBuf> = large.map(|(folder, _)| self.file(folder)).collect();
        for entry in fs::read_dir(&self.dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.extension().is_some_and(|e| e == "db") && !there.contains(&path) {
                remove(&path);
            }
        }
    }
}
struct Row {
    size: u64,
    at: i64,
    text: String,
}
fn remove(file: &Path) {
    let _ = fs::remove_file(file);
    let _ = fs::remove_file(file.with_extension("db-journal"));
}
fn prepare(file: &Path) -> rusqlite::Result<Connection> {
    let db = Connection::open(file)?;
    db.busy_timeout(PATIENCE)?;
    // The text of a note that is gone does not stay in the file.
    db.execute_batch("PRAGMA secure_delete = ON")?;
    let version: i64 = db.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version != VERSION {
        db.execute_batch(&format!(
            "BEGIN IMMEDIATE;
             DROP TABLE IF EXISTS note;
             CREATE TABLE note(name TEXT NOT NULL UNIQUE, size INTEGER, at INTEGER, text TEXT NOT NULL);
             PRAGMA user_version = {VERSION};
             COMMIT"
        ))?;
    }
    Ok(db)
}
fn all(db: &Connection) -> rusqlite::Result<HashMap<String, Row>> {
    let mut ask = db.prepare("SELECT name, size, at, text FROM note")?;
    let row = |row: &rusqlite::Row| {
        let size = row.get::<_, i64>(1)? as u64;
        Ok((row.get(0)?, Row { size, at: row.get(2)?, text: row.get(3)? }))
    };
    let all = ask.query_map([], row)?;
    all.collect()
}
fn keep<'a>(
    db: &mut Connection,
    gone: impl Iterator<Item = &'a str>,
    new: impl Iterator<Item = (&'a File, Option<&'a str>)>,
) -> rusqlite::Result<()> {
    let old = now() - YOUNG;
    let work = db.transaction()?;
    {
        let mut drop = work.prepare("DELETE FROM note WHERE name = ?")?;
        for name in gone {
            drop.execute([name])?;
        }
        let mut put = work.prepare("INSERT OR REPLACE INTO note VALUES(?, ?, ?, ?)")?;
        for (file, text) in new {
            let Some(name) = file.name.to_str() else { continue };
            match text.filter(|_| file.at < old) {
                Some(text) => put.execute(params![name, file.size as i64, file.at, text])?,
                None => drop.execute([name])?,
            };
        }
    }
    work.commit()
}
