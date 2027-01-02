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
    io::{BufRead, BufReader, Lines, Write},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::mpsc::{channel, RecvTimeoutError, Sender},
    time::Duration,
};

/// The page asks as often while nobody looks at it. One answer takes about a millisecond.
const PAUSE: Duration = Duration::from_secs(5);
/// While none of them works, hardly anything can change.
const REST: Duration = Duration::from_secs(60);
/// A single answer can fail while the files of the sessions change.
const TRIES: usize = 3;

#[derive(Deserialize)]
struct Answer {
    reply: Reply,
}
#[derive(Deserialize)]
struct Reply {
    data: Option<Listing>,
}
#[derive(Deserialize)]
struct Listing {
    list: Vec<serde_json::Value>,
    #[serde(default)]
    chats: Vec<Chat>,
}
#[derive(Deserialize)]
struct Chat {
    agent: String,
    question: String,
    turn: String,
    mood: String,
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
    chat: Option<String>,
    look: Option<Look>,
    ended: Option<End>,
    /// A question of Fledgent itself. Nobody has to answer that.
    run: Option<serde::de::IgnoredAny>,
}

/// The same as on the page, see `moodOf` and `nameOf` in `apps/ui/src/features/terminals/model.ts`.
fn now(line: &str) -> Option<Now> {
    let Listing { list, chats } = serde_json::from_str::<Answer>(line).ok()?.reply.data?;
    let one = |x: Terminal| {
        let look = x.look.unwrap_or_default();
        let mood = match x.ended {
            Some(end) if end.code == 0.0 || end.stopped || end.lost => return None,
            Some(_) => Mood::Failed,
            None => serde_json::from_value(look.state.into()).unwrap_or(Mood::Open),
        };
        let name = look.title.or(x.title).or(look.prompt).or(x.task);
        let bare = name.is_none();
        Some(Session { id: x.id, name: name.unwrap_or(x.client), project: None, mood, bare, turn: None })
    };
    // One that this program does not understand must not hide the others.
    let known = list.into_iter().filter_map(|x| serde_json::from_value::<Terminal>(x).ok());
    let mut sessions: Vec<_> = known.filter(|x| x.run.is_none() && x.chat.is_none()).filter_map(one).collect();
    for chat in chats.into_iter().filter(|x| x.mood != "stopped") {
        sessions.push(Session {
            id: format!("chat/{}/{}", chat.agent, chat.question),
            name: "Team chat".into(),
            project: None,
            mood: serde_json::from_value(chat.mood.into()).unwrap_or(Mood::Open),
            turn: Some(chat.turn),
            bare: false,
        });
    }
    Some(Now { sessions })
}

/// Ends the watch when it is dropped.
pub struct Watch(#[allow(dead_code)] Sender<()>);

/// The program that knows how the sessions are doing. It ends when nobody can ask it any more.
struct App {
    program: Child,
    input: Option<ChildStdin>,
    lines: Lines<BufReader<ChildStdout>>,
}
impl App {
    fn open() -> Option<Self> {
        let mut program = start()?;
        let (input, output) = (program.stdin.take(), program.stdout.take()?);
        Some(Self { program, input, lines: BufReader::new(output).lines() })
    }
    /// Without an answer there is nothing to show, and the next window finds out why.
    fn ask(&mut self) -> Option<Now> {
        // Nothing else is asked, so every answer can have the same number.
        let ask = json!({ "call": 1, "message": { "op": "terminalList", "since": 0 } });
        writeln!(self.input.as_mut()?, "{ask}").ok()?;
        now(&self.lines.next()?.ok()?)
    }
}
impl Drop for App {
    fn drop(&mut self) {
        self.input = None;
        let _ = self.program.wait();
    }
}
/// How they are doing right now.
pub fn once() -> Option<Now> {
    App::open()?.ask()
}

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
            let Some(mut app) = App::open() else { return send(Event::Seen(None)) };
            loop {
                let mut seen = app.ask();
                for _ in 1..TRIES {
                    if seen.is_some() || over.recv_timeout(PAUSE) != Err(RecvTimeoutError::Timeout) {
                        break;
                    }
                    seen = app.ask();
                }
                let last = !seen.as_ref().is_some_and(Now::runs);
                let pause = if seen.as_ref().is_some_and(Now::busy) { PAUSE } else { REST };
                // A window came while it was asking, and that one knows more.
                if over.recv_timeout(Duration::ZERO) != Err(RecvTimeoutError::Timeout) {
                    break;
                }
                send(Event::Seen(seen));
                if last || over.recv_timeout(pause) != Err(RecvTimeoutError::Timeout) {
                    break;
                }
            }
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
            { "id": 9, "what": "is this" },
            { "id": "f", "client": "codex", "since": 1, "run": { "op": "drive" },
              "look": { "state": "working" } }
        ]);
        let line = json!({ "call": 1, "reply": { "ok": true, "data": { "list": list } } });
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
    fn a_closed_window_still_reports_one_target_per_chat() {
        let list = json!([
            { "id":"a", "client":"claude", "chat":"q-start", "look":{"state":"waiting"} },
            { "id":"b", "client":"codex", "chat":"q-start", "look":{"state":"idle"} },
            { "id":"c", "client":"codex", "member":"lens", "look":{"state":"waiting"} }
        ]);
        let chats = json!([{"agent":"shop","question":"q-start","turn":"q-next","mood":"waiting"}]);
        let line = json!({"reply":{"data":{"list":list, "chats":chats}}});
        let seen = now(&line.to_string()).unwrap();
        assert_eq!(seen.sessions.len(), 2);
        assert_eq!(seen.sessions[0].id, "c");
        assert_eq!(seen.sessions[1].id, "chat/shop/q-start");
        assert_eq!(seen.sessions[1].mood, Mood::Waiting);
        assert_eq!(seen.sessions[1].turn.as_deref(), Some("q-next"));
    }
    #[test]
    fn an_error_is_no_list() {
        assert_eq!(now(r#"{"call":1,"reply":{"ok":false,"error":"no"}}"#), None);
    }
}
