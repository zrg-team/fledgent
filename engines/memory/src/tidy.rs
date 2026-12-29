//! Better memories: what says the same twice, what is no longer true, and what nobody finds. A model
//! is asked about the first two. Here is what was found, what the user has decided, and the change
//! itself, which can always be taken back.
mod ask;
mod facts;
mod near;
mod parts;
pub mod secret;

use crate::{
    change::{take_back, CHANGED, FIXED, GONE, TOLD_TEXT},
    clients, files, index,
    kept::Kept,
    model::{Card, Done, Head, How, Item, Kind, Reach},
    note::Note,
    now,
    state::Index,
    text::{alike, hash, same, words},
};
use ask::{Request, Step, FIND, QUESTION, QUESTIONS};
use chrono::{DateTime, Utc};
use fledgent_clients::Client;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

const DAY: i64 = 86_400_000;
/// A client often writes several memories in a row, and then the list of them.
const QUIET: i64 = 10 * 60_000;
/// So many places are looked at in a day without the user.
const LOOKS: u32 = 6;
/// So many misses in a row mean that a client does not answer at all, for example because of its limit.
const MISSES: u32 = 2;
const REST: i64 = 6 * 3_600_000;
/// More changes than this at once, and more than a third of all memories, are for the user to decide.
const MANY: usize = 5;
/// What was done is shown for as long as it can be taken back.
const SHOWN: i64 = 30 * DAY;
const DONE: usize = 60;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum What {
    /// Several memories say the same. One is enough.
    Merge,
    /// A newer memory made a part of it wrong.
    Update,
    /// Two memories contradict each other, and only the user knows which one is right.
    Conflict,
    /// Nothing leads to a note, so no session finds it.
    List,
    /// A line of the list leads to a note that is gone.
    Line,
    /// The same note is in two files.
    Twice,
}
/// A memory of a change, as it was when the change was found.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Side {
    pub id: String,
    pub title: String,
    pub seen: String,
}
/// Something that a memory says before or after a change.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Fact {
    /// Which of the memories says it now.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub note: Option<usize>,
    /// `title`, `line`, `about` or `text`.
    pub part: String,
    pub text: String,
    /// It would get lost, or nothing proves it.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub doubt: bool,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Proof {
    #[serde(flatten)]
    pub side: Side,
    pub quote: String,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct New {
    #[serde(default)]
    pub head: Head,
    pub text: String,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Change {
    pub id: String,
    pub kind: What,
    /// The first one stays.
    pub notes: Vec<Side>,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub new: Option<New>,
    pub summary: String,
    pub reason: String,
    pub gone: Vec<Fact>,
    pub added: Vec<Fact>,
    pub proof: Vec<Proof>,
    /// Somebody has compared both versions, or the rules alone could tell that nothing gets lost.
    pub checked: bool,
    /// It can be made without the user.
    pub safe: bool,
    /// The list and the name in it, for a line that leads nowhere.
    #[serde(skip)]
    line: Option<(PathBuf, String)>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Made {
    pub token: String,
    pub kind: What,
    /// The memory that stayed, and how many went.
    pub id: Option<String>,
    pub title: String,
    pub less: usize,
    pub summary: String,
    pub auto: bool,
    pub at: i64,
    /// Never proposed again when it is taken back.
    #[serde(default)]
    key: String,
}
/// Whether it works without the user, and who is asked then.
#[derive(Clone, Copy, Default, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Choice {
    pub auto: bool,
    /// Without one it is the client that has written most of them.
    pub client: Option<Client>,
}
/// What is known about one place.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Look {
    /// What the user has chosen for this place. Without it, the choice for all of them counts.
    #[serde(skip_serializing_if = "Option::is_none")]
    own: Option<Choice>,
    at: i64,
    /// The last time that it was to be looked at without the user.
    tried: i64,
    /// Each memory as it was when somebody looked at it.
    seen: BTreeMap<String, String>,
    open: Vec<Change>,
    /// The user wants these as they are.
    no: BTreeSet<String>,
    done: Vec<Made>,
}
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct State {
    /// It counts for every place without a choice of its own, also for a new one.
    #[serde(flatten)]
    all: Choice,
    language: String,
    /// The last day on which it looked by itself, and how often.
    day: i64,
    looks: u32,
    misses: u32,
    rest: i64,
    places: BTreeMap<String, Look>,
}
impl State {
    fn file(dir: &Path) -> PathBuf {
        dir.join("tidy.json")
    }
    fn read(dir: &Path) -> Self {
        let bytes = fs::read(Self::file(dir)).unwrap_or_default();
        serde_json::from_slice(&bytes).unwrap_or_default()
    }
    fn write(&self, dir: &Path) -> Result<(), String> {
        let text = serde_json::to_string(self).map_err(|e| e.to_string())?;
        files::write(&Self::file(dir), &text).map_err(|e| format!("write {}", e.kind()))
    }
    /// What counts in this place.
    fn of(&self, place: &str) -> Choice {
        self.places.get(place).and_then(|look| look.own).unwrap_or(self.all)
    }
}

