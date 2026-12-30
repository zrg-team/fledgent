//! fledgent-tray: the icon beside the clock, which is the menu bar on a Mac. The window with its browser
//! can end completely, and this small program stays. It says how the sessions are doing, and brings the
//! window back.
//!
//! It sleeps until somebody clicks or a window says something. Only while there is no window and a
//! session still runs, it asks `fledgent-app` now and then how that session is doing.
//!
//! It gets one JSON line on stdin and answers with one, see `Start` and `desk.rs`. With `--end` it asks
//! the one that runs to go.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod desk;
mod face;
mod shell;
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
    /// A window is there that knows the word, and what it says at first.
    Joined(u64, std::net::TcpStream, desk::Say),
    Said(desk::Say),
    Left(u64),
    /// How the sessions are doing, while there is no window. None when nothing runs any more.
    Seen(Option<desk::Now>),
    Clicked,
    Chosen(String),
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--end") {
        desk::end();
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
