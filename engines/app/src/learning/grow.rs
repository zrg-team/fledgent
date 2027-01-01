//! An agent that learns without questions: when it starts a test by itself, and what comes of it.
use super::{evaluate::test_client, optimize::resolve};
use crate::{
    contracts::limit,
    fault::{because, from_code, Fault, Res, Text},
    home::World,
    paths::join,
    programs::{hidden, Family},
    types::{now, Agent, Documents, Grow, Origin, Trial, TrialState},
};
use fledgent_js as js;
use serde_json::Value;
use std::{
    io::Read,
    process::Stdio,
    thread,
    time::{Duration, Instant},
};

/// A skill test asks a client, so the agent starts at most one a day by itself.
const DAY: f64 = 86_400_000.0;
/// A client that hangs must not keep the background process busy for ever.
const LONGEST_TEST: Duration = Duration::from_secs(1800);

fn from_sessions(a: &Agent) -> bool {
    a.grow.as_ref().is_some_and(|g| g.sessions == Some(true))
}
fn from_documents(a: &Agent) -> bool {
    a.grow.as_ref().is_some_and(|g| g.documents == Some(true))
}
/// Whether the background process has something to do.
pub fn wakeful(a: &Agent) -> bool {
    let of = |d: &Documents| {
        d.every > 0.0 || d.queue.as_ref().is_some_and(|queue| !queue.names.is_empty())
    };
    a.settings.enabled || from_documents(a) || a.documents.as_ref().is_some_and(of)
}
/// Turns learning without questions on or off. What was learned stays.
pub fn allow(a: &mut Agent, sessions: Option<bool>, documents: Option<bool>) {
    let kind = |on: bool| if on { "growOn" } else { "growOff" };
    let mut grow = a.grow.take().unwrap_or_default();
    if let Some(on) = sessions {
        grow.sessions = Some(on);
        // New sessions are noticed only while the background process reads them.
        a.settings.enabled = on;
        a.settings.poll = 0.0;
        a.settings.error = Text::default();
        a.sleep_error = None;
        if on {
            // The user asked for it just now, so the first test does not wait for the next day.
            grow.tested = Some(0.0);
            if let Some(trial) = a.trial.as_mut().filter(|t| t.mode == Origin::Sleep) {
                trial.auto = Some(true);
            }
        }
        a.event(kind(on), "sessions");
    }
    if let Some(on) = documents {
        grow.documents = Some(on);
        if on {
            // Every document counts as new once, so drafts and earlier skills are looked at again.
            let d = a.documents.get_or_insert_with(Documents::default);
            for file in d.files.values_mut() {
                file.hash.clear();
            }
            (d.mark, d.halted) = (None, None);
            for draft in &mut d.drafts {
                draft.tried = None;
            }
        }
        a.event(kind(on), "documents");
    }
    a.grow = Some(grow);
}
fn waited(a: &Agent) -> bool {
    let tested = a.grow.as_ref().and_then(|g| g.tested).unwrap_or(0.0);
    now() - tested >= DAY
}
/// Whether there is enough new evidence for a test, and the last one was long enough ago.
pub fn testable<'a>(a: &Agent, ids: impl Iterator<Item = &'a str>) -> bool {
    let seen = a.grow.as_ref().and_then(|g| g.seen.as_deref()).unwrap_or_default();
    let new = ids.filter(|id| !seen.iter().any(|s| s == id)).count();
    let previous = a.policy.skills().iter().find(|s| s.origin == Origin::Sleep);
    let fits = previous.is_some() || a.policy.skills().len() < limit("maxSkills");
    let own = previous.and_then(|s| s.auto) == Some(true) || super::documents::own_room(a) > 0;
    fits && own && waited(a) && new >= limit("minExamples")
}
/// Whether a test that the agent prepared can start. After a failure it waits a day.
pub fn test_due(a: &Agent) -> bool {
    let own = a.trial.as_ref().filter(|t| from_sessions(a) && t.auto == Some(true));
    own.is_some_and(|t| t.state != TrialState::Waiting || waited(a))
}
/// Lets a client answer the questions of a skill test, in fresh contexts outside the project. The
/// test is ended when the user turns learning off.
pub fn run_test(world: &World, a: &Agent, alive: impl Fn() -> bool) -> Res<()> {
    let client = test_client(world, a)?;
    let most = limit("ownTestLimit").to_string();
    let mut c = hidden(&world.app);
    c.args(["sleep", "drive", "--root", &a.root, "--client", client.name(), "--confirm-usage"]);
    c.args(["--limit", &most]).current_dir(&world.data).env("FLEDGENT_ERRORS", "json");
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    let (mut child, family) = Family::start(&mut c)?;
    let mut errors = child.stderr.take().expect("it has a pipe");
    let said = thread::spawn(move || {
        let mut all = vec![];
        let _ = errors.read_to_end(&mut all);
        String::from_utf8_lossy(&all).into_owned()
    });
    let (start, mut looked) = (Instant::now(), Instant::now());
    let code = loop {
        if let Some(status) = child.try_wait()? {
            break status.code();
        }
        if looked.elapsed() > Duration::from_millis(2500) {
            looked = Instant::now();
            if !alive() || start.elapsed() > LONGEST_TEST {
                family.end(&mut child);
            }
        }
        thread::sleep(Duration::from_millis(200));
    };
    family.leave();
    if code == Some(0) {
        return Ok(());
    }
    let said = said.join().unwrap_or_default();
    let reason = reason_of(js::trim(&said).lines().last().unwrap_or_default());
    let reason = if reason.is_empty() { Text::Plain(client.name().into()) } else { reason };
    Err(Fault(because("testFailed", &reason)))
}
/// The last line of the test. It is a message with a code when it comes from the app itself.
fn reason_of(line: &str) -> Text {
    let Ok(said) = js::parse(line) else { return Text::Plain(js::cut(line, 180).to_owned()) };
    match said["code"].as_str().filter(|code| !code.is_empty()) {
        Some(code) => from_code(code, said["params"].as_object().cloned()),
        None => Text::Plain(said["text"].as_str().unwrap_or_default().to_owned()),
    }
}
/// Adds a skill that did better in its test, without another question. One that did not is dropped
/// if the agent made it by itself. Otherwise it stays, so the user can see why.
pub fn settle(a: &mut Agent) -> Res<bool> {
    let rev = a.rev;
    let done = |t: &&mut Trial| t.mode == Origin::Sleep && t.state != TrialState::Waiting;
    let Some(t) = a.trial.as_mut().filter(done) else { return Ok(false) };
    let good = t.state == TrialState::Review && t.rev == rev && t.skill.is_some();
    let auto = t.auto == Some(true);
    if !auto && !good {
        return Ok(false);
    }
    let name = t.skill.as_ref().map(|s| s.name.clone());
    if auto {
        let ids =
            t.proof.iter().filter_map(|p| p.examples.as_ref()).flatten().map(|e| e.id.clone());
        let seen = Some(ids.take(12).collect());
        if let Some(skill) = t.skill.as_mut().filter(|_| good) {
            skill.auto = Some(true);
        }
        a.grow = Some(Grow { seen, ..a.grow.take().unwrap_or_default() });
        a.sleep_error = None;
    }
    let had = a.policy.skills().iter().any(|s| Some(&s.name) == name.as_ref());
    resolve(a, good)?;
    if good && auto {
        a.event("growSessions", if had { "+0 ~1 -0" } else { "+1 ~0 -0" });
    }
    Ok(good)
}

