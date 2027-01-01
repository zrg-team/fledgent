//! What the sessions in terminals of the app ask the user, and how it is answered there. Most
//! questions are in the records of a client, where `engines/live` finds them. For an approval only
//! the screen has the choices, and some clients do not even write down that they wait.
use super::Service;
use crate::{
    clients::{
        dialog::{plain, Answer, Asks, Desk, Dialog, Kind, Screen},
        own,
    },
    fault,
    fault::Res,
    history::live::{Live, Session},
    terminal::Terminals,
    types::{now, Agent, Client},
};
use parking_lot::Mutex;
use serde::Deserialize;
use serde_json::{json, value::RawValue, Value};
use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
    thread,
    time::Duration,
};

/// A call that is allowed without a question is over sooner, or its client has drawn by then that
/// it runs.
const SILENT: f64 = 1500.0;

/// A session of any look, with what matters here.
struct Seen<'a> {
    client: Client,
    terminal: Option<&'a str>,
    state: &'a str,
    since: f64,
    asks: Option<&'a Asks>,
    command: Option<&'a str>,
    doing: &'a RawValue,
}
#[derive(Deserialize)]
struct Page<'a> {
    #[serde(borrow)]
    sessions: Vec<Row<'a>>,
}
#[derive(Deserialize)]
struct Row<'a> {
    client: Client,
    terminal: Option<String>,
    state: String,
    since: f64,
    asks: Option<Asks>,
    command: Option<String>,
    #[serde(borrow)]
    doing: &'a RawValue,
}
#[derive(Deserialize)]
struct Doing {
    at: f64,
}
impl Row<'_> {
    fn seen(&self) -> Seen<'_> {
        Seen {
            client: self.client,
            terminal: self.terminal.as_deref(),
            state: &self.state,
            since: self.since,
            asks: self.asks.as_ref(),
            command: self.command.as_deref(),
            doing: self.doing,
        }
    }
}
impl<'a> Seen<'a> {
    fn of(s: &'a Session) -> Self {
        Seen {
            client: s.client,
            terminal: s.terminal.as_deref(),
            state: &s.state,
            since: s.since,
            asks: s.asks.as_ref(),
            command: s.command.as_deref(),
            doing: &s.doing,
        }
    }
    /// Since when only its screen can tell what it asks. None when there is no reason to look.
    fn hidden(&self, now: f64) -> Option<f64> {
        let known = self.asks.is_some_and(|asks| asks.kind == Kind::Question && !asks.message);
        if self.state == "waiting" {
            let said = self.asks.is_some_and(|asks| asks.kind == Kind::Question);
            return (!said).then_some(self.since);
        }
        if known || self.state != "working" || !own(self.client).waits_silently() {
            return None;
        }
        let doing = serde_json::from_str::<Option<Doing>>(self.doing.get()).ok()??;
        (now - doing.at >= SILENT).then_some(doing.at)
    }
}
/// What a dialog asks, together with what the records say about it.
fn joined(asks: Option<&Asks>, command: Option<&str>, since: f64, dialog: &Dialog) -> Asks {
    let known = asks.filter(|asks| asks.kind != Kind::Question);
    let kind = known.map_or(Kind::Approval, |asks| asks.kind);
    let base = known.map_or_else(|| since.to_string(), |asks| asks.id.clone());
    let noted = known.and_then(|asks| asks.text.as_deref()).or(command);
    let text = match (noted, dialog.text.as_deref()) {
        // A plan is as it was written, without the marks of the screen.
        (Some(noted), _) if kind == Kind::Plan => Some(noted),
        // A screen wraps and shortens a command. But nobody may allow another one than it shows.
        (Some(noted), Some(shown)) => {
            let start: String = plain(shown).chars().take(40).collect();
            Some(if plain(noted).starts_with(&start) { noted } else { shown })
        }
        (_, shown) => shown,
    };
    Asks {
        id: format!("{base}-{}", dialog.mark()),
        kind,
        message: false,
        title: dialog.title.clone(),
        about: dialog.about.clone(),
        text: text.map(str::to_owned),
        questions: vec![dialog.choice()],
    }
}

/// A terminal of the app as the place where a session is answered.
struct Keys<'a> {
    terminals: &'a Terminals,
    id: &'a str,
}
impl Desk for Keys<'_> {
    fn press(&self, keys: &str) -> Res<()> {
        self.terminals.ask(&json!({ "op": "terminalWrite", "id": self.id, "text": keys }))
    }
    fn screen(&self) -> Option<Screen> {
        self.terminals.shown(self.id).map(|shown| Screen::new(&shown))
    }
    fn rest(&self, time: Duration) {
        thread::sleep(time);
    }
}

