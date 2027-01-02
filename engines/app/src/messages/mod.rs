//! Messages that agents send to other sessions of the same project. Nobody types them: an agent writes
//! one with `freehand send`, it is kept here, and a small process brings it to the other session as soon
//! as that one is free, see `post.rs`. It never counts as the word of the user. Only sessions in
//! terminals of the app take part, and only while the user has turned this on for the project.
pub mod ask;
mod place;
mod post;
mod rows;
#[cfg(test)]
mod tests;
mod words;

pub use post::{deliver, rouse, Letter, WayIn, CARRIES};
pub(crate) use rows::TABLES;
pub use words::{how, sent, sessions};

use crate::{
    fault,
    fault::{Fault, Res, Text},
    home::{random, World},
    programs::hidden,
    project::hash,
    service::Service,
    terminal::{About, Card, Kind},
    types::{now, Agent, Client},
};
use fledgent_js as js;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;
use std::{
    io::Write,
    process::Stdio,
    time::{Duration, Instant},
};

/// Only a session of the app has this, and it shows by it which one it is.
pub const PROOF: &str = "FLEDGENT_POST";
/// More is not a message but a document, and that belongs in a file.
const LONGEST: usize = 8000;
/// So few signs of the ID of a terminal are enough for a name, when no other one begins like it.
const SHORTEST: usize = 4;
/// What a sender waits for. It is told then how far the message is.
const PATIENCE: Duration = Duration::from_secs(12);

/// A session that sends or gets a message, as it was then.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct End {
    /// The terminal that it runs in. One that goes on after its end has another one.
    pub terminal: String,
    pub client: Client,
    /// The ID that its client gave it.
    pub key: Option<String>,
    pub title: Option<String>,
    /// The name of the member that works there.
    pub member: Option<String>,
}
impl End {
    pub fn of(about: &About) -> Self {
        // A client can give a new session an empty title.
        let title =
            [&about.title, &about.task].into_iter().flatten().find(|x| !x.trim().is_empty());
        End {
            terminal: about.id.clone(),
            client: about.client,
            key: about.resume.clone(),
            title: title.cloned(),
            member: about.member_name.clone(),
        }
    }
}
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// It goes in by itself as soon as it can.
    Waiting,
    /// It was handed over, and nobody has seen yet that the session has it.
    Sending,
    Delivered,
    /// It does not go in by itself any more.
    Failed,
}
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Why {
    /// The other session is in the middle of something.
    Works,
    /// It asks the user something.
    Question,
    /// The user has begun to write there.
    Draft,
    /// It has only just been opened.
    Starts,
    /// The sender has sent as many as the user allows.
    Limit,
    /// The other session has ended.
    Ended,
    /// The user has turned messages off.
    Off,
    /// Nobody saw it arrive.
    Unsure,
    /// It runs in a terminal from before messages.
    Old,
}
#[skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Message {
    pub id: String,
    pub agent: String,
    pub at: f64,
    /// When its state was last another one.
    pub changed: f64,
    pub from: End,
    pub to: End,
    pub text: String,
    /// Only the start of the text.
    pub cut: Option<bool>,
    pub state: State,
    pub why: Option<Why>,
}
impl Message {
    pub fn is_open(&self) -> bool {
        matches!(self.state, State::Waiting | State::Sending)
    }
}