/// One place on the page.
#[derive(Serialize)]
pub struct Room {
    pub id: String,
    /// The last look. 0 is never.
    pub at: i64,
    /// How many can be compared, and how many of them are new since.
    pub notes: usize,
    pub fresh: usize,
    /// How many belong to a client that keeps them in order itself. They are not compared.
    pub theirs: BTreeMap<Client, usize>,
    /// About so much is asked for one look, and who is asked when the user has chosen nobody.
    pub questions: usize,
    pub tokens: usize,
    pub clients: Vec<Client>,
    pub changes: Vec<Change>,
    pub done: Vec<Made>,
}
#[derive(Serialize)]
pub struct Tidy {
    pub rev: String,
    /// What counts in this place, or in all without a choice of their own.
    #[serde(flatten)]
    pub choice: Choice,
    /// The places in which it is the other way round, when it is about all of them.
    pub except: Vec<String>,
    pub places: Vec<Room>,
}
/// A memory in a question.
#[derive(Serialize, Deserialize)]
pub struct Asked {
    /// The name that others give it, so that links in a text make sense.
    pub id: String,
    pub card: String,
    pub seen: String,
    pub title: String,
    pub head: Head,
    pub text: String,
    pub at: String,
    pub new: bool,
}
/// What can be made and what has to be asked without the user.
#[derive(Default, Serialize)]
pub struct Due {
    /// The place and the change.
    pub make: Vec<(String, String)>,
    pub ask: Vec<Task>,
    /// What the user has to be able to read.
    pub language: String,
}
/// Memories that are compared with each other, and who is asked about them.
#[derive(Serialize)]
pub struct Task {
    pub place: String,
    /// The folder, when it is no project of the app. A project has a name there.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    pub client: Client,
    /// Only what is new, with what is close to it.
    pub near: bool,
    pub notes: Vec<Asked>,
}
/// The memories of a task, with all answers so far.
#[derive(Deserialize)]
pub struct Think {
    place: String,
    notes: Vec<Asked>,
    #[serde(default)]
    near: bool,
    #[serde(default)]
    auto: bool,
    #[serde(default)]
    language: String,
    #[serde(default)]
    answers: HashMap<String, String>,
}
#[derive(Serialize)]
#[serde(untagged)]
pub enum Next {
    /// These have to be asked now, and so many can come after them.
    Ask { requests: Vec<Request>, more: usize },
    /// So much of it is a proposal now, and this can be made right away.
    Taken { found: usize, make: Vec<String> },
}
/// A change that a model wants, with the names that the notes have in the question.
#[derive(Debug)]
#[cfg_attr(test, derive(Deserialize))]
pub struct Proposal {
    kind: What,
    /// The first one stays.
    notes: Vec<String>,
    new: Option<New>,
    summary: String,
    reason: String,
    gone: Vec<Fact>,
    added: Vec<Fact>,
    /// The note and its sentence.
    proof: Vec<(String, String)>,
    checked: bool,
    safe: bool,
}
/// The client whose notes these are, the sub-agent, and the files that a memory is for.
type Readers<'a> = (Option<Client>, Option<&'a str>, &'a [String]);

fn today() -> i64 {
    now() / DAY
}
impl Change {
    /// The same for a change that the user does not want, whatever words it comes in: the same
    /// memories, as they are now.
    fn key(&self) -> String {
        if let Some((_, name)) = &self.line {
            return hash(&["line", name, &self.gone[0].text]);
        }
        if matches!(self.kind, What::List | What::Twice) {
            return hash(&[&format!("{:?}", self.kind), &self.notes[0].id]);
        }
        let sides = self.notes.iter().chain(self.proof.iter().map(|p| &p.side));
        hash(
            &sides
                .map(|s| s.seen.as_str())
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect::<Vec<_>>(),
        )
    }
}