#[derive(Default)]
pub struct Answers {
    /// The last look at each screen. A dialog that stays there is read once.
    read: Mutex<HashMap<String, (Arc<str>, Option<Dialog>)>>,
    /// Two answers at once would press each other's keys.
    busy: Mutex<HashSet<String>>,
}
struct Turn<'a>(&'a Answers, &'a str);
impl Drop for Turn<'_> {
    fn drop(&mut self) {
        self.0.busy.lock().remove(self.1);
    }
}
impl Answers {
    /// The dialog on a screen, and whether the screen is the same as at the last look.
    fn dialog(
        &self,
        terminals: &Terminals,
        client: Client,
        id: &str,
    ) -> Option<(Option<Dialog>, bool)> {
        let shown = terminals.shown(id)?;
        let mut read = self.read.lock();
        if let Some((_, known)) = read.get(id).filter(|(text, _)| Arc::ptr_eq(text, &shown.text)) {
            return Some((known.clone(), true));
        }
        let dialog = own(client).dialog(&Screen::new(&shown));
        read.insert(id.to_owned(), (shown.text, dialog.clone()));
        Some((dialog, false))
    }
    /// What only the screen of a session says, with the time since when it waits. `late` is set when
    /// it surely asks something and the screen is still on its way.
    fn find(&self, terminals: &Terminals, s: &Seen, late: &mut bool) -> Option<(Asks, f64)> {
        let id = s.terminal?;
        let Some(since) = s.hidden(now()) else {
            self.read.lock().remove(id);
            return None;
        };
        let look = self.dialog(terminals, s.client, id);
        let settled = matches!(look, Some((Some(_), _) | (None, true)));
        *late |= s.state == "waiting" && !settled;
        let dialog = look?.0?;
        Some((joined(s.asks, s.command, since, &dialog), since))
    }
    /// Adds to a look what the screens say. It never waits, because lists of many sessions use it.
    pub fn add(&self, terminals: &Terminals, live: &mut Live) {
        for s in &mut live.sessions {
            if let Some((asks, since)) = self.find(terminals, &Seen::of(s), &mut false) {
                (s.state, s.since, s.asks) = ("waiting".into(), since, Some(asks));
            }
        }
    }
    /// The same for the text of a look. It stays as it is as long as no screen has a question.
    pub fn add_to(&self, terminals: &Terminals, live: Box<RawValue>) -> Res<Box<RawValue>> {
        let page: Page = serde_json::from_str(live.get())?;
        let look = |late: &mut bool| {
            let all = page.sessions.iter().enumerate();
            all.filter_map(|(i, s)| Some((i, self.find(terminals, &s.seen(), late)?)))
                .collect::<Vec<_>>()
        };
        let mut late = false;
        let mut found = look(&mut late);
        if late {
            // The terminals were only asked just now, and answer within a moment.
            thread::sleep(Duration::from_millis(60));
            found = look(&mut late);
        }
        if found.is_empty() {
            return Ok(live);
        }
        let mut all: Value = serde_json::from_str(live.get())?;
        for (i, (asks, since)) in found {
            let s = &mut all["sessions"][i];
            (s["state"], s["since"]) = ("waiting".into(), (since as i64).into());
            s["asks"] = serde_json::to_value(asks)?;
        }
        Ok(serde_json::value::to_raw_value(&all)?)
    }
    /// Gives the answers of the user to the question that they have seen.
    pub fn give(
        &self,
        app: &Service,
        a: &Agent,
        terminal: &str,
        ask: &str,
        answers: &[Answer],
    ) -> Res<()> {
        if !self.busy.lock().insert(terminal.to_owned()) {
            return Err(fault!("askGone"));
        }
        let _turn = Turn(self, terminal);
        let mut asked = None;
        // The first look at a screen has nothing yet, when nobody has looked at it before.
        for _ in 0..6 {
            let live = app.watcher.look(Some(&a.root))?;
            let page: Page = serde_json::from_str(live.get())?;
            let here = page.sessions.iter().filter(|s| s.terminal.as_deref() == Some(terminal));
            asked = here
                .filter_map(|s| {
                    let found =
                        self.find(&app.terminals, &s.seen(), &mut false).map(|(asks, _)| asks);
                    Some((s.client, found.or_else(|| s.asks.clone())?))
                })
                .find(|(_, asks)| asks.id == ask);
            if asked.is_some() {
                break;
            }
            thread::sleep(Duration::from_millis(80));
        }
        let (client, asks) = asked.ok_or_else(|| fault!("askGone"))?;
        let questions = &asks.questions;
        let fits = answers.len() == questions.len()
            && questions.iter().zip(answers).all(|(q, answer)| answer.fits(q));
        let given = answers.iter().filter(|answer| !answer.is_empty()).count();
        // Only in a message can something be left open.
        if !fits || given < if asks.message { 1 } else { questions.len() } {
            return Err(fault!("invalidInput"));
        }
        let keys = Keys { terminals: &app.terminals, id: terminal };
        own(client).answer(&keys, &asks, answers)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clients::dialog::{Choice, Line};
    fn dialog(text: &str) -> Dialog {
        let line = |label: &str| {
            let (number, label) = (None, label.to_owned());
            Line { number, label, about: None, ticked: None }
        };
        Dialog {
            title: None,
            about: None,
            text: Some(text.into()),
            question: "Run it?".into(),
            lines: vec![line("Yes"), line("No")],
            at: Some(0),
            writes: false,
            refuses: Some(1),
        }
    }
    fn asks(kind: Kind, text: Option<&str>) -> Asks {
        let (title, about, text) = (None, None, text.map(str::to_owned));
        Asks { id: "a".into(), kind, message: false, title, about, text, questions: vec![] }
    }
    #[test]
    fn the_command_is_whole_and_still_the_one_on_the_screen() {
        let text = |known: Option<&Asks>, command: Option<&str>, shown: &str| {
            joined(known, command, 5.0, &dialog(shown)).text.unwrap()
        };
        let whole = "cat > a.txt <<'X'\none\ntwo\nthree\nX";
        // The client shows only the start of it.
        assert_eq!(text(None, Some(whole), "cat > a.txt <<'X'"), whole);
        // Of two at once the screen can show the other one.
        assert_eq!(text(None, Some(whole), "rm -rf made"), "rm -rf made");
        assert_eq!(text(None, None, "rm -rf made"), "rm -rf made");
        // A plan on a screen has lost its marks.
        let plan = asks(Kind::Plan, Some("# Plan"));
        assert_eq!(text(Some(&plan), None, "Here is the plan"), "# Plan");
    }
    #[test]
    fn another_dialog_is_another_question() {
        let id = |text: &str| joined(None, None, 5.0, &dialog(text)).id;
        assert_eq!(id("one"), id("one"));
        assert_ne!(id("one"), id("two"));
        let known = asks(Kind::Approval, None);
        let found = joined(Some(&known), None, 5.0, &dialog("one"));
        assert!(found.id.starts_with("a-") && found.questions[0].own);
    }
    #[test]
    fn looks_at_a_screen_only_when_nothing_else_tells() {
        let run = RawValue::from_string(r#"{"at":1000,"label":"x"}"#.into()).unwrap();
        let none = RawValue::from_string("null".into()).unwrap();
        let question = Asks {
            questions: vec![Choice {
                header: None,
                text: "Which?".into(),
                many: false,
                own: true,
                options: vec![],
            }],
            ..asks(Kind::Question, None)
        };
        let permit = asks(Kind::Approval, None);
        let message = Asks { message: true, ..question.clone() };
        let of = |client, state, asks, doing| Seen {
            client,
            terminal: None,
            state,
            since: 7.0,
            asks,
            command: None,
            doing,
        };
        let look = |s: Seen, now| s.hidden(now);
        assert_eq!(look(of(Client::Claude, "waiting", Some(&permit), &run), 9000.0), Some(7.0));
        assert_eq!(look(of(Client::Claude, "waiting", Some(&question), &run), 9000.0), None);
        assert_eq!(look(of(Client::Claude, "working", None, &run), 9000.0), None);
        // These clients do not say that they wait.
        assert_eq!(look(of(Client::Codex, "working", None, &run), 9000.0), Some(1000.0));
        assert_eq!(look(of(Client::Codex, "working", Some(&message), &run), 9000.0), Some(1000.0));
        assert_eq!(look(of(Client::Opencode, "working", None, &run), 1200.0), None);
        assert_eq!(look(of(Client::Opencode, "working", None, &none), 9000.0), None);
        assert_eq!(look(of(Client::Opencode, "idle", None, &run), 9000.0), None);
    }
}