/// What a session does now.
pub struct Seen {
    /// The ID that its client gave it. A new one has none until its first request.
    pub key: Option<String>,
    /// As `engines/live` says it: `working`, `waiting`, `idle` or `unknown`
    pub state: String,
}
/// A session that takes part, and what it does now.
pub struct Open {
    pub about: About,
    pub seen: Option<Seen>,
    /// The shortest name that no other one has.
    pub name: String,
}
/// The shortest start of this ID with which none of the others begins.
fn short<'a>(id: &str, others: impl Iterator<Item = &'a str> + Clone) -> String {
    let alone =
        |n: &usize| !others.clone().any(|other| other != id && other.starts_with(&id[..*n]));
    id[..(SHORTEST..id.len()).find(alone).unwrap_or(id.len())].to_owned()
}
/// Whether a session can have messages. One that changes its own project, and one of a chat of the
/// team, where the user sees only the chat, have none.
fn takes_part(app: &Service, a: &Agent, about: &About) -> Res<bool> {
    if about.agent != a.id || about.optimize == Some(true) {
        return Ok(false);
    }
    Ok(!app.pool.get()?.chats_in(&about.id)?)
}
/// The sessions of a project that can have messages, also those that have ended.
fn all(app: &Service, a: &Agent) -> Res<Vec<About>> {
    let mut all = vec![];
    for about in app.terminals.agents()? {
        if takes_part(app, a, &about)? {
            all.push(about);
        }
    }
    Ok(all)
}
/// The name of a session, which stays the same as long as no similar one comes.
pub fn name_of(app: &Service, id: &str) -> Res<String> {
    let all = app.terminals.agents()?;
    Ok(short(id, all.iter().map(|x| &*x.id)))
}
/// The open ones, with what each of them does.
pub fn open(app: &Service, a: &Agent) -> Res<Vec<Open>> {
    let all: Vec<About> = all(app, a)?.into_iter().filter(|x| x.ended.is_none()).collect();
    let seen = app.seen_in(&a.root, &all)?;
    let ids: Vec<String> = app.terminals.agents()?.into_iter().map(|x| x.id).collect();
    let one = |(about, seen): (About, Option<Seen>)| Open {
        name: short(&about.id, ids.iter().map(String::as_str)),
        about,
        seen,
    };
    Ok(all.into_iter().zip(seen).map(one).collect())
}
/// The session that this program was started in. It is told by a word that only that one has, so no
/// session can pretend to be another one.
pub fn own<'a>(app: &Service, a: &Agent, all: &'a [About]) -> Res<&'a About> {
    let world = &app.world;
    let outside = || fault!("messageOutside");
    let (id, proof) = world.var("FLEDGENT_TERMINAL").zip(world.var(PROOF)).ok_or_else(outside)?;
    let card = app.terminals.card(id).ok_or_else(outside)?;
    let Card { kind: Kind::Agent, post: Some(post), about, .. } = &card else {
        return Err(outside());
    };
    if *post != hash(proof) || about.agent != a.id {
        return Err(outside());
    }
    all.iter().find(|x| x.id == id).ok_or_else(|| fault!("messageNotHere"))
}
/// The session with this name: the start of its ID, or its title when only one has it.
fn named<'a>(all: &'a [About], word: &str) -> Res<Option<&'a About>> {
    let hex = is_id(word);
    let one = |found: Vec<&'a About>| -> Option<Res<&'a About>> {
        // One that goes on in another terminal is the same one.
        let open: Vec<_> = found.iter().copied().filter(|x| x.ended.is_none()).collect();
        match (&open[..], &found[..]) {
            ([one], _) | ([], [.., one]) => Some(Ok(*one)),
            ([], []) => None,
            _ => Some(Err(fault!("messageManyNamed", name = word))),
        }
    };
    let begins = all.iter().filter(|x| hex && x.id.starts_with(&word.to_ascii_lowercase()));
    let titled = |x: &&About| {
        let own = [&x.title, &x.task, &x.member_name];
        own.iter().any(|name| name.as_deref().is_some_and(|name| name.trim() == word))
    };
    let found = one(begins.collect()).or_else(|| one(all.iter().filter(titled).collect()));
    let Some(found) = found.transpose()? else { return Ok(None) };
    // Its session goes on in another terminal.
    let goes_on = |x: &&About| {
        x.ended.is_none()
            && x.client == found.client
            && x.resume == found.resume
            && x.resume.is_some()
    };
    Ok(Some(match found.ended {
        Some(_) => all.iter().find(goes_on).unwrap_or(found),
        None => found,
    }))
}
fn is_id(word: &str) -> bool {
    word.len() >= SHORTEST && word.bytes().all(|b| b.is_ascii_hexdigit())
}
/// Who gets a message, and whether that one has ended.
fn receiver(app: &Service, a: &Agent, all: &[About], word: &str) -> Res<(End, bool)> {
    let word = word.trim();
    if let Some(about) = named(all, word)? {
        return Ok((End::of(about), about.ended.is_some()));
    }
    // A session that the user has closed is only known from what it has sent or got.
    let known = match is_id(word) {
        true => app.pool.get()?.end_named(&a.id, &word.to_ascii_lowercase())?,
        false => None,
    };
    let end = known.ok_or_else(|| fault!("messageNoSession", name = word))?;
    let goes_on = |x: &&About| {
        x.ended.is_none() && x.client == end.client && x.resume == end.key && end.key.is_some()
    };
    Ok(all.iter().find(goes_on).map_or((end.clone(), true), |x| (End::of(x), false)))
}
/// The same check that memories go through.
fn has_secret(world: &World, text: &str) -> Res<bool> {
    let mut c = hidden(&world.sibling("memory"));
    c.arg("secret").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut child = c.spawn()?;
    child.stdin.take().expect("it has a pipe").write_all(text.as_bytes())?;
    let said = child.wait_with_output()?;
    match &said.stdout[..] {
        b"no" => Ok(false),
        b"yes" => Ok(true),
        _ => Err(fault!("scannerFailed", detail = "fledgent-memory")),
    }
}
/// A sandbox can hold back the command of an agent. It hears that in place of what the database or the
/// system says, because it can ask the user for another way.
pub fn held_back(e: Fault) -> Fault {
    let signs = js::pattern!(r"readonly database|unable to open database|os error (?:1|5|13|30)\b");
    match &e.0 {
        Text::Plain(text) if signs.is_match(text) => fault!("messageSandbox"),
        _ => e,
    }
}
/// Letters that a terminal would take as keys have no place in a message.
fn clean(text: &str) -> String {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let fine = |c: &char| !c.is_control() || matches!(c, '\n' | '\t');
    text.chars().filter(fine).collect::<String>().trim().to_owned()
}
/// Keeps a message of the session that this program runs in, and waits a little for its way. `to` is how
/// the sender calls the other session.
pub fn send(app: &Service, a: &Agent, to: &str, text: &str) -> Res<Message> {
    if !a.messages() {
        return Err(fault!("messagesOff"));
    }
    let text = clean(text);
    if text.is_empty() {
        return Err(fault!("messageEmpty"));
    }
    if text.chars().count() > LONGEST {
        return Err(fault!("messageLong", most = LONGEST));
    }
    let all = all(app, a)?;
    let from = own(app, a, &all)?;
    let (to, ended) = receiver(app, a, &all, to)?;
    if to.terminal == from.id {
        return Err(fault!("messageToItself"));
    }
    if has_secret(&app.world, &text)? {
        return Err(fault!("messageSecret"));
    }
    let at = now();
    let message = Message {
        id: format!("m-{}", random(5)),
        agent: a.id.clone(),
        at,
        changed: at,
        from: End::of(from),
        to,
        text,
        cut: None,
        state: if ended { State::Failed } else { State::Waiting },
        why: ended.then_some(Why::Ended),
    };
    app.pool.get()?.keep_message(&message)?;
    let start = Instant::now();
    loop {
        let now = app.pool.get()?.message(&message.id)?;
        let Some(now) = now else { return Ok(message) };
        let told = now.state == State::Waiting && now.why.is_some_and(|why| why != Why::Starts);
        if !now.is_open() || told || start.elapsed() > PATIENCE {
            return Ok(now);
        }
        rouse(app, &a.id)?;
        std::thread::sleep(Duration::from_millis(150));
    }
}