impl Index {
    fn side(&self, card: &Card) -> Side {
        Side { id: card.id.clone(), title: card.title.clone(), seen: card.mark.clone() }
    }
    /// The memory of a change, when it is still as it was.
    fn still(&self, side: &Side) -> Result<&Card, String> {
        let card = &self.cards[self.card(&side.id).ok_or(GONE)?];
        if card.mark == side.seen {
            Ok(card)
        } else {
            Err(CHANGED.into())
        }
    }
    fn items_of<'a>(&'a self, card: &'a Card) -> impl Iterator<Item = &'a Item> {
        card.items.iter().map(|i| &self.items[*i])
    }
    /// Memories that can be compared: the same agent reads them, and for the same files.
    fn groups(&self, place: &str) -> Vec<Vec<&Card>> {
        let mut all: BTreeMap<Readers, Vec<&Card>> = BTreeMap::new();
        for card in self.cards.iter().filter(|c| c.place == place && c.edits) {
            // A rule that the user has written is theirs alone.
            let own = self.items_of(card).all(|i| i.how != How::Rule || i.mine);
            if own && card.kind != Kind::Session {
                let keeper = card.clients.iter().copied().find(|c| clients::own(*c).notes());
                all.entry((keeper, card.by.as_deref(), &card.paths)).or_default().push(card);
            }
        }
        all.into_values().filter(|g| g.len() > 1).collect()
    }
    fn is_new(&self, look: Option<&Look>, card: &Card) -> bool {
        look.and_then(|l| l.seen.get(&card.id)).is_none_or(|seen| *seen != card.mark)
    }
    fn letters(&self, card: &Card) -> usize {
        let head: usize = card.head.parts().into_iter().flatten().map(|t| t.chars().count()).sum();
        head + self.text(card).chars().count() + 80
    }

    /// What can be seen without asking anybody.
    fn free(&self, place: &str) -> Vec<Change> {
        let mut out = Vec::new();
        let blank = |kind, notes: Vec<Side>, safe| Change {
            id: String::new(),
            kind,
            notes,
            new: None,
            summary: String::new(),
            reason: String::new(),
            gone: vec![],
            added: vec![],
            proof: vec![],
            checked: true,
            safe,
            line: None,
        };
        let fact =
            |part: &str, text: String| Fact { note: None, part: part.into(), text, doubt: false };
        for card in self.cards.iter().filter(|c| c.place == place && c.edits) {
            let mut notes = self.items_of(card).filter(|i| i.dir().is_some());
            let Some(first) = notes.next() else { continue };
            if notes.any(|i| i.dir() == first.dir()) {
                let mut change = blank(What::Twice, vec![self.side(card)], true);
                change.gone =
                    self.spare(card).map(|i| fact("file", files::shown(&i.path))).collect();
                out.push(change);
            } else if card.reach == Some(Reach::Lost) {
                let mut change = blank(What::List, vec![self.side(card)], true);
                change.added.push(fact("line", self.line_for(first)));
                out.push(change);
            }
        }
        let dirs: BTreeSet<&Path> = self
            .items
            .iter()
            .filter(|i| i.places.iter().any(|p| p == place))
            .filter_map(Item::dir)
            .collect();
        let dirs = dirs.into_iter().chain(self.notes_of(place).map(|n| n.dir.as_path()));
        for dir in dirs.collect::<BTreeSet<_>>() {
            let list = dir.join("MEMORY.md");
            for text in self.files.text(&list).lines().filter(|l| l.contains("](")) {
                let [p] = &index::pointers(text)[..] else { continue };
                let note = dir.join(format!("{}.md", p.name));
                if self.files.has(&note) || note.exists() || !text.contains(".md") {
                    continue;
                }
                // What it says is still read by every session, so it only goes by itself when it says nothing.
                let mut change = blank(What::Line, vec![], p.hook.is_empty());
                let doubt = !change.safe;
                change.gone.push(Fact { doubt, ..fact("line", text.trim().to_owned()) });
                change.line = Some((list.clone(), p.name.clone()));
                out.push(change);
            }
        }
        for change in &mut out {
            change.id = hash(&[&format!("{:?}", change.kind), &change.key()]);
        }
        out
    }
    /// All files of a note but one: the one on the list, or else the first.
    fn spare<'a>(&'a self, card: &'a Card) -> impl Iterator<Item = &'a Item> {
        let notes = || self.items_of(card).filter(|i| i.dir().is_some());
        let listed = |i: &&Item| {
            let list = i.dir().map_or("", |d| self.files.text(&d.join("MEMORY.md")));
            index::find(list, &i.name).is_some()
        };
        let stays = notes().find(listed).or_else(|| notes().next()).map(|i| i.id.clone());
        let dir =
            notes().find(|i| Some(&i.id) == stays.as_ref()).and_then(Item::dir).map(Path::to_owned);
        notes().filter(move |i| Some(&i.id) != stays.as_ref() && i.dir() == dir.as_deref())
    }
    fn line_for(&self, item: &Item) -> String {
        let text = words(&item.text);
        let hook = item.about.clone().unwrap_or_else(|| {
            let rest = text.strip_prefix(item.title.trim_end_matches('…')).unwrap_or(&text);
            crate::text::cut(rest.trim_start_matches(['.', ',', ':', ';', '!', '?', ' ']), 140)
        });
        index::line_of(&item.name, &item.title, &hook)
    }

