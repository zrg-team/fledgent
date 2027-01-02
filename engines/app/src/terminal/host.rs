//! Starts `fledgent-term`, and listens to it. It does not end with this process: the app can start
//! again, and its agents go on meanwhile.
use super::view::Size;
use crate::{
    fault,
    fault::Res,
    home::{there, World},
    programs::detached,
};
use fledgent_js as js;
use parking_lot::{Condvar, Mutex};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use serde_with::skip_serializing_none;
use std::{
    io::{BufRead, BufReader, Write},
    net::{Shutdown, TcpStream},
    process::Stdio,
    sync::mpsc::channel,
    thread,
    time::Duration,
};

/// Starting takes milliseconds. A virus scanner can hold up the first time.
const PATIENCE: Duration = Duration::from_secs(15);

/// Where a running terminal listens, and the two words that both sides know each other by. `v` is
/// missing for a program that was started before there were pictures. It says everything at once.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Address {
    pub port: u16,
    pub v: Option<u32>,
    pub key: String,
    pub proof: String,
}
pub struct Run {
    pub run: Vec<String>,
    /// The folder of the program in the terminal.
    pub cwd: String,
    pub env: Vec<(String, String)>,
    pub size: Size,
    /// Ends soon after the app does.
    pub bound: bool,
    /// Somebody works in it themselves. What they start there is not a part of this app, and
    /// `fledgent-live` knows it by this.
    pub by_hand: bool,
}
pub fn host(world: &World, task: Run) -> Res<Address> {
    #[derive(Deserialize)]
    struct Started {
        port: Option<u16>,
        v: Option<u32>,
        error: Option<String>,
    }
    let file = world.sibling("term");
    let name = crate::paths::basename(&file).to_owned();
    if !there(&file) {
        return Err(fault!("scannerMissing", name = name));
    }
    let failed = |detail: String| fault!("terminalNotStarted", detail = detail);
    let word = || crate::home::random(32);
    let (key, proof) = (word(), word());
    let mut c = detached(&file);
    if task.by_hand {
        c.arg("shell");
    }
    // Its own folder is the one of the data, so that it does not hold a project.
    c.current_dir(&world.data).env_clear().envs(task.env);
    c.stdin(Stdio::piped()).stdout(Stdio::piped());
    let mut child = c.spawn().map_err(|e| failed(e.to_string()))?;
    let request = json!({
        "run": task.run, "cwd": task.cwd, "cols": task.size.cols, "rows": task.size.rows,
        "key": key, "proof": proof, "bound": task.bound
    });
    // When it does not read this, it ends, and that is noticed below.
    let _ = child.stdin.take().unwrap().write_all((js::text(&request) + "\n").as_bytes());
    let out = child.stdout.take().unwrap();
    let (send, lines) = channel();
    thread::Builder::new().stack_size(128 << 10).spawn(move || {
        let mut line = String::new();
        let _ = BufReader::new(out).read_line(&mut line);
        let _ = send.send(line);
    })?;
    let Ok(line) = lines.recv_timeout(PATIENCE) else {
        let _ = child.kill();
        return Err(failed("timeout".into()));
    };
    // Somebody has to take note of its end, or a dead process stays on the list of the system.
    #[cfg(unix)]
    thread::Builder::new().stack_size(64 << 10).spawn(move || child.wait())?;
    let said: Started = serde_json::from_str(&line).map_err(|_| failed(name.clone()))?;
    let port = said.port.ok_or_else(|| failed(said.error.unwrap_or(name)))?;
    Ok(Address { port, v: said.v, key, proof })
}

