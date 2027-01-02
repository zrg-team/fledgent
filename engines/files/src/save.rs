//! Writes files without losing what somebody else writes at the same time.
//!
//! The text that is to be written waits in the database, so a program can end after any step: the
//! next start saves it again. Every edit that was seen stays on the disk until the file has it.
use crate::{
    folder::{bytes, is_path, private, said, settled, text, Place, LIMIT},
    form::{is_newer, onto, same},
    join::{join, resolve, Clash},
    project::{folder_of, Why},
    swap,
};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, TryLockError},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Mutex,
    },
    thread::sleep,
    time::{Duration, Instant},
};

/// A test edits a file or ends the program at a step.
pub type Hook<'a> = &'a (dyn Fn(Step, &str) -> io::Result<()> + Sync);
/// What comes next.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step {
    /// The file is read.
    Reading,
    /// The new file is made beside it.
    Writing,
    /// It takes the place of the old one.
    Replacing,
    /// The old file is away and the new one not yet there. Not every system has this moment.
    Between,
    /// What was replaced is read once more.
    Replaced,
    /// The file has been looked at for the last time, and what was replaced is deleted.
    Cleaning,
}
/// Which text counts when the file has another one than the app knows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Wins {
    /// That of the app. The other one is put aside.
    App,
    /// Both: they are joined.
    Both,
}
/// A file that is to be written.
#[derive(Clone, Debug)]
pub struct Job {
    pub path: String,
    /// The text that the app has seen last, as it was in the file.
    pub base: Option<String>,
    /// None when the file is to be deleted.
    pub next: Option<String>,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Done {
    pub path: String,
    /// What is in the file now, or None when there is no file.
    pub text: Option<String>,
    /// What others have written since `base`.
    pub theirs: Vec<String>,
    /// What both have changed.
    pub clashes: Vec<Clash>,
    /// Why it could not be written. The job has to wait then.
    pub waits: Option<Why>,
}

/// Programs that hold a file do that for a moment, as a rule.
const HELD: [u64; 5] = [5, 10, 20, 40, 80];
/// How long an old file may stay empty before it counts as that.
const EMPTIED: [u64; 5] = [5, 15, 30, 60, 120];
/// After so many edits in one save, somebody does this by a program.
const ROUNDS: usize = 30;
const AT_ONCE: usize = 8;

/// The names of a file while it is written. Both are in one folder, so a file is found by its name.
fn flat(path: &str) -> String {
    path.replace('/', "+")
}
fn hash(text: &[u8]) -> String {
    Sha256::digest(text).iter().take(4).map(|b| format!("{b:02x}")).collect()
}
impl Place {
    fn new_file(&self, path: &str) -> PathBuf {
        self.tmp().join(format!("{}.part", flat(path)))
    }
    /// What was replaced, once for each round.
    fn old_file(&self, path: &str, round: usize) -> PathBuf {
        let n = if round == 0 { String::new() } else { format!(".{round}") };
        self.tmp().join(format!("{}{n}.swap", flat(path)))
    }
    /// Puts a text aside that the app does not go on with, and each text only once.
    fn aside(&self, name: &str, text: &[u8]) -> Result<(), Why> {
        if text.iter().all(u8::is_ascii_whitespace) {
            return Ok(());
        }
        let io = |e: io::Error| said(&e);
        self.own_folder(&["kept"])?;
        let (stem, end) = name.rsplit_once('.').unwrap_or((name, "txt"));
        let file = self.private().join("kept").join(format!("{stem}-{}.{end}", hash(text)));
        if file.exists() {
            return Ok(());
        }
        let new = file.with_extension("new");
        write(&new, text, None).map_err(io)?;
        fs::rename(new, file).map_err(io)
    }
    /// The same for a file that is no text, which is not read.
    fn aside_file(&self, name: &str, file: &Path) -> Result<(), Why> {
        let io = |e: io::Error| said(&e);
        self.own_folder(&["kept"])?;
        let to = |n: usize| self.private().join("kept").join(format!("{n}-{name}"));
        let to = (1..).map(to).find(|to| to.symlink_metadata().is_err()).expect("numbers go on");
        fs::rename(file, &to)
            .or_else(|_| fs::copy(file, &to).and(fs::remove_file(file)))
            .map_err(io)
    }
}
fn write(file: &Path, text: &[u8], like: Option<&Path>) -> io::Result<()> {
    let _ = fs::remove_file(file);
    let mut out = fs::OpenOptions::new().write(true).create_new(true).open(file)?;
    match like.and_then(|like| fs::metadata(like).ok()) {
        // A drive without rights says no, and the file is fine all the same.
        Some(old) => drop(fs::set_permissions(file, old.permissions())),
        None => private(file, 0o600),
    }
    out.write_all(text)?;
    // Without this, the name can be on the disk before the text is, and a power cut leaves an empty
    // file. Macs also have a slower way that empties the cache of the disk itself.
    #[cfg(target_os = "macos")]
    // SAFETY: the file is open.
    let done = match unsafe { libc::fsync(std::os::fd::AsRawFd::as_raw_fd(&out)) } {
        0 => Ok(()),
        _ => Err(io::Error::last_os_error()),
    };
    #[cfg(not(target_os = "macos"))]
    let done = out.sync_data();
    done
}
/// Tries again while another program holds the file.
fn patient<T>(mut act: impl FnMut() -> io::Result<T>) -> Result<T, Why> {
    let mut pause = HELD.into_iter();
    loop {
        match act().map_err(|e| said(&e)) {
            Err(Why::Held) => match pause.next() {
                Some(pause) => sleep(Duration::from_millis(pause)),
                None => return Err(Why::Held),
            },
            done => return done,
        }
    }
}

/// One file, while it is saved.
struct Work<'a> {
    place: &'a Place,
    path: &'a str,
    wins: Wins,
    hook: Hook<'a>,
    /// What the file is to have in the end.
    want: Option<String>,
    /// What others had before them when they made the next edit: never a text that the app has written
    /// just now, because nobody can have read that yet.
    seen: Option<String>,
    /// Texts that are no edit, or one that was taken in already.
    known: Vec<String>,
    /// The last text of somebody else. Titles, unknown fields and line ends come from it.
    form: Option<String>,
    theirs: Vec<String>,
    clashes: Vec<Clash>,
    /// What is in the file, as far as it is known.
    now: Option<String>,
}
impl Work<'_> {
    fn step(&self, step: Step) -> Result<(), Why> {
        (self.hook)(step, self.path).map_err(|e| said(&e))
    }
    /// Takes in what the file had.
    fn take(&mut self, text: &str) -> Result<(), Why> {
        if is_newer(self.path, text) {
            return Err(Why::Newer);
        }
        self.form = Some(text.to_owned());
        if self.known.iter().any(|known| same(self.path, known, text)) {
            return Ok(());
        }
        let seen = self.seen.as_deref();
        let next = match self.wins {
            Wins::App => {
                self.place.aside(&flat(self.path), text.as_bytes())?;
                self.want.clone()
            }
            Wins::Both => {
                // A source control can have left both sides of a conflict in it.
                let whole = resolve(self.path, seen, text).map_err(|(why, _)| why)?;
                let (text, mut clashes) = match whole {
                    Some(whole) => {
                        // Its marks are no form: a file of fields could not be read with them.
                        self.form = Some(whole.text.clone());
                        (whole.text, whole.clashes)
                    }
                    None => (text.to_owned(), vec![]),
                };
                // What one has changed and the other has deleted stays.
                let joined = match &self.want {
                    Some(want) => {
                        let joined = join(self.path, seen, want, &text)?;
                        clashes.extend(joined.clashes);
                        joined.text
                    }
                    None => text,
                };
                self.clashes.extend(clashes);
                Some(joined)
            }
        };
        self.known.extend(next.clone());
        self.known.push(text.to_owned());
        self.theirs.push(text.to_owned());
        (self.want, self.seen) = (next, Some(text.to_owned()));
        Ok(())
    }
    /// The text for the file. What only the file has stays in it.
    fn out(&self) -> Result<Option<String>, Why> {
        let Some(want) = &self.want else { return Ok(None) };
        let Some(form) = &self.form else { return Ok(Some(want.clone())) };
        // The marks of a conflict are no text of somebody, and they would stay between the lines.
        if self.wins == Wins::App && !matches!(resolve(self.path, None, form), Ok(None)) {
            return Ok(Some(want.clone()));
        }
        match (onto(self.path, form, want), self.wins) {
            (Err(why), Wins::Both) => Err(why),
            (Err(_), Wins::App) => Ok(Some(want.clone())),
            (text, _) => text.map(Some),
        }
    }
    /// Reads what was replaced. Without an edit in the meantime it is what was read before.
    fn take_old(&mut self, old: &Path, before: Option<&[u8]>) -> Result<(), Why> {
        let blank = |text: &[u8]| text.iter().all(u8::is_ascii_whitespace);
        let had_text = before.is_some_and(|text| !blank(text));
        let mut pause = EMPTIED.into_iter();
        loop {
            match bytes(old) {
                Ok(None) => return Ok(()),
                Ok(Some(all)) if Some(&*all) == before => return Ok(()),
                // Somebody is about to write it: not every drive tells that. A file that only was
                // emptied in this moment had nothing new.
                Ok(Some(all)) if had_text && blank(&all) => match pause.next() {
                    Some(pause) => sleep(Duration::from_millis(pause)),
                    None => return Ok(()),
                },
                Ok(Some(all)) => match text(all) {
                    Ok(text) => return self.take(&text),
                    Err(_) => return self.place.aside_file(&flat(self.path), old),
                },
                Err(Why::Held) => return Err(Why::Held),
                Err(_) => return self.place.aside_file(&flat(self.path), old),
            }
        }
    }
    fn run(&mut self) -> Result<(), Why> {
        let (place, path) = (self.place, self.path);
        if !is_path(path) {
            return Err(Why::Name);
        }
        if self.want.as_ref().is_some_and(|text| text.len() > LIMIT) {
            return Err(Why::Large);
        }
        let folders: Vec<&str> = path.split('/').collect();
        let folders = &folders[..folders.len() - 1];
        if !place.way_to(folders, self.want.is_some())? {
            return Ok(());
        }
        place.way_to(&["tmp"], true)?;
        let (file, new) = (place.file(path), place.new_file(path));
        // A program that has ended can have left an edit here.
        let mut round = 0;
        while place.old_file(path, round).symlink_metadata().is_ok() {
            self.take_old(&place.old_file(path, round), None)?;
            round += 1;
        }
        let most = round + ROUNDS;
        // What the file had when the app wrote it last, in this save.
        let mut own = None::<String>;
        loop {
            self.step(Step::Reading)?;
            let before = bytes(&file)?;
            self.now = match before.clone().map(text) {
                None => None,
                Some(Ok(text)) => Some(text),
                Some(Err((why, _))) if self.wins == Wins::Both => return Err(why),
                Some(Err(_)) => {
                    place.aside(&flat(path), before.as_deref().unwrap_or_default())?;
                    Some(String::new())
                }
            };
            // An editor empties the file before it writes, and others take it away for a moment.
            let blank = |text: Option<&String>| text.is_none_or(|text| text.trim().is_empty());
            if blank(self.now.as_ref()) && !blank(self.seen.as_ref()) && self.now != own {
                self.now = settled(place, path, self.now.as_ref());
            }
            if let Some(now) = self.now.clone().filter(|_| self.now != own) {
                self.take(&now)?;
            }
            let out = self.out()?;
            if out == self.now {
                break;
            }
            if round == most {
                return Err(Why::Busy);
            }
            // Perforce and others make a file read-only until somebody says that they change it.
            if fs::metadata(&file).is_ok_and(|found| found.permissions().readonly()) {
                return Err(Why::Denied);
            }
            let before = self.now.as_ref().map(|text| text.as_bytes());
            let old = place.old_file(path, round);
            match &out {
                Some(text) => {
                    let made = self.step(Step::Writing).and_then(|()| {
                        write(&new, text.as_bytes(), Some(&file)).map_err(|e| said(&e))?;
                        self.step(Step::Replacing)?;
                        let between = || (self.hook)(Step::Between, path);
                        patient(|| swap::replace(&new, &file, &old, &between))
                    });
                    let _ = fs::remove_file(&new);
                    made?;
                }
                None => {
                    self.step(Step::Replacing)?;
                    patient(|| swap::put(&file, &old))?;
                }
            }
            self.step(Step::Replaced)?;
            let before = before.map(<[u8]>::to_vec);
            (self.now, own) = (out.clone(), out);
            swap::wait(&old);
            if let Err(why) = self.take_old(&old, before.as_deref()) {
                // Only a newer version of Fledgent or a broken text leads here. It goes back.
                if why != Why::Held {
                    place.aside_file(&flat(path), &old)?;
                }
                return Err(why);
            }
            round += 1;
        }
        self.step(Step::Cleaning)?;
        for round in 0..round {
            match fs::remove_file(place.old_file(path, round)) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(said(&e)),
                _ => {}
            }
        }
        if self.now.is_none() && folder_of(path).is_some() {
            // It stays when somebody has something else in it.
            let _ = fs::remove_dir(file.parent().expect("a skill has a folder"));
        }
        Ok(())
    }
}
fn save_one(place: &Place, job: &Job, wins: Wins, hook: Hook) -> Done {
    let Job { path, base, next } = job;
    let mut work = Work {
        place,
        path,
        wins,
        hook,
        want: next.clone(),
        seen: base.clone(),
        known: base.iter().chain(next).cloned().collect(),
        form: None,
        theirs: vec![],
        clashes: vec![],
        now: None,
    };
    let waits = work.run().err();
    let Work { now, theirs, clashes, .. } = work;
    Done { path: path.clone(), text: now, theirs, clashes, waits }
}
/// Saves some files of a project. The caller has its `Lock`, and never holds the database.
pub fn save(place: &Place, jobs: &[Job], wins: Wins, hook: Hook) -> Vec<Done> {
    let (next, done) = (AtomicUsize::new(0), Mutex::new(vec![]));
    let work = || {
        while let Some((at, job)) =
            Some(next.fetch_add(1, Ordering::Relaxed)).and_then(|at| Some((at, jobs.get(at)?)))
        {
            let one = save_one(place, job, wins, hook);
            done.lock().unwrap_or_else(|e| e.into_inner()).push((at, one));
        }
    };
    std::thread::scope(|threads| {
        for _ in 1..jobs.len().min(AT_ONCE) {
            threads.spawn(work);
        }
        work();
    });
    let mut done = done.into_inner().unwrap_or_else(|e| e.into_inner());
    done.sort_by_key(|(at, _)| *at);
    done.into_iter().map(|(_, one)| one).collect()
}
/// Cleans up after programs that have ended in the middle of a save. Files that still wait are saved
/// before this, because what was replaced can have an edit.
pub fn tidy(place: &Place) -> Result<(), Why> {
    if !place.way_to(&["tmp"], false)? {
        return Ok(());
    }
    let tmp = place.tmp();
    for file in fs::read_dir(&tmp).map_err(|e| said(&e))?.flatten() {
        let (name, file) = (file.file_name().to_string_lossy().into_owned(), file.path());
        if let Some(name) = name.strip_suffix(".swap") {
            let path = name.replace('+', "/");
            let now = is_path(&path).then(|| bytes(&place.file(&path)).ok().flatten()).flatten();
            match bytes(&file) {
                Ok(Some(old)) if Some(&old) == now.as_ref() => {}
                Ok(Some(old)) => place.aside(name, &old)?,
                Ok(None) => continue,
                Err(_) => {
                    place.aside_file(name, &file)?;
                    continue;
                }
            }
        }
        if name.ends_with(".swap") || name.ends_with(".part") {
            fs::remove_file(file).map_err(|e| said(&e))?;
        }
    }
    let _ = fs::remove_dir(tmp);
    Ok(())
}
/// Writes a small file beside the folder of the files, for this computer alone.
pub fn note(place: &Place, name: &str, text: &str) -> Result<(), Why> {
    place.own_folder(&[])?;
    let file = place.private().join(name);
    if bytes(&file)?.as_deref() == Some(text.as_bytes()) {
        return Ok(());
    }
    let new = file.with_extension("new");
    write(&new, text.as_bytes(), None).and_then(|()| fs::rename(new, file)).map_err(|e| said(&e))
}
/// Takes a project away from this computer: what people can want back goes into `removed/<name>/` of
/// the data folder, and the rest is deleted. The caller has its `Lock`.
pub fn put_away(place: &Place, name: &str) -> Result<(), Why> {
    place.own_folder(&[])?;
    for own in ["files", "kept", "copies", "place.json", "learned.json"] {
        let from = place.private().join(own);
        if fs::symlink_metadata(&from).is_err() {
            continue;
        }
        // A project that was deleted twice on one day has two of them.
        let free = |to: &PathBuf| fs::symlink_metadata(to.join(own)).is_err();
        let names = (1..100).map(|n| if n == 1 { name.to_owned() } else { format!("{name}-{n}") });
        let to = names.map(|name| place.removed(&name)).find(free).ok_or(Why::Folder)?;
        place.make_removed(&to)?;
        fs::rename(&from, to.join(own)).map_err(|e| said(&e))?;
    }
    fs::remove_dir_all(place.private()).map_err(|e| said(&e))
}
/// Says that this program writes the files of a project. It ends with the program in any case.
pub struct Lock(File);
impl Drop for Lock {
    /// A program that is just being started has the open files of this one for a moment, and would
    /// keep the lock for as long.
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}
impl Lock {
    /// None when another program has it for longer than `patience`.
    pub fn take(place: &Place, patience: Duration) -> Result<Option<Self>, Why> {
        let io = |e: io::Error| said(&e);
        place.own_folder(&[])?;
        let file = place.private().join("files.lock");
        let file =
            File::options().create(true).truncate(false).write(true).open(file).map_err(io)?;
        let until = Instant::now() + patience;
        loop {
            match file.try_lock() {
                Ok(()) => return Ok(Some(Lock(file))),
                Err(TryLockError::WouldBlock) if Instant::now() >= until => return Ok(None),
                Err(TryLockError::WouldBlock) => sleep(Duration::from_millis(3)),
                Err(TryLockError::Error(e)) => return Err(io(e)),
            }
        }
    }
}