    fn room(&self, place: &str, look: Option<&Look>) -> Room {
        let groups = self.groups(place);
        let sizes: Vec<usize> =
            groups.iter().map(|g| g.iter().map(|c| self.letters(c)).sum()).collect();
        let parts: Vec<usize> = sizes.iter().map(|s| s.div_ceil(QUESTION).min(QUESTIONS)).collect();
        let letters = |(all, n): (&usize, &usize)| *all.min(&(n * QUESTION)) + n * FIND.len();
        let cards = || groups.iter().flatten();
        let mut theirs = BTreeMap::new();
        for card in self.cards.iter().filter(|c| c.place == place) {
            let Some(item) = self.items_of(card).find(|i| !i.how.edits()) else { continue };
            for client in &item.clients {
                *theirs.entry(*client).or_default() += 1;
            }
        }
        let no = |c: &Change| look.is_some_and(|l| l.no.contains(&c.key()));
        let open = look.map(|l| &l.open[..]).unwrap_or_default().iter();
        let fits = |c: &&Change| {
            c.notes.iter().chain(c.proof.iter().map(|p| &p.side)).all(|s| self.still(s).is_ok())
        };
        let there: HashSet<&str> = self.kept.iter().map(|k| k.token.as_str()).collect();
        let done = look.map(|l| &l.done[..]).unwrap_or_default().iter();
        Room {
            id: place.to_owned(),
            at: look.map_or(0, |l| l.at),
            notes: cards().count(),
            fresh: cards().filter(|c| self.is_new(look, c)).count(),
            theirs,
            // One more checks what the first one has proposed.
            questions: parts.iter().map(|n| n + 1).sum(),
            tokens: sizes.iter().zip(&parts).map(letters).sum::<usize>() / 4,
            clients: groups.iter().map(|g| owner(g)).collect::<BTreeSet<_>>().into_iter().collect(),
            changes: open
                .filter(fits)
                .cloned()
                .chain(self.free(place))
                .filter(|c| !no(c))
                .collect(),
            done: done.filter(|m| there.contains(&*m.token)).cloned().collect(),
        }
    }
    /// Null when it is still as `rev` says.
    pub fn tidy(&self, place: Option<&str>, rev: Option<&str>) -> Result<Option<Tidy>, String> {
        let state = State::read(&self.at.kept);
        let text = serde_json::to_string(&state).unwrap_or_default();
        let now = hash(&[&self.rev, &text, place.unwrap_or_default()]);
        if rev == Some(&now) {
            return Ok(None);
        }
        let wanted = |id: &str| place.is_none_or(|p| p == id);
        if place.is_some_and(|p| self.place(p).is_none()) {
            return Err(GONE.into());
        }
        let rooms = self.places.iter().filter(|p| wanted(&p.id));
        let rooms = rooms.map(|p| self.room(&p.id, state.places.get(&p.id)));
        let some = |r: &Room| {
            let empty = r.notes == 0 && r.theirs.is_empty();
            place.is_some() || !empty || !r.changes.is_empty() || !r.done.is_empty()
        };
        let places = rooms.filter(some).collect();
        let choice = place.map_or(state.all, |id| state.of(id));
        let other = |id: &&str| place.is_none() && state.of(id).auto != choice.auto;
        let except = self.places.iter().map(|p| p.id.as_str()).filter(other);
        Ok(Some(Tidy { rev: now, choice, except: except.map(str::to_owned).collect(), places }))
    }

