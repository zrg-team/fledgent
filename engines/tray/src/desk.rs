//! Where the windows report. Each one keeps a connection open as long as it lives, so nobody has to look
//! whether it is still there. The place and the word for it are in a file that only the user can read.
use crate::{news::Texts, shell::send, Event};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    env, fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
/// Nobody else has to be let in, so one that says nothing is sent away soon.
const PATIENCE: Duration = Duration::from_secs(5);
/// One line of a window. Hundreds of sessions need much less.
const LONGEST: u64 = 1 << 20;

/// How a session is doing.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mood {
    Waiting,
    Working,
    /// Its client has nothing to do.
    Idle,
    /// It closed with an error. The others that have ended are not in the list.
    Failed,
    /// It runs, and nobody knows more.
    #[serde(other)]
    Open,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Session {
    pub id: String,
    pub name: String,
    /// The name of its project. Only the page knows it.
    #[serde(default)]
    pub project: Option<String>,
    pub mood: Mood,
    /// Only a team chat has a turn. It can finish entirely between polls.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<String>,
    /// The name is only that of its client. The page has a nicer one.
    #[serde(skip)]
    pub bare: bool,
}
#[derive(Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Now {
    pub sessions: Vec<Session>,
}
impl Now {
    pub fn all(&self, mood: Mood) -> impl Iterator<Item = &Session> {
        self.sessions.iter().filter(move |x| x.mood == mood)
    }
    /// Whether one can finish soon. That is also so for one about which nobody knows more.
    pub fn busy(&self) -> bool {
        self.sessions.iter().any(|x| matches!(x.mood, Mood::Working | Mood::Open))
    }
    pub fn runs(&self) -> bool {
        self.sessions.iter().any(|x| x.mood != Mood::Failed)
    }
}
/// The texts in the language of the user. The page has them, so they are not here a second time.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Words {
    pub open: String,
    pub quit: String,
    #[serde(default)]
    pub chat: Option<String>,
    /// With `{title}`.
    pub waiting: String,
    /// For one, and for more with `{count}`.
    pub working: [String; 2],
    pub news: Texts,
}
/// Something else that has finished. The page has the words for it.
#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Told {
    pub title: String,
    pub body: String,
}
/// What a window says. The first line has the word.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Say {
    key: String,
    /// Its program. The app can have moved since this one was started.
    pub app: Option<PathBuf>,
    pub words: Option<Words>,
    pub now: Option<Now>,
    /// A new version of the app that waits, in the words of the page.
    pub update: Option<String>,
    /// Whether the user looks at the window, and so needs no notification.
    pub seen: Option<bool>,
    /// Whether the user wants notifications at all.
    pub notify: Option<bool>,
    /// Whether this program starts together with the computer.
    pub login: Option<bool>,
    /// Whether to show only the icon at login.
    #[serde(rename = "iconOnly")]
    pub icon_only: Option<bool>,
    pub told: Option<Told>,
    /// The user does not want the icon, or a newer version of this program takes over.
    pub quit: bool,
}

fn word() -> io::Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| io::Error::other("no random numbers"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
/// The file is complete as soon as it is there.
fn save(file: &Path, text: &str) -> io::Result<()> {
    let part = file.with_extension("part");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&part)?.write_all(text.as_bytes())?;
    fs::rename(part, file)
}

pub fn open(file: &Path) -> io::Result<()> {
    let door = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let key = word()?;
    let place = json!({ "port": door.local_addr()?.port(), "key": key, "version": VERSION });
    save(file, &place.to_string())?;
    let mut out = io::stdout();
    writeln!(out, "{place}").and_then(|()| out.flush())?;
    small("desk", move || {
        for (id, window) in (1..).zip(door.incoming()) {
            let Ok(window) = window else { continue };
            let key = key.clone();
            small("window", move || {
                hear(id, window, &key);
            });
        }
    });
    Ok(())
}
/// Where the icon says how to reach it, also when no window has told it.
pub fn place() -> Option<PathBuf> {
    let moved = env::var_os("FLEDGENT_HOME").filter(|dir| !dir.is_empty()).map(PathBuf::from);
    Some(moved.or_else(|| Some(env::home_dir()?.join(".fledgent")))?.join("tray.json"))
}
/// Reaches the icon that runs, and says who it is for.
pub fn reach() -> Option<(TcpStream, Value)> {
    let place: Value = serde_json::from_slice(&fs::read(place()?).ok()?).ok()?;
    let at = SocketAddr::from((Ipv4Addr::LOCALHOST, u16::try_from(place["port"].as_u64()?).ok()?));
    Some((TcpStream::connect_timeout(&at, PATIENCE).ok()?, place))
}
/// Asks the icon of this user to go, and waits until it has. The uninstaller does this. It must not
/// simply end every program with this name, because another copy of the app can have one too.
pub fn end() -> Option<()> {
    let (mut icon, place) = reach()?;
    icon.set_read_timeout(Some(PATIENCE)).ok()?;
    writeln!(icon, "{}", json!({ "key": place["key"], "quit": true })).ok()?;
    // The connection ends together with it.
    io::copy(&mut icon, &mut io::sink()).ok().map(|_| ())
}
/// A thread that needs little memory.
pub fn small(name: &str, work: impl FnOnce() + Send + 'static) {
    let _ = thread::Builder::new().name(name.into()).stack_size(128 << 10).spawn(work);
}

fn hear(id: u64, window: TcpStream, key: &str) -> Option<()> {
    let ear = window.try_clone().ok()?;
    ear.set_read_timeout(Some(PATIENCE)).ok()?;
    let mut lines = BufReader::with_capacity(1024, &ear);
    let mut next = || {
        let mut line = String::new();
        let count = lines.by_ref().take(LONGEST).read_line(&mut line).ok()?;
        serde_json::from_str::<Say>(&line).ok().filter(|_| count > 0)
    };
    let first = next().filter(|say| say.key == key)?;
    // On Windows both handles of a connection have a limit of their own, and this is the one that reads.
    ear.set_read_timeout(None).ok()?;
    send(Event::Joined(id, window, first));
    while let Some(say) = next() {
        send(Event::Said(say));
    }
    send(Event::Left(id));
    Some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_can_say_only_a_part() {
        let line = r#"{"now":{"sessions":[{"id":"1","name":"A","mood":"idle"},{"id":"2","name":"B","mood":"starting"}]}}"#;
        let say: Say = serde_json::from_str(line).unwrap();
        let moods: Vec<_> = say.now.unwrap().sessions.iter().map(|x| x.mood).collect();
        assert_eq!(moods, [Mood::Idle, Mood::Open]);
        assert!(say.words.is_none() && !say.quit && say.key.is_empty() && say.seen.is_none());
    }
    #[test]
    fn every_word_is_another_one() {
        let (a, b) = (word().unwrap(), word().unwrap());
        assert_eq!(a.len(), 64);
        assert_ne!(a, b);
    }
}
