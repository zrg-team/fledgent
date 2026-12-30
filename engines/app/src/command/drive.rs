//! Has a client answer the questions of a skill draft, in a terminal that the user watches.
use super::{again, options::usage};
use crate::{
    contracts::limit,
    fault,
    fault::Res,
    helpers::{fields, Follow},
    home::World,
    learning::{
        optimize::asks_for_command,
        runs::{About, Question, Run, Who},
    },
    programs::Stop,
    say::Say,
    service::Service,
    types::{now, Agent, Client, Trial, TrialExample, TrialState},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde_json::{json, Map, Value};
use std::{
    io::{stdin, stdout, IsTerminal, Write},
    sync::{
        mpsc::{channel, RecvTimeoutError},
        Arc,
    },
    thread,
    time::{Duration, Instant},
};

const LONGEST_ANSWER: usize = 24_000;

/// How many letters fit into a line of the terminal. It also learns to show colors.
fn terminal_width() -> usize {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::Console::*;
        let out = GetStdHandle(STD_OUTPUT_HANDLE);
        let mut mode = 0;
        if GetConsoleMode(out, &mut mode) != 0 {
            SetConsoleMode(out, mode | ENABLE_VIRTUAL_TERMINAL_PROCESSING);
        }
        let mut info: CONSOLE_SCREEN_BUFFER_INFO = std::mem::zeroed();
        if GetConsoleScreenBufferInfo(out, &mut info) != 0 {
            return (info.srWindow.Right - info.srWindow.Left + 1).max(0) as usize;
        }
    }
    #[cfg(unix)]
    unsafe {
        let mut size: libc::winsize = std::mem::zeroed();
        if libc::ioctl(libc::STDOUT_FILENO, libc::TIOCGWINSZ, &mut size) == 0 {
            return size.ws_col.into();
        }
    }
    0
}
struct Page {
    say: Say,
    /// Somebody sees it.
    live: bool,
    colors: bool,
    wide: usize,
}
const BOLD: &str = "1";
const RED: &str = "31";
const GREEN: &str = "32";
const YELLOW: &str = "33";
const CYAN: &str = "36";
const GRAY: &str = "90";
fn put(text: &str) {
    let mut out = stdout().lock();
    let _ = out.write_all(text.as_bytes()).and_then(|()| out.flush());
}
fn line(text: &str) {
    put(&format!("{text}\n"));
}
fn seconds(since: Instant) -> String {
    format!("{:.1} s", since.elapsed().as_secs_f64())
}
/// The texts that the client suggests to add to the skill.
fn suggested(reply: &str) -> Vec<String> {
    let part = reply.find('[').zip(reply.rfind(']')).and_then(|(a, b)| reply.get(a..=b));
    let list = part.and_then(|part| js::parse(part).ok());
    let list = list.as_ref().and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    let has = |x: &&Value| js::truthy(x.get("content"));
    list.iter().filter(has).map(|x| js::name(x.get("content"))).collect()
}
/// The session that a question comes from. Its request is at the end of the question.
fn example_of<'a>(trial: &'a Trial, prompt: &str) -> Option<&'a TrialExample> {
    trial.examples.iter().find(|e| js::trim_end(prompt).ends_with(&*e.intent))
}
impl Page {
    fn new(world: &World) -> Self {
        let live = stdout().is_terminal();
        let wide = Some(terminal_width()).filter(|wide| live && *wide > 0).unwrap_or(100);
        Page { say: Say::new(world), live, colors: live && world.var("NO_COLOR").is_none(), wide }
    }
    fn paint(&self, color: &str, text: &str) -> String {
        let end = if color == BOLD { "22" } else { "39" };
        match self.colors {
            true => format!("\x1b[{color}m{text}\x1b[{end}m"),
            false => text.to_owned(),
        }
    }
    /// Cuts a text to one line of the terminal, because a longer one could not be replaced.
    fn short(&self, text: &str) -> String {
        let line = js::pattern!(r"\s+").replace_all(text, " ");
        let (line, room) = (js::trim(&line), self.wide.saturating_sub(18));
        match js::length(line) > room {
            true => format!("{}…", js::cut(line, room.saturating_sub(1).max(8))),
            false => line.to_owned(),
        }
    }
    /// Breaks a sentence between words. The terminal would do it in the middle of one.
    fn prose(&self, text: &str) -> String {
        let mut lines = vec![String::new()];
        for word in text.split(' ') {
            let last = lines.last_mut().expect("there is always one");
            let longer = js::trim(&format!("{last} {word}")).to_owned();
            if js::length(&longer) > self.wide - 1 {
                lines.push(word.to_owned());
            } else {
                *last = longer;
            }
        }
        lines.join("\n")
    }
    /// Shows how long an answer takes. Without a terminal there is nobody to show it to.
    fn waiting<T>(&self, work: impl FnOnce() -> T) -> T {
        if !self.live {
            return work();
        }
        let since = Instant::now();
        let (end, ended) = channel::<()>();
        let done = thread::scope(|scope| {
            scope.spawn(move || {
                for frame in "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏".chars().cycle() {
                    let mark = self.paint(CYAN, &frame.to_string());
                    put(&format!("\r     {mark} {}  ", self.paint(GRAY, &seconds(since))));
                    let wait = ended.recv_timeout(Duration::from_millis(500));
                    if wait != Err(RecvTimeoutError::Timeout) {
                        return;
                    }
                }
            });
            let _end = end;
            work()
        });
        put("\r\x1b[2K");
        done
    }
    fn report(&self, trial: &Trial, prompt: &str, reply: &str, took: &str) {
        let time = self.paint(GRAY, took);
        if !asks_for_command(prompt) {
            let list = suggested(reply).into_iter();
            let mut lines: Vec<String> =
                list.map(|text| self.paint(CYAN, &format!("+ {}", self.short(&text)))).collect();
            if lines.is_empty() {
                lines.push(self.say.say("drive.unchanged", Value::Null));
            }
            return line(&format!("     {}  {time}", lines.join("\n     ")));
        }
        let command = js::trim(reply);
        let mark = match example_of(trial, prompt).map(|e| &*e.expected) {
            None | Some("") => self.paint(GREEN, "·"),
            Some(want) if want == command => self.paint(GREEN, "✓"),
            Some(want) => {
                let wanted = self.say.say("drive.expected", json!({ "command": want }));
                self.paint(YELLOW, &format!("✗ {wanted}"))
            }
        };
        line(&format!("     {}  {mark}  {time}", self.short(command)));
    }
}
/// The app shows it beside the skills. A busy database only means that it does so later.
struct Shown<'a> {
    app: &'a Service,
    id: &'a str,
    run: Mutex<Value>,
}
impl Shown<'_> {
    fn note(&self, change: Value, ended: bool) {
        let mut run = self.run.lock();
        if let Value::Object(item) = &mut run["items"][0] {
            item.extend(fields(change));
        }
        run["pulse"] = js::number(now());
        if ended {
            run["ended"] = js::number(now());
        }
        let _ = self.app.pool.get().and_then(|store| store.save_evaluation(self.id, &run));
    }
}
struct Work<'a> {
    app: &'a Arc<Service>,
    page: &'a Page,
    shown: &'a Shown<'a>,
    budget: Option<usize>,
}
impl Work<'_> {
    /// Round after round, until the draft can be judged.
    fn rounds(&self, a: &mut Agent, used: &mut usize, follow: Follow, asks: &Run) -> Res<()> {
        let say = |name: &str, params: Value| self.page.say.say(name, params);
        loop {
            let Some(trial) = a.trial.clone().filter(|t| t.state == TrialState::Waiting) else {
                return Ok(());
            };
            let count = trial.requests.len();
            if trial.rev != a.rev || count == 0 {
                return Err(fault!("runChanged"));
            }
            if let Some(most) = self.budget.filter(|most| *used + count > *most) {
                return Err(fault!("testAtLimit", limit = most));
            }
            let round = say("drive.round", json!({ "round": trial.round, "count": count }));
            line(&format!("\n{}", self.page.paint(BOLD, &round)));
            let mut replies = Map::new();
            self.shown.note(json!({ "steps": *used + count }), false);
            asks.plan(*used + count);
            for (step, q) in trial.requests.iter().enumerate() {
                follow(fields(json!({
                    "phase": "testing", "round": trial.round, "step": step, "steps": count
                })));
                *used += 1;
                let example = example_of(&trial, &q.prompt);
                let example = example.filter(|_| asks_for_command(&q.prompt));
                let about = example.map(|example| self.page.short(&example.intent));
                let shown = about.clone().unwrap_or_else(|| match asks_for_command(&q.prompt) {
                    true => self.page.short(&say("drive.question", json!({ "number": *used }))),
                    false => self.page.short(&say("drive.improve", Value::Null)),
                });
                line(&(self.page.paint(GRAY, &format!("{used:>3}  ")) + &shown));
                let since = Instant::now();
                let more = Question { about: about.as_deref(), ..Question::new(LONGEST_ANSWER) };
                let reply = self.page.waiting(|| asks.ask(&q.prompt, &more))?;
                self.page.report(&trial, &q.prompt, &reply, &seconds(since));
                replies.insert(q.id.clone(), reply.into());
                self.shown.note(json!({ "step": *used }), false);
            }
            // These answers were paid for, so they do not get lost when something else saves.
            again(self.app, &a.id, |current| {
                if current.trial.as_ref() != Some(&trial) || current.rev != a.rev {
                    return Err(fault!("runChanged"));
                }
                follow(fields(json!({ "step": count })));
                self.app.apply(json!({
                    "op": "answers", "id": a.id, "version": current.version, "answers": replies
                }))
            })?;
            *a = self.app.pool.get()?.get(&a.id)?;
        }
    }
}
fn agreed(page: &Page) -> Res<bool> {
    put(&page.say.say("drive.agree", Value::Null));
    let mut text = String::new();
    stdin().read_line(&mut text)?;
    Ok(js::trim(&text) == "RUN")
}
/// `budget` is the most questions the user wants to allow.
pub fn drive(
    app: &Arc<Service>,
    mut a: Agent,
    client: Client,
    budget: Option<f64>,
    confirmed: bool,
) -> Res<i32> {
    let page = Page::new(&app.world);
    let say = |name: &str, params: Value| page.say.say(name, params);
    if budget.is_some_and(|n| n.is_nan() || n.fract() != 0.0 || n < 1.0) {
        return Err(usage("--limit: 1, 2, 3 …"));
    }
    let budget = budget.map(|n| n as usize);
    let Some(trial) = a.trial.clone().filter(|t| t.state == TrialState::Waiting) else {
        return Err(fault!("noPendingRun"));
    };
    if !confirmed && !stdin().is_terminal() {
        return Err(fault!("confirmNeeded"));
    }
    let name = client.title();
    line(&page.paint(BOLD, &say("drive.title", json!({ "client": name }))));
    line(&page.paint(GRAY, &a.root));
    let mut sends = say("drive.sends", json!({ "client": name }));
    if let Some(more) = page.say.own(client, "tests") {
        sends += &format!(" {more}");
    }
    line(&page.prose(&sends));
    line(&page.prose(&match budget {
        Some(count) => say("drive.limited", json!({ "count": count })),
        None => say("drive.unlimited", json!({ "rounds": limit("maxRounds") })),
    }));
    if !confirmed && !agreed(&page)? {
        return Ok(0);
    }
    let (id, root) = (a.id.clone(), a.root.clone());
    let start = js::number(now());
    let run = json!({
        "from": "sessions", "client": client.name(), "auto": trial.auto == Some(true),
        "since": start, "pulse": start,
        "items": [{
            "name": "sessions", "label": "", "state": "testing", "step": 0,
            "steps": trial.requests.len()
        }]
    });
    let shown = Shown { app, id: &id, run: Mutex::new(run) };
    shown.note(json!({}), false);
    let mut used = 0;
    let work = Work { app, page: &page, shown: &shown, budget };
    let (end, ended) = channel::<()>();
    let done = thread::scope(|scope| {
        let shown = &shown;
        // A run without a sign of life counts as cut off.
        scope.spawn(move || {
            while ended.recv_timeout(Duration::from_secs(5)) == Err(RecvTimeoutError::Timeout) {
                shown.note(json!({}), false);
            }
        });
        let _end = end;
        app.follow("drive", Some(&id), false, |follow| {
            let (who, stop) = (Who { id: &id, root: &root }, Stop::default());
            let (op, auto) = ("drive", trial.auto == Some(true));
            let about = About { op, client, who, auto, stop, report: Some(follow) };
            app.runs.run(about, |asks| work.rounds(&mut a, &mut used, follow, asks))
        })
    });
    if let Err(e) = done {
        shown.note(json!({ "state": "failed", "problem": e.0 }), true);
        if !page.live {
            return Err(e);
        }
        let problem = page.prose(&page.say.problem(&e.0));
        line(&format!("\n{}", page.paint(RED, &problem)));
        line(&page.prose(&say("drive.saved", Value::Null)));
        return Ok(1);
    }
    let scores = a.trial.as_ref().and_then(|t| t.baseline.zip(t.candidate));
    // The user agreed to the whole way: test it, and add it if it helps.
    let added = app.finish(&id)?;
    let mut last = json!({ "state": if added { "added" } else { "same" } });
    if let Some(trial) = &a.trial {
        for (name, score) in [("before", trial.baseline), ("after", trial.candidate)] {
            if let Some(score) = score {
                last[name] = js::number(score);
            }
        }
    }
    shown.note(last, true);
    line("");
    if let Some((before, after)) = scores {
        let score = |n: f64| js::number((n * 100.0 + 0.5).floor());
        let both = json!({ "before": score(before), "after": score(after) });
        line(&page.prose(&say("drive.score", both)));
    }
    let used = json!({ "count": used });
    let (text, color) = match added {
        true => (format!("✓ {}", say("drive.better", used)), GREEN),
        false => (say("drive.same", used), YELLOW),
    };
    line(&page.paint(color, &page.prose(&text)));
    Ok(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn page(wide: usize, colors: bool) -> Page {
        let vars = [("FLEDGENT_LOCALE".to_owned(), "en".to_owned())];
        let w = World::new(std::env::temp_dir().to_string_lossy().into(), vars).unwrap();
        Page { say: Say::new(&w), live: false, colors, wide }
    }
    #[test]
    fn texts_fit_into_the_terminal() {
        let p = page(40, false);
        assert_eq!(p.short("  a\n  b  "), "a b");
        let short = p.short(&"x".repeat(99));
        assert_eq!(js::length(&short), 22);
        let prose = p.prose("one two three four five six seven eight nine ten");
        assert_eq!(prose, "one two three four five six seven eight\nnine ten");
        assert_eq!(page(1, false).prose("a b"), "\na\nb");
        assert_eq!(p.paint(RED, "x"), "x");
        assert_eq!(page(9, true).paint(BOLD, "x"), "\x1b[1mx\x1b[22m");
    }
    #[test]
    fn only_suggestions_with_a_text_are_shown() {
        let reply = r#"Here: [{"op":"append","content":"Use pnpm"},{"content":""},{"op":"x"}] ok"#;
        assert_eq!(suggested(reply), ["Use pnpm"]);
        for none in ["", "]x[", "[nope]", "{}"] {
            assert!(suggested(none).is_empty(), "{none}");
        }
    }
    #[test]
    fn the_answer_is_there_after_the_wait() {
        assert_eq!(Page { live: true, ..page(80, false) }.waiting(|| 7), 7);
    }
}