    /// What has to be asked about a place, or about all that have something new.
    pub fn look_at(&self, place: Option<&str>) -> Vec<Task> {
        let state = State::read(&self.at.kept);
        let ids =
            self.places.iter().map(|p| p.id.as_str()).filter(|id| place.is_none_or(|p| p == *id));
        ids.flat_map(|id| self.tasks(id, &state, place.is_none(), false)).collect()
    }
    /// `news` leaves out what somebody has looked at before.
    fn tasks(&self, place: &str, state: &State, news: bool, near: bool) -> Vec<Task> {
        let look = state.places.get(place);
        let folder = self.place(place).filter(|p| p.agent.is_none() && p.folder.is_some());
        let folder = folder.map(|p| p.name.clone());
        let task = |cards: Vec<&Card>| {
            let name =
                |c: &Card| self.items_of(c).find(|i| i.dir().is_some()).map(|i| i.name.clone());
            let mut names: HashMap<String, usize> = HashMap::new();
            for n in cards.iter().filter_map(|c| name(c)) {
                *names.entry(n).or_default() += 1;
            }
            let asked = |c: &&Card| {
                let own = name(c).filter(|n| names[n] == 1).map(|n| n + ".md");
                Asked {
                    id: own.unwrap_or_else(|| c.id.clone()),
                    card: c.id.clone(),
                    seen: c.mark.clone(),
                    title: c.title.clone(),
                    head: c.head.clone(),
                    text: self.text(c).to_owned(),
                    at: self.day_of(c),
                    new: self.is_new(look, c),
                }
            };
            let client = state.of(place).client.unwrap_or_else(|| owner(&cards));
            let notes = cards.iter().map(asked).collect();
            Task { place: place.to_owned(), folder: folder.clone(), client, near, notes }
        };
        let some = |g: &Vec<&Card>| !news || g.iter().any(|c| self.is_new(look, c));
        self.groups(place).into_iter().filter(some).map(task).collect()
    }
    /// When its text was written. A note says so itself, because the time of its file also changes
    /// when it is copied.
    fn day_of(&self, card: &Card) -> String {
        let own =
            self.items_of(card).filter(|i| matches!(i.how, How::Note | How::Helper | How::Rule));
        let own = own.filter_map(|i| Note::read(self.files.text(&i.path)).get("modified"));
        // Some only name the day.
        let read = |t: String| {
            let all = [t.clone(), t + "T00:00:00Z"];
            all.iter().find_map(|t| DateTime::parse_from_rfc3339(t).ok())
        };
        let own = own.filter_map(read).max();
        let at = own.map(|t| t.to_utc()).or(DateTime::from_timestamp_millis(card.at));
        at.map(|t: DateTime<Utc>| t.format("%Y-%m-%dT%H:%M:%SZ").to_string()).unwrap_or_default()
    }

    /// What can be done without the user now: the changes that are safe, and the one place that has
    /// waited longest for a look. That one is not handed out again today, also not to another window.
    /// With `only`, it is about this place alone.
    pub fn due(&mut self, only: Option<&str>) -> Result<Due, String> {
        let mut state = State::read(&self.at.kept);
        // Nothing is on any more in a project that was taken out of the app. What is off stays off,
        // because a folder can also be away only for a while.
        let mut left = false;
        for (id, look) in &mut state.places {
            if look.own.is_some_and(|own| own.auto) && self.place(id).is_none() {
                (look.own, left) = (None, true);
            }
        }
        if left {
            state.write(&self.at.kept)?;
        }
        // Nobody reads the memories of a folder that is gone.
        let quiet = self.places.iter().filter(|p| p.there && p.at < now() - QUIET);
        let on = quiet.filter(|p| state.of(&p.id).auto && only.is_none_or(|id| id == p.id));
        let rooms: Vec<Room> = on.map(|p| self.room(&p.id, state.places.get(&p.id))).collect();
        let safe = |r: &Room| {
            let own = r.changes.iter().filter(|c| c.safe);
            own.map(|c| (r.id.clone(), c.id.clone())).collect::<Vec<_>>()
        };
        let make = rooms.iter().flat_map(safe).collect();
        let looks = if state.day == today() { state.looks } else { 0 };
        let asked = |r: &Room| r.at.max(state.places.get(&r.id).map_or(0, |l| l.tried));
        let open = now() >= state.rest && looks < LOOKS;
        let next = rooms.iter().filter(|r| open && r.fresh > 0 && asked(r) < now() - DAY);
        let next = next.min_by_key(|r| asked(r)).map(|r| r.id.clone());
        let mut ask = vec![];
        if let Some(id) = next {
            ask = self.tasks(&id, &state, true, true);
            (state.day, state.looks) = (today(), looks + 1);
            state.places.entry(id).or_default().tried = now();
            state.write(&self.at.kept)?;
        }
        Ok(Due { make, ask, language: state.language })
    }
    /// A client did not answer. After some of these, it is left alone for a while.
    pub fn missed(&mut self) -> Result<(), String> {
        let mut state = State::read(&self.at.kept);
        state.misses += 1;
        if state.misses >= MISSES {
            (state.misses, state.rest) = (0, now() + REST);
        }
        state.write(&self.at.kept)
    }
    /// Turns it on or off in one place, or in all of them. Without a `client` that stays as it was.
    pub fn switch(
        &mut self,
        place: Option<&str>,
        on: bool,
        client: Option<Option<Client>>,
        language: String,
    ) -> Result<(), String> {
        let mut state = State::read(&self.at.kept);
        let old = place.map_or(state.all, |id| state.of(id));
        let new = Choice { auto: on, client: client.unwrap_or(old.client) };
        if let Some(id) = place {
            self.place(id).ok_or(GONE)?;
            // What is the same as everywhere follows the next choice for all.
            let own = Some(new).filter(|own| *own != state.all);
            state.places.entry(id.to_owned()).or_default().own = own;
        } else {
            // On or off for all of them leaves out none. Another client changes only who is asked.
            if new.auto != old.auto {
                state.places.values_mut().for_each(|look| look.own = None);
            }
            state.all = new;
        }
        state.language = language;
        (state.misses, state.rest) = (0, 0);
        state.write(&self.at.kept)
    }

