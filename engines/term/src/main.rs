//! fledgent-term: a terminal for one program, so that the app can show it in its own window.
//! The first line on stdin says what to run, as JSON. The answer on stdout is a port of this
//! computer, where the app connects to see the output, to type, to change the size and to stop.
//! An agent goes on when the app closes. A `bound` program ends soon after, because nobody would
//! know that it still uses the plan of the user. With this program ends all that it started.
mod cell;
mod charsets;
mod children;
mod draft;
mod hub;
mod line;
mod paint;
mod past;
mod reflow;
mod screen;
mod text;
mod widths;

use children::Children;
use hub::{Act, Hub, Size, Words};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use screen::Terminal;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    io::{self, BufRead, Read, Write},
    process::exit,
    sync::{mpsc::channel, Arc, Mutex},
    thread,
    time::Duration,
};
use text::Text;

/// The app can start again in this time and find its bound program still running.
const GRACE: Duration = Duration::from_secs(4);
/// An agent that nobody looks at and that does nothing is ended after this long. It can be resumed.
const FORGOTTEN: Duration = Duration::from_secs(12 * 3600);

#[derive(Deserialize)]
struct Start {
    run: Vec<String>,
    cwd: String,
    cols: u16,
    rows: u16,
    key: String,
    proof: String,
    #[serde(default)]
    bound: bool,
}

/// The side of the terminal that a person sits at.
struct Desk {
    screen: Box<dyn MasterPty + Send>,
    keys: Box<dyn Write + Send>,
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { cols: cols.max(2), rows: rows.max(1), pixel_width: 0, pixel_height: 0 }
}

/// Only the start is answered here. After that nobody reads it any more.
fn answer(value: Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{value}").and_then(|_| out.flush());
}

/// Output and sizes in the order in which they came.
#[derive(Deserialize)]
#[serde(untagged)]
enum Shown {
    Text(String),
    Size(u16, u16),
}
/// Draws output without a program. Tests compare such pictures with those of the app.
#[derive(Deserialize)]
struct Sketch {
    cols: u16,
    rows: u16,
    windows: bool,
    shown: Vec<Shown>,
}

fn sketch(Sketch { cols, rows, windows, shown }: Sketch) -> String {
    let mut terminal = Terminal::new(cols.into(), rows.into(), windows);
    for part in shown {
        match part {
            Shown::Text(text) => terminal.show(&Text::new(false).take(text.as_bytes())),
            Shown::Size(cols, rows) => terminal.screen.resize(cols.into(), rows.into()),
        }
    }
    terminal.screen.picture()
}

fn run() -> Result<(), String> {
    let mut line = String::new();
    let mut said = io::stdin().lock();
    said.read_line(&mut line).map_err(|e| e.kind().to_string())?;
    while let Ok(asked) = serde_json::from_str(&line) {
        answer(json!({ "screen": sketch(asked) }));
        line.clear();
        said.read_line(&mut line).map_err(|e| e.kind().to_string())?;
        if line.is_empty() {
            return Ok(());
        }
    }
    drop(said);
    let start: Start = serde_json::from_str(&line).map_err(|_| "bad request")?;
    let (program, args) = start.run.split_first().ok_or("bad request")?;

    let mut command = CommandBuilder::new(program);
    command.args(args);
    command.cwd(&start.cwd);
    // By default the library mixes in the variables of the Windows registry, so the program
    // could find another client than the app did.
    command.env_clear();
    for (name, value) in std::env::vars_os() {
        command.env(name, value);
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");

    let mut children = Children::tie();
    let failed = |e: Box<dyn std::error::Error + Send + Sync>| e.to_string();
    let pair =
        native_pty_system().openpty(size(start.cols, start.rows)).map_err(|e| failed(e.into()))?;
    let mut output = pair.master.try_clone_reader().map_err(|e| failed(e.into()))?;
    let mut keys = pair.master.take_writer().map_err(|e| failed(e.into()))?;
    let mut child = pair.slave.spawn_command(command).map_err(|e| failed(e.into()))?;
    drop(pair.slave);
    children.lead(child.process_id());
    // Windows asks where the cursor is and waits for the answer before it shows anything.
    if cfg!(windows) {
        let _ = keys.write_all(b"\x1b[1;1R").and_then(|_| keys.flush());
    }

    let hub = Hub::new(Size { cols: start.cols, rows: start.rows });
    let desk = Arc::new(Mutex::new(Some(Desk { screen: pair.master, keys })));
    let (person, screen) = (desk.clone(), hub.clone());
    let killer = Mutex::new(child.clone_killer());
    let words = Words { key: start.key, proof: start.proof };
    let act = move |act| {
        let Ok(mut desk) = person.lock() else { return };
        let Some(desk) = desk.as_mut() else { return };
        match act {
            Act::Write(text) => {
                screen.typed(&text);
                let _ = desk.keys.write_all(text.as_bytes()).and_then(|_| desk.keys.flush());
            }
            Act::Resize { cols, rows } => {
                screen.resized(Size { cols, rows });
                let _ = desk.screen.resize(size(cols, rows));
            }
            Act::Look(_) | Act::Preview => {}
            Act::Stop => {
                if let Ok(mut killer) = killer.lock() {
                    let _ = killer.kill();
                }
            }
        }
    };
    let port = hub.open(words, act).map_err(|e| e.to_string())?;
    // The number tells the app what it can ask for. See hub.rs.
    answer(json!({ "port": port, "pid": std::process::id(), "v": 3 }));

    let (finished, end) = channel();
    let (screen, person) = (hub.clone(), desk.clone());
    thread::spawn(move || {
        let mut text = Text::new(cfg!(windows));
        let mut bytes = [0; 32768];
        while let Ok(n @ 1..) = output.read(&mut bytes) {
            let data = text.take(&bytes[..n]);
            if data.is_empty() {
                continue;
            }
            let answers = screen.show(&data);
            if answers.is_empty() {
                continue;
            }
            if let Some(desk) = person.lock().ok().as_mut().and_then(|desk| desk.as_mut()) {
                let _ = desk.keys.write_all(answers.as_bytes()).and_then(|_| desk.keys.flush());
            }
        }
        let _ = finished.send(());
    });

    let (watched, bound) = (hub.clone(), start.bound);
    let children = Arc::new(children);
    let all = children.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(500));
        let Some((left, quiet)) = watched.alone() else { continue };
        if left > if bound { GRACE } else { FORGOTTEN } && (bound || quiet > FORGOTTEN) {
            all.end();
            exit(0);
        }
    });

    let code = child.wait().map_err(|e| e.to_string())?.exit_code();
    // Closing the terminal sends the last output and ends the reader. A program that was left
    // behind can keep it open, so this does not wait for ever.
    if let Ok(mut desk) = desk.lock() {
        *desk = None;
    }
    let _ = end.recv_timeout(Duration::from_secs(2));
    // Whoever hears of the end can count on it.
    children.end();
    hub.end(code);
    Ok(())
}

fn main() {
    if let Err(error) = run() {
        answer(json!({ "error": error }));
    }
    exit(0);
}
