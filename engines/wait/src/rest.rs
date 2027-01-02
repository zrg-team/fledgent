//! Keeps an agent awake while there is nothing to do.
use crate::documents::{changed_at, same_time, Documents};
use fledgent_files::{glance, Place};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fmt::Write as _,
    io::{self, Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread::sleep,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

/// The app takes an agent for asleep when it has heard nothing for 15 seconds.
const PULSE: Duration = Duration::from_secs(3);
/// Looking at all documents and files costs much more than a pulse, and nobody waits for it.
const DOCUMENTS: Duration = Duration::from_secs(15);
/// A new build of the app is complete after this many milliseconds.
const BUILDING: f64 = 5000.0;

/// See `Rest` in engines/app/src/service/watch.rs.
#[derive(Deserialize)]
struct Task {
    id: String,
    /// Changes when another process takes over.
    generation: String,
    db: PathBuf,
    /// The hash of the saved agent.
    agent: String,
    /// The program of the app.
    cli: PathBuf,
    /// When it was built. Times are milliseconds since 1970.
    built: f64,
    until: f64,
    documents: Option<Documents>,
    /// A version from before the files counted does not send it.
    files: Option<Files>,
    /// How the app goes on.
    run: Vec<String>,
    cwd: PathBuf,
}
/// The files of the project, and what they looked like when the app has read them.
#[derive(Deserialize)]
struct Files {
    /// The data folder of the app.
    data: PathBuf,
    /// The folder of the project, when its files are there.
    root: Option<PathBuf>,
    mark: String,
}
impl Files {
    fn changed(&self, id: &str) -> bool {
        let place = match &self.root {
            Some(root) => Place::in_project(&self.data, id, root),
            None => Place::managed(&self.data, id),
        };
        glance(&place).mark != self.mark
    }
}
enum Look {
    Rest,
    /// There is something to do for the app.
    Wake,
    /// Another process does this work now, or nobody has to.
    Leave,
}

fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}
fn hash(text: &str) -> String {
    Sha256::digest(text).iter().fold(String::new(), |mut all, byte| {
        let _ = write!(all, "{byte:02x}");
        all
    })
}
fn open(task: &Task) -> rusqlite::Result<Connection> {
    let db = Connection::open_with_flags(
        &task.db,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    db.busy_timeout(Duration::from_secs(2))?;
    // A lost pulse does no harm, so it does not have to reach the disk at once.
    db.execute_batch("PRAGMA synchronous=NORMAL; PRAGMA cache_size=-128")?;
    Ok(db)
}
/// How long to leave the documents alone after a look that took this long. Many files on a slow
/// drive are looked at less often.
fn pause(took: Duration) -> Duration {
    DOCUMENTS.max(took * 50)
}
/// Says that the agent is awake, and looks whether anybody has changed it.
fn ask(db: &Connection, task: &Task, seen: &mut i64) -> rusqlite::Result<Look> {
    let beat = "UPDATE workers SET pulse=?1 WHERE agent=?2 AND generation=?3";
    if db.prepare_cached(beat)?.execute(params![now() as i64, task.id, task.generation])? != 1 {
        return Ok(Look::Leave);
    }
    // It is different after every change by another program.
    let version = db.prepare_cached("PRAGMA data_version")?.query_row([], |r| r.get(0))?;
    if *seen != version {
        let body: Option<String> = db
            .prepare_cached("SELECT body FROM agents WHERE id=?1")?
            .query_row([&task.id], |r| r.get(0))
            .optional()?;
        match body {
            None => return Ok(Look::Leave),
            Some(body) if hash(&body) != task.agent => return Ok(Look::Wake),
            _ => *seen = version,
        }
    }
    Ok(Look::Rest)
}
fn wake(task: &Task) -> io::Result<()> {
    let (app, args) = task.run.split_first().ok_or(io::ErrorKind::InvalidInput)?;
    let mut command = Command::new(app);
    command.args(args).current_dir(&task.cwd);
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS and CREATE_NEW_PROCESS_GROUP, like the app does it.
        command.creation_flags(0x208);
    }
    #[cfg(unix)]
    unsafe {
        use std::os::unix::process::CommandExt;
        command.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }
    command.spawn().map(drop)
}

pub fn run() -> Result<(), String> {
    let mut text = String::new();
    io::stdin().read_to_string(&mut text).map_err(|e| e.to_string())?;
    let task: Task = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    drop(text);
    let mut db = Some(open(&task).map_err(|e| e.to_string())?);
    // From here on the app can end.
    let mut out = io::stdout();
    writeln!(out, "ready").and_then(|_| out.flush()).map_err(|e| e.to_string())?;

    let (mut seen, mut lost) = (-1, 0);
    let mut next = Instant::now();
    loop {
        if !task.db.exists() {
            return Ok(());
        }
        let look = match &db {
            Some(db) => ask(db, &task, &mut seen),
            None => open(&task).map(|again| {
                db = Some(again);
                Look::Rest
            }),
        };
        let mut due = match look {
            Ok(Look::Leave) => return Ok(()),
            Ok(Look::Wake) => true,
            Ok(Look::Rest) => {
                lost = 0;
                false
            }
            // The database can be busy for a while. After a minute the app has to find out more.
            Err(_) => {
                lost += 1;
                db = None;
                lost > 20
            }
        };
        due |= now() >= task.until;
        // While a build writes this file, it is missing or new.
        due |= changed_at(&task.cli)
            .is_some_and(|at| !same_time(at, task.built) && now() - at > BUILDING);
        if !due && Instant::now() >= next {
            let start = Instant::now();
            due = task.files.as_ref().is_some_and(|files| files.changed(&task.id))
                || task.documents.as_ref().is_some_and(Documents::changed);
            next = Instant::now() + pause(start.elapsed());
        }
        // The program can be missing for a moment while the app is updated. Then it is tried again.
        if due && wake(&task).is_ok() {
            return Ok(());
        }
        sleep(PULSE);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn documents_are_looked_at_less_often_than_the_pulse() {
        assert_eq!(pause(Duration::from_millis(5)), DOCUMENTS);
        assert_eq!(pause(Duration::from_secs(1)), Duration::from_secs(50));
        // The app starts another process after 15 seconds without a pulse.
        assert!(PULSE * 3 < Duration::from_secs(15));
    }
}