    /// What has to be asked next about these memories. After the last answer, what came of it.
    pub fn think(&mut self, q: &Think) -> Result<Next, String> {
        match ask::next(&q.notes, q.near, &q.language, &q.answers)? {
            Step::Ask { requests, more } => Ok(Next::Ask { requests, more }),
            Step::Done { looked, proposals } => self.found(q, &looked, proposals),
        }
    }
    /// Takes in what a model has found.
    pub fn found(
        &mut self,
        q: &Think,
        looked: &[String],
        proposals: Vec<Proposal>,
    ) -> Result<Next, String> {
        self.again();
        let mut state = State::read(&self.at.kept);
        (state.misses, state.rest) = (0, 0);
        // The user can have turned it off since the question.
        let auto = q.auto && state.of(&q.place).auto;
        let known: HashMap<&str, &Asked> = q.notes.iter().map(|k| (k.id.as_str(), k)).collect();
        // Only what is still as it was in the question.
        let side = |id: &str| {
            let k = known.get(id)?;
            let title = self.cards[self.card(&k.card)?].title.clone();
            let side = Side { id: k.card.clone(), title, seen: k.seen.clone() };
            self.still(&side).is_ok().then_some(side)
        };
        let look = state.places.entry(q.place.clone()).or_default();
        let mut open: Vec<Change> =
            proposals.into_iter().filter_map(|p| self.change_from(p, &side)).collect();
        open.retain(|c| !look.no.contains(&c.key()));
        for k in looked.iter().filter_map(|id| known.get(id.as_str())) {
            look.seen.insert(k.card.clone(), k.seen.clone());
        }
        look.seen.retain(|id, _| self.card(id).is_some());
        look.at = now();
        if open.iter().filter(|c| c.safe).count() > MANY.max(q.notes.len() / 3) {
            open.iter_mut().for_each(|c| c.safe = false);
        }
        // An older proposal stays until the user decides, or something newer is about the same.
        look.open.retain(|c| {
            let of = |s: &Side| open.iter().any(|n| n.notes.iter().any(|o| o.id == s.id));
            let still =
                !look.no.contains(&c.key()) && c.notes.iter().all(|s| self.still(s).is_ok());
            still && !c.notes.iter().any(of)
        });
        let found = open.len();
        let safe = open.iter().filter(|c| c.safe).map(|c| c.id.clone()).collect();
        look.open.extend(open);
        state.write(&self.at.kept)?;
        Ok(Next::Taken { found, make: if auto { safe } else { vec![] } })
    }
    fn change_from(&self, p: Proposal, side: &dyn Fn(&str) -> Option<Side>) -> Option<Change> {
        let mut notes: Vec<Side> = p.notes.iter().map(|id| side(id)).collect::<Option<_>>()?;
        let mut keep = 0;
        if p.kind != What::Conflict {
            let new = p.new.as_ref().filter(|n| !n.text.trim().is_empty())?;
            let cards: Vec<&Card> = notes.iter().filter_map(|s| self.still(s).ok()).collect();
            // Nobody may lose something. The one that everybody reads stays, whichever that is.
            let all: BTreeSet<Client> =
                cards.iter().flat_map(|c| c.clients.iter().copied()).collect();
            keep = cards.iter().position(|c| c.clients.len() == all.len())?;
            let told = cards[keep].hows.contains(&How::Told);
            if cards.iter().any(|c| !c.edits) || (told && new.text.chars().count() > TOLD_TEXT) {
                return None;
            }
            notes.swap(0, keep);
        }
        let mut gone = p.gone;
        for note in gone.iter_mut().filter_map(|f| f.note.as_mut()) {
            *note = if *note == 0 {
                keep
            } else if *note == keep {
                0
            } else {
                *note
            };
        }
        let proof = p.proof.into_iter().map(|(id, quote)| Some(Proof { side: side(&id)?, quote }));
        let mut change = Change {
            id: String::new(),
            kind: p.kind,
            notes,
            new: p.new,
            summary: p.summary,
            reason: p.reason,
            gone,
            added: p.added,
            proof: proof.collect::<Option<_>>()?,
            checked: p.checked,
            safe: p.safe,
            line: None,
        };
        let text = change.new.as_ref().map_or("", |n| &n.text);
        change.id = hash(&[&format!("{:?}", change.kind), &change.key(), text]);
        Some(change)
    }

