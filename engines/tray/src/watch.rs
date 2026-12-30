//! Looks after the sessions while there is no window. `fledgent-app` knows how, so this only asks it,
//! rarely, and lets go of it as soon as nothing runs any more.
use crate::{
    desk::{small, Mood, Now, Session},
    shell::send,
    Event,
};
use serde::Deserialize;
use serde_json::json;
use std::{
    io::{BufRead, BufReader, Write},
    process::{Child, Command, Stdio},
    sync::mpsc::{channel, RecvTimeoutError, Sender},
    time::Duration,
};

/// The page asks as often while nobody looks at it. One answer takes about a millisecond.
const PAUSE: Duration = Duration::from_secs(5);
/// While none of them works, hardly anything can change.
const REST: Duration = Duration::from_secs(60);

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
#[derive(Deserialize, Default)]
#[serde(default)]
struct End {
    code: f64,
    stopped: bool,
    lost: bool,
}
#[derive(Deserialize)]
struct Terminal {
    id: String,
    client: String,
    title: Option<String>,
    task: Option<String>,
    look: Option<Look>,
    ended: Option<End>,
    /// A question of Fledgent itself. Nobody has to answer that.
    run: Option<serde::de::IgnoredAny>,
}

/// The same as on the page, see `moodOf` and `nameOf` in `apps/ui/src/features/terminals/model.ts`.
fn now(line: &str) -> Option<Now> {
    let list = serde_json::from_str::<Answer>(line).ok()?.reply.data?.list;
    let one = |x: Terminal| {
        let look = x.look.unwrap_or_default();
        let mood = match x.ended {
            Some(end) if end.code == 0.0 || end.stopped || end.lost => return None,
            Some(_) => Mood::Failed,
            None => serde_json::from_value(look.state.into()).unwrap_or(Mood::Open),
        };
        let name = look.title.or(x.title).or(look.prompt).or(x.task).unwrap_or(x.client);
        Some(Session { id: x.id, name, project: None, mood })
    };
    Some(Now { sessions: list.into_iter().filter(|x| x.run.is_none()).filter_map(one).collect() })
}

/// Ends the watch when it is dropped.
pub struct Watch(#[allow(dead_code)] Sender<()>);

fn start() -> Option<Child> {
    let dir = crate::own_dir()?;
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
                let seen = said.and_then(|line| now(&line));
                let last = !seen.as_ref().is_some_and(Now::runs);
                let works = seen.as_ref().is_some_and(|now| now.all(Mood::Working).next().is_some());
                let pause = if works { PAUSE } else { REST };
                // A window came while it was asking, and that one knows more.
                if over.recv_timeout(Duration::ZERO) != Err(RecvTimeoutError::Timeout) {
                    break;
                }
                send(Event::Seen(seen));
                if last || over.recv_timeout(pause) != Err(RecvTimeoutError::Timeout) {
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
            { "id": "g", "client": "codex", "since": 1, "ended": { "at": 2, "code": 1 } },
            { "id": "h", "client": "codex", "since": 1, "ended": { "at": 2, "code": 1, "stopped": true } },
            { "id": "f", "client": "codex", "since": 1, "run": { "op": "drive" },
              "look": { "state": "working" } }
        ]);
        let line = json!({ "call": 1, "reply": { "ok": true, "data": { "at": 5, "ids": [], "list": list } } });
        let seen = now(&line.to_string()).unwrap();
        let all: Vec<_> = seen.sessions.iter().map(|s| (s.id.as_str(), s.name.as_str(), s.mood)).collect();
        assert_eq!(
            all,
            [
                ("a", "Ask me", Mood::Waiting),
                ("b", "Write", Mood::Waiting),
                ("c", "codex", Mood::Working),
                ("d", "codex", Mood::Open),
                ("g", "codex", Mood::Failed),
            ]
        );
        assert!(seen.runs());
    }
    #[test]
    fn an_error_is_no_list() {
        assert_eq!(now(r#"{"call":1,"reply":{"ok":false,"error":"no"}}"#), None);
    }
}
