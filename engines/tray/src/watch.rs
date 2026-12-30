//! Looks after the sessions while there is no window. `fledgent-app` knows how, so this only asks it,
//! rarely, and lets go of it as soon as nothing runs any more.
use crate::{
    desk::{small, Now, Session},
    shell::send,
    Event,
};
use serde::Deserialize;
use serde_json::json;
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::mpsc::{channel, RecvTimeoutError, Sender},
    time::Duration,
};

/// The page asks as often while nobody looks at the sessions.
const PAUSE: Duration = Duration::from_secs(15);

#[derive(Deserialize)]
struct Answer {
    reply: Reply,
}
#[derive(Deserialize)]
struct Reply {
    data: Option<Data>,
}
#[derive(Deserialize)]
struct Data {
    list: Vec<Terminal>,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Look {
    state: String,
    title: Option<String>,
    prompt: Option<String>,
}
#[derive(Deserialize)]
struct Terminal {
    id: String,
    client: String,
    title: Option<String>,
    task: Option<String>,
    look: Option<Look>,
    ended: Option<serde::de::IgnoredAny>,
    /// A question of Fledgent itself. Nobody has to answer that.
    run: Option<serde::de::IgnoredAny>,
}

/// The same as on the page, see `moodOf` and `nameOf` in `apps/ui/src/features/terminals/model.ts`.
fn now(line: &str) -> Option<Now> {
    let list = serde_json::from_str::<Answer>(line).ok()?.reply.data?.list;
    let mut now = Now::default();
    for x in list.into_iter().filter(|x| x.ended.is_none() && x.run.is_none()) {
        now.running += 1;
        let look = x.look.unwrap_or_default();
        match look.state.as_str() {
            "working" => now.working += 1,
            "waiting" => {
                let name = look.title.or(x.title).or(look.prompt).or(x.task).unwrap_or(x.client);
                now.waiting.push(Session { id: x.id, name });
            }
            _ => {}
        }
    }
    Some(now)
}

/// Ends the watch when it is dropped.
pub struct Watch(#[allow(dead_code)] Sender<()>);

fn start() -> Option<Child> {
    let own = std::env::current_exe().ok()?;
    let dir: PathBuf = own.parent()?.into();
    let mut app = Command::new(dir.join(format!("fledgent-app{}", std::env::consts::EXE_SUFFIX)));
    app.arg("--session").current_dir(dir);
    app.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No window for its text.
        app.creation_flags(0x0800_0000);
    }
    app.spawn().ok()
}

impl Watch {
    pub fn new() -> Self {
        let (hold, over) = channel::<()>();
        small("watch", move || {
            let Some(mut app) = start() else { return send(Event::Seen(None)) };
            let (input, output) = (app.stdin.take(), app.stdout.take());
            let (Some(mut input), Some(output)) = (input, output) else { return };
            let mut lines = BufReader::new(output).lines();
            for call in 1u64.. {
                let ask = json!({ "call": call, "message": { "op": "terminalList" } });
                let said = writeln!(input, "{ask}").ok().and_then(|()| lines.next()?.ok());
                // Without an answer there is nothing to show, and the next window finds out why.
                let seen = said.and_then(|line| now(&line)).filter(|now| now.running > 0);
                let last = seen.is_none();
                // A window came while it was asking, and that one knows more.
                if over.recv_timeout(Duration::ZERO) != Err(RecvTimeoutError::Timeout) {
                    break;
                }
                send(Event::Seen(seen));
                if last || over.recv_timeout(PAUSE) != Err(RecvTimeoutError::Timeout) {
                    break;
                }
            }
            // It ends when nobody can ask it any more.
            drop(input);
            let _ = app.wait();
        });
        Self(hold)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_like_the_page() {
        let list = json!([
            { "id": "a", "client": "claude", "agent": "x", "since": 1, "title": "A",
              "look": { "state": "waiting", "title": "Ask me", "tasks": [] } },
            { "id": "b", "client": "codex", "since": 1, "task": "Write", "look": { "state": "waiting" } },
            { "id": "c", "client": "codex", "since": 1, "look": { "state": "working" } },
            { "id": "d", "client": "codex", "since": 1 },
            { "id": "e", "client": "codex", "since": 1, "ended": { "at": 2, "code": 0 } },
            { "id": "f", "client": "codex", "since": 1, "run": { "op": "drive" },
              "look": { "state": "working" } }
        ]);
        let line = json!({ "call": 1, "reply": { "ok": true, "data": { "at": 5, "ids": [], "list": list } } });
        let seen = now(&line.to_string()).unwrap();
        assert_eq!((seen.running, seen.working), (4, 1));
        let names: Vec<_> = seen.waiting.iter().map(|s| (s.id.as_str(), s.name.as_str())).collect();
        assert_eq!(names, [("a", "Ask me"), ("b", "Write")]);
    }
    #[test]
    fn an_error_is_no_list() {
        assert_eq!(now(r#"{"call":1,"reply":{"ok":false,"error":"no"}}"#), None);
    }
}