    /// Makes one of the changes.
    pub fn apply(&mut self, place: &str, id: &str, auto: bool) -> Result<Done, String> {
        self.again();
        let mut state = State::read(&self.at.kept);
        let look = state.places.entry(place.to_owned()).or_default();
        let open = look.open.iter().find(|c| c.id == id).cloned();
        let change =
            open.or_else(|| self.free(place).into_iter().find(|c| c.id == id)).ok_or(GONE)?;
        let cards: Vec<Card> =
            change.notes.iter().map(|s| self.still(s).cloned()).collect::<Result<_, _>>()?;
        if change.kind == What::Conflict || cards.iter().any(|c| !c.edits) {
            return Err(FIXED.into());
        }
        let mut work = self.work();
        let made = self.make(&mut work, &change, &cards);
        let (back, mut done) = (work.back, work.done);
        let first = cards.first();
        let title = first.map(|c| c.title.clone()).or(change.line.as_ref().map(|(_, n)| n.clone()));
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: place.to_owned(),
            kind: first.map_or(Kind::Project, |c| c.kind),
            title: title.clone().unwrap_or_default(),
            text: first.map(|c| self.text(c).to_owned()).unwrap_or_default(),
            clients: first.map(|c| c.clients.clone()).unwrap_or_default(),
            back: vec![],
        };
        let text = same(change.new.as_ref().map_or(&kept.text, |n| &n.text));
        let token = match made.and_then(|()| self.keep(kept, back.clone())) {
            Ok(token) => token,
            Err(e) => {
                // Half of it would be worse than nothing.
                let _ = take_back(&back, &mut Done::default());
                self.again();
                return Err(e);
            }
        };
        let before = self.marks(place, look);
        self.told(&done);
        let stays = first.and_then(|c| {
            let new = |o: &&Card| o.place == place && same(self.text(o)) == text;
            self.card(&c.id).map(|i| &self.cards[i]).or_else(|| self.cards.iter().find(new))
        });
        done.id = stays.map(|c| c.id.clone());
        done.token = Some(token.clone());
        look.open.retain(|c| c.id != id);
        self.settle(place, look, &before);
        if let (Some(old), Some(new)) = (first, stays) {
            for p in look.open.iter_mut().flat_map(|c| &mut c.proof).filter(|p| p.side.id == old.id)
            {
                // The part that proves another change is mostly still there.
                let head = [&new.head.title, &new.head.line, &new.head.about]
                    .map(|t| t.clone().unwrap_or_default());
                if words(&format!("{}\n{}", head.join("\n"), self.text(new)))
                    .contains(&words(&p.quote))
                {
                    p.side = self.side(new);
                }
            }
        }
        look.done.insert(
            0,
            Made {
                token,
                kind: change.kind,
                id: done.id.clone(),
                title: stays.map(|c| c.title.clone()).or(title).unwrap_or_default(),
                less: cards.len().saturating_sub(1),
                summary: change.summary.clone(),
                auto,
                at: now(),
                key: change.key(),
            },
        );
        look.done.retain(|m| m.at > now() - SHOWN);
        look.done.truncate(DONE);
        // The change is made, and the app has to do its part of it in any case.
        let _ = state.write(&self.at.kept);
        Ok(done)
    }
    fn make(
        &self,
        work: &mut crate::change::Work,
        change: &Change,
        cards: &[Card],
    ) -> Result<(), String> {
        if let Some((list, name)) = &change.line {
            return work.list(list.parent().unwrap_or(list), name, None);
        }
        let keep = cards.first().ok_or(GONE)?;
        let stay = self.items_of(keep).find(|i| i.dir().is_some());
        if change.kind == What::List {
            let item = stay.ok_or(GONE)?;
            return work.list(item.dir().ok_or(GONE)?, &item.name, Some(self.line_for(item)));
        }
        let less: Vec<&Item> = match change.kind {
            What::Twice => self.spare(keep).collect(),
            _ => cards[1..].iter().flat_map(|c| self.items_of(c)).collect(),
        };
        let stay = match change.kind {
            What::Twice => {
                self.items_of(keep).find(|i| i.dir().is_some() && less.iter().all(|l| l.id != i.id))
            }
            _ => stay,
        };
        // Links to a note that goes lead to the one that stays, in its own text too.
        let names: Vec<(&Path, &str)> =
            less.iter().filter_map(|i| Some((i.dir()?, &*i.name))).collect();
        if let Some(new) = &change.new {
            let mut text = new.text.clone();
            for (_, from) in names.iter().filter(|(dir, _)| stay.and_then(Item::dir) == Some(dir)) {
                text = index::relinked(&text, from, stay.map_or("", |i| &i.name));
            }
            for item in self.items_of(keep) {
                work.better(item, keep.kind, &new.head, text.trim())?;
            }
        }
        let gone: HashSet<&Path> = less.iter().map(|i| i.path.as_path()).collect();
        for item in &less {
            work.remove(item)?;
        }
        let Some((stay, dir)) = stay.and_then(|i| Some((i, i.dir()?))) else { return Ok(()) };
        let mut others: Vec<&Path> =
            self.items.iter().filter(|i| i.dir() == Some(dir)).map(|i| &*i.path).collect();
        others.sort_unstable();
        others.dedup();
        for path in others.into_iter().filter(|p| !gone.contains(p) && **p != stay.path) {
            for (_, from) in
                names.iter().filter(|(d, _)| alike(&d.to_string_lossy(), &dir.to_string_lossy()))
            {
                work.relink(path, from, &stay.name)?;
            }
        }
        Ok(())
    }
    /// The user wants it as it is. Until the next look they can still think about it again.
    pub fn leave(&mut self, place: &str, id: &str, back: bool) -> Result<(), String> {
        let mut state = State::read(&self.at.kept);
        let look = state.places.entry(place.to_owned()).or_default();
        let open = look.open.iter().find(|c| c.id == id).cloned();
        let change =
            open.or_else(|| self.free(place).into_iter().find(|c| c.id == id)).ok_or(GONE)?;
        if back {
            look.no.remove(&change.key());
        } else {
            look.no.insert(change.key());
        }
        state.write(&self.at.kept)
    }
    /// Looks again as if the app had already done its part of a change.
    fn told(&mut self, done: &Done) {
        let gone = |id: &str| {
            done.untell.iter().any(|(_, i)| i == id) || done.tell.iter().any(|t| t.id == id)
        };
        self.at.told.retain(|t| !gone(&t.id));
        self.at.told.extend(done.tell.iter().cloned());
        self.again();
    }
    /// Which memories nobody has looked at yet, so that a change of one's own is no news.
    fn marks(&self, place: &str, look: &Look) -> HashSet<String> {
        let own = self.cards.iter().filter(|c| c.place == place);
        own.filter(|c| self.is_new(Some(look), c)).map(|c| c.id.clone()).collect()
    }
    fn settle(&self, place: &str, look: &mut Look, news: &HashSet<String>) {
        for card in self.cards.iter().filter(|c| c.place == place && !news.contains(&c.id)) {
            look.seen.insert(card.id.clone(), card.mark.clone());
        }
        look.seen.retain(|id, _| self.card(id).is_some());
    }
    /// A change that was made here is taken back. It does not come again.
    pub fn undo(&mut self, token: &str) -> Result<Done, String> {
        let mut state = State::read(&self.at.kept);
        let of = |l: &Look| l.done.iter().any(|m| m.token == token);
        let place = state.places.iter().find(|(_, l)| of(l)).map(|(id, _)| id.clone());
        let Some(place) = place else { return self.restore(token) };
        self.again();
        let news = self.marks(&place, &state.places[&place]);
        let done = self.restore(token)?;
        self.told(&done);
        let look = state.places.entry(place.clone()).or_default();
        if let Some(at) = look.done.iter().position(|m| m.token == token) {
            look.no.insert(look.done.remove(at).key);
        }
        self.settle(&place, look, &news);
        let _ = state.write(&self.at.kept);
        Ok(done)
    }
}
/// Who is asked about these: the client that they belong to.
fn owner(cards: &[&Card]) -> Client {
    let mut count: BTreeMap<Client, usize> = BTreeMap::new();
    for client in cards.iter().flat_map(|c| &c.clients) {
        *count.entry(*client).or_default() += 1;
    }
    // The first one of those that read the most.
    let most = count.values().copied().max().unwrap_or(0);
    count.into_iter().find(|(_, n)| *n == most).map_or(Client::ALL[0], |(c, _)| c)
}
