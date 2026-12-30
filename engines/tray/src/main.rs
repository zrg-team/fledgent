//! fledgent-tray: the icon beside the clock, which is the menu bar on a Mac. The window with its browser
//! can end completely, and this small program stays. It says how the sessions are doing, and brings the
//! window back.
//!
//! It sleeps until somebody clicks or a window says something. Only while there is no window and a
//! session still runs, it asks `fledgent-app` now and then how that session is doing.
//!
//! It gets one JSON line on stdin and answers with one, see `Start` and `desk.rs`. With `--start` it
//! begins together with the computer and knows the rest itself. With `--end`, which the uninstaller
//! uses, it asks the one that runs to go. With `--now` it only says what it sees without a window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod desk;
mod face;
mod login;
mod news;
mod shell;
mod toast;
mod tray;
mod watch;

use std::{
    io::{self, BufRead},
    path::PathBuf,
};

#[derive(serde::Deserialize)]
pub struct Start {
    /// The program with the window.
    pub app: PathBuf,
    /// Where a window finds this program. See `desk.rs`.
    pub file: PathBuf,
}

/// What wakes this program.
pub enum Event {
    /// The loop is there.
    Began,
    /// A window is there that knows the word, and what it says at first.
    Joined(u64, std::net::TcpStream, desk::Say),
    Said(desk::Say),
    Left(u64),
    /// How the sessions are doing, while there is no window. None when nothing runs any more.
    Seen(Option<desk::Now>),
    /// What was new a moment ago is worth a notification, if it still is.
    Due,
    Clicked,
    Chosen(String),
}

/// The folder with the other programs.
pub fn own_dir() -> Option<PathBuf> {
    let own = std::env::current_exe().ok()?;
    let dir = own.parent()?;
    // See `dress`.
    let bundle = if cfg!(target_os = "macos") { dir.to_str()?.strip_suffix(BUNDLE) } else { None };
    Some(bundle.map_or_else(|| dir.into(), PathBuf::from))
}
const BUNDLE: &str = "/Fledgent.app/Contents/MacOS";
/// A Mac only shows notifications of a program that lies in a bundle. The build puts a copy of this
/// one into a bundle beside it, and this one becomes that one. It keeps its number, stdin and stdout.
#[cfg(target_os = "macos")]
fn dress() {
    use std::os::unix::process::CommandExt;
    let own = std::env::current_exe().ok();
    let dir = own.as_ref().and_then(|own| own.parent()?.to_str().map(str::to_owned));
    let Some(dir) = dir.filter(|dir| !dir.ends_with(BUNDLE)) else { return };
    let dressed = PathBuf::from(dir + BUNDLE).join("fledgent-tray");
    if dressed.is_file() {
        // It only comes back when that has failed, and then there are no notifications.
        let _ = std::process::Command::new(dressed).args(std::env::args_os().skip(1)).exec();
    }
}

/// Without a window that tells it something, it takes what the last one has said.
fn alone() -> Option<tray::Tray> {
    // Another one is there already.
    if desk::reach().is_some() {
        return None;
    }
    let file = desk::place()?;
    let kept = login::read(&file)?;
    let start = Start { app: kept.app.clone(), file };
    desk::open(&start.file).ok()?;
    Some(tray::Tray::alone(start, kept))
}

fn main() {
    let how = std::env::args().nth(1);
    if how.as_deref() == Some("--now") {
        let sessions = watch::once().map(|now| now.sessions);
        println!("{}", serde_json::to_string(&sessions).unwrap_or_default());
        return;
    }
    if how.as_deref() == Some("--end") {
        desk::end();
        login::leave();
        return;
    }
    #[cfg(target_os = "macos")]
    dress();
    if how.as_deref() == Some("--start") {
        if let Some(tray) = alone() {
            shell::run(tray);
        }
        return;
    }
    let mut line = String::new();
    let start = io::stdin().lock().read_line(&mut line).ok();
    let start = start.and_then(|_| serde_json::from_str::<Start>(&line).ok());
    let Some(start) = start else {
        eprintln!("fledgent-tray is started by the window of Fledgent");
        std::process::exit(1);
    };
    if let Err(problem) = desk::open(&start.file) {
        eprintln!("{problem}");
        std::process::exit(1);
    }
    shell::run(tray::Tray::new(start));
}