/// What somebody has begun to write in the program and not sent.
#[derive(Deserialize, Clone, Copy, Default, Debug, PartialEq)]
pub struct Draft {
    /// How many letters.
    pub count: usize,
    /// They can also be keys that have answered a question, and are in no field any more.
    pub keys: bool,
}
/// What `fledgent-term` says, one line at a time.
#[derive(Deserialize, Default, Debug)]
pub struct Line {
    /// Read-only sample of the most recent rows for Team chat.
    pub preview: Option<String>,
    /// All that can be seen now, as output for an empty terminal of this size.
    pub screen: Option<String>,
    /// Comes with the preview. A program from before messages does not say it.
    pub draft: Option<Draft>,
    /// This picture does not follow what was said before it.
    #[serde(default)]
    pub gap: bool,
    /// Only from an old program: the place in the whole output where it starts to repeat it.
    pub from: Option<u64>,
    pub data: Option<String>,
    pub cols: Option<f64>,
    pub rows: Option<f64>,
    pub exit: Option<f64>,
}
/// macOS refuses to close both directions when the other side has closed its own already, and then it
/// closes neither. The terminal would wait for this one until its patience ends.
fn shut(socket: &TcpStream, how: Shutdown) -> std::io::Result<()> {
    socket.shutdown(how).or_else(|_| socket.shutdown(Shutdown::Write))
}
#[derive(Default)]
struct Ends {
    socket: Option<TcpStream>,
    /// What was said before there was a connection.
    early: Vec<u8>,
    /// How it was closed before there was one.
    over: Option<Shutdown>,
    held: bool,
}
/// The connection to a terminal.
#[derive(Default)]
pub struct Wire {
    ends: Mutex<Ends>,
    freed: Condvar,
}
impl Wire {
    pub fn tell(&self, message: &Value) {
        let mut ends = self.ends.lock();
        let line = js::text(message) + "\n";
        match &mut ends.socket {
            // Its end is noticed by the thread that listens.
            Some(socket) => _ = socket.write_all(line.as_bytes()),
            None => ends.early.extend(line.as_bytes()),
        }
    }
    /// What was said without a connection.
    #[cfg(test)]
    pub fn told(&self) -> String {
        String::from_utf8(std::mem::take(&mut self.ends.lock().early)).unwrap()
    }
    #[cfg(test)]
    pub fn is_held(&self) -> bool {
        self.ends.lock().held
    }
    /// Lets the terminal wait, because nobody reads what it says.
    pub fn hold(&self, on: bool) {
        let mut ends = self.ends.lock();
        if ends.held != on {
            ends.held = on;
            self.freed.notify_all();
        }
    }
    /// With `Shutdown::Write` its last words still arrive.
    pub fn close(&self, how: Shutdown) {
        let mut ends = self.ends.lock();
        (ends.over, ends.held) = (Some(how), false);
        if let Some(socket) = &ends.socket {
            let _ = shut(socket, how);
        }
        self.freed.notify_all();
    }
    fn connect(&self, at: &Address) -> std::io::Result<TcpStream> {
        // A port without a program takes seconds to say so. Nobody waits for it meanwhile.
        let mut socket = TcpStream::connect(("127.0.0.1", at.port))?;
        socket.set_nodelay(true)?;
        let v = at.v.map_or(String::new(), |v| format!(" {v}"));
        let mut ends = self.ends.lock();
        socket.write_all(format!("{}{v}\n", at.key).as_bytes())?;
        socket.write_all(&std::mem::take(&mut ends.early))?;
        if let Some(how) = ends.over {
            shut(&socket, how)?;
        }
        ends.socket = Some(socket.try_clone()?);
        Ok(socket)
    }
    /// Passes on what the terminal says until the connection ends.
    pub fn listen(&self, at: &Address, mut hear: impl FnMut(Line)) {
        #[derive(Deserialize)]
        struct Hello {
            proof: String,
        }
        let Ok(socket) = self.connect(at) else { return };
        let mut lines = BufReader::new(socket);
        let (mut line, mut known) = (vec![], false);
        while let Ok(1..) = lines.read_until(b'\n', &mut line) {
            if known {
                let Ok(said) = serde_json::from_slice(&line) else { break };
                hear(said);
            } else {
                // After the end of a terminal its port can belong to any other program.
                let hello = serde_json::from_slice::<Hello>(&line);
                if hello.map_or(true, |hello| hello.proof != at.proof) {
                    break;
                }
                known = true;
            }
            line.clear();
            // A picture can be large, and the next one is often far away.
            line.shrink_to(1 << 16);
            self.freed.wait_while(&mut self.ends.lock(), |ends| ends.held);
        }
        self.close(Shutdown::Both);
    }
}
