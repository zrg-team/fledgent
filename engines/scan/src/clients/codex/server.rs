//! Codex as a server that answers questions about itself.
use crate::run::{command, end, listen};
use serde_json::{json, Value};
use std::{
    io::Write,
    path::Path,
    process::{ChildStdin, Stdio},
    sync::mpsc::Receiver,
    time::{Duration, Instant},
};

/// It never gets a prompt here.
pub struct Server {
    input: ChildStdin,
    lines: Receiver<String>,
    /// Answers to other questions than the one that is waited for.
    kept: Vec<Value>,
}
impl Server {
    /// Runs `talk` with the server and then ends it. None when it does not start or answer.
    pub fn talk<T>(
        run: &[String],
        dir: &Path,
        talk: impl FnOnce(&mut Server) -> Option<T>,
    ) -> Option<T> {
        let mut child = command(run, &["app-server"], dir)?.stdin(Stdio::piped()).spawn().ok()?;
        let lines = listen(&mut child);
        let done = child.stdin.take().and_then(|input| {
            let mut server = Server { input, lines, kept: vec![] };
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