/// Whether a script of the package is still there. Other commands can't be checked without running
/// them.
pub fn script_exists(root: &str) -> impl Fn(&str) -> bool {
    let text = std::fs::read_to_string(join(&[root, "package.json"])).ok();
    // Without a readable package file nothing is known.
    let scripts = text.and_then(|text| js::parse(&text).ok()).map(|v| v["scripts"].clone());
    move |command: &str| {
        let name = js::pattern!(r"^(?:pnpm|npm|yarn|bun)(?: run)? (\S+)$").captures(command);
        match (&scripts, name) {
            (Some(scripts), Some(name)) if command != "bun test" => scripts
                .as_object()
                .is_some_and(|all: &serde_json::Map<String, Value>| all.contains_key(&name[1])),
            _ => true,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        testing::{agent, stand_in, Desk},
        types::Client,
    };
    #[test]
    fn learning_wakes_an_agent() {
        let desk = Desk::new("allow");
        let mut a = agent(&desk);
        assert!(!wakeful(&a));
        allow(&mut a, None, Some(true));
        assert!(wakeful(&a) && a.documents.is_some() && !a.settings.enabled);
        allow(&mut a, Some(true), Some(false));
        assert!(wakeful(&a) && a.settings.enabled && a.events.len() == 3);
        assert!(testable(&a, ["1", "2", "3"].into_iter()));
        a.grow.as_mut().unwrap().seen = Some(vec!["1".into()]);
        assert!(!testable(&a, ["1", "2", "3"].into_iter()));
        a.grow.as_mut().unwrap().tested = Some(now());
        assert!(!testable(&a, ["4", "5", "6"].into_iter()));
        allow(&mut a, Some(false), None);
        assert!(!wakeful(&a));
    }
    #[test]
    fn a_script_that_is_gone_is_noticed() {
        let desk = Desk::new("scripts");
        assert!(script_exists(&desk.0)("pnpm lint"));
        desk.write("package.json", r#"{"scripts":{"test":"x"}}"#);
        let there = script_exists(&desk.0);
        assert!(
            there("pnpm test") && there("npm run test") && there("cargo test") && there("bun test")
        );
        assert!(!there("pnpm lint"));
    }
    #[test]
    fn a_test_says_why_it_failed() {
        let desk = Desk::new("test");
        let end = std::env::consts::EXE_SUFFIX;
        stand_in(&desk.at(&format!("bin/claude{end}")));
        std::fs::create_dir(desk.at(".fledgent")).unwrap();
        let vars = [("PATH".to_owned(), desk.at("bin"))];
        let mut w = World::new(desk.0.clone(), vars).unwrap();
        w.app = desk.at(&format!("app/fledgent-app{end}"));
        stand_in(&w.app);
        let mut a = agent(&desk);
        run_test(&w, &a, || true).unwrap();
        std::fs::write(
            format!("{}.says", w.app),
            r#"{"code":"clientNoReply","params":{"client":"claude"},"text":"x"}"#,
        )
        .unwrap();
        let e = run_test(&w, &a, || true).unwrap_err();
        assert!(e.is("testFailed") && js::text(&e.0).contains("clientNoReply"));
        std::fs::remove_file(desk.at(&format!("bin/claude{end}"))).unwrap();
        a.client = Client::Codex;
        std::thread::sleep(Duration::from_millis(400));
        assert!(run_test(&w, &a, || true).unwrap_err().is("testClientMissing"));
    }
}
