//! Starts the programs of the clients, without a window, and waits only so long for them.
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::mpsc::{channel, Receiver},
    time::{Duration, Instant},
};

/// `dir` is outside every repo, so that no project settings or tools are loaded.
pub fn command(run: &[String], args: &[&str], dir: &Path) -> Option<Command> {
    let (exe, first) = run.split_first()?;
    let mut c = Command::new(exe);
    c.args(first).args(args).current_dir(dir).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    Some(c)
}
/// Sends the program's output here line by line, so that waiting for it can end.
pub fn listen(child: &mut Child) -> Receiver<String> {
    let (send, receive) = channel();
    if let Some(out) = child.stdout.take() {
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                if send.send(line).is_err() {
                    break;
                }
            }
        });
    }
    receive
}
/// Gives the program a moment to end by itself, then ends it.
pub fn end(mut child: Child, wait: Duration) -> bool {
    let until = Instant::now() + wait;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if Instant::now() < until => std::thread::sleep(Duration::from_millis(20)),
            _ => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    false
}

/// Codex as a server that answers questions about itself. It never gets a prompt here.
pub struct Codex {
    input: ChildStdin,
    lines: Receiver<String>,
    /// Answers to other questions than the one that is waited for.
    kept: Vec<Value>,
}
impl Codex {
    /// Runs `talk` with the server and then ends it. None when it does not start or answer.
    pub fn talk<T>(
        run: &[String],
        dir: &Path,
        talk: impl FnOnce(&mut Codex) -> Option<T>,
    ) -> Option<T> {
        let mut child = command(run, &["app-server"], dir)?.stdin(Stdio::piped()).spawn().ok()?;
        let lines = listen(&mut child);
        let done = child.stdin.take().and_then(|input| {
            let mut server = Codex { input, lines, kept: vec![] };
            let client = json!({ "name": "usage_check", "version": "1" });
            server.ask(0, "initialize", json!({ "clientInfo": client }))?;
            server.reply(0, Duration::from_secs(20))?;
            server.send(json!({ "method": "initialized" }))?;
            talk(&mut server)
        });
        end(child, Duration::from_secs(2));
        done
    }
    pub fn ask(&mut self, id: u64, method: &str, params: Value) -> Option<()> {
        let mut message = json!({ "id": id, "method": method });
        if !params.is_null() {
            message["params"] = params;
        }
        self.send(message)
    }
    fn send(&mut self, message: Value) -> Option<()> {
        writeln!(self.input, "{message}").and_then(|_| self.input.flush()).ok()
    }
    /// The answer to a question, or None when the program stays silent.
    pub fn reply(&mut self, id: u64, wait: Duration) -> Option<Value> {
        let until = Instant::now() + wait;
        loop {
            if let Some(i) = self.kept.iter().position(|v| v["id"] == id) {
                return Some(self.kept.swap_remove(i));
            }
            let left = until.saturating_duration_since(Instant::now());
            let line = self.lines.recv_timeout(left).ok()?;
            let answer = |v: &Value| v["id"].is_u64() && v["method"].is_null();
            self.kept.extend(serde_json::from_str(&line).ok().filter(answer));
        }
    }
}
