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
pub use ask::Found;
use ask::{Request, Step, FIND, QUESTION, QUESTIONS};
use chrono::{DateTime, Utc};
use fledgent_clients::Client;
use parts::{apart, edited, whole, Edit};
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
/// What becomes of a change where the user has turned it on. Only a real contradiction asks.
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Fate {
    /// The user decides.
    #[default]
    Ask,
    /// It is made. The old version stays, so it can be taken back.
    Make,
    /// It would cost something that may still be of use, or it goes against the newer memory. So
    /// everything stays as it is.
    Leave,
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
    /// Nothing gets lost, and everything new is proven.
    pub safe: bool,
    /// Worked out again for each answer, because it also depends on what the memories are now.
    #[serde(default)]
    pub fate: Fate,
    /// Which of two that disagree can be chosen as the right one. The others then say the same.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub picks: Vec<usize>,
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
    /// It was made although not everything in it is proven.
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub guess: bool,
    /// What has changed and why, so that somebody can look at it later.
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub gone: Vec<Fact>,
    #[serde(default)]
    pub added: Vec<Fact>,
    #[serde(default)]
    pub proof: Vec<Proof>,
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
    /// The last look had no answer about these, so somebody still has to compare them.
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    missed: BTreeSet<String>,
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
impl Look {
    /// Nobody has checked this change, so its memories were to be looked at again. Now the user has
    /// read it, and that is enough.
    fn decided(&mut self, c: &Change) {
        for s in c.notes.iter().chain(c.proof.iter().map(|p| &p.side)).filter(|_| !c.checked) {
            if self.missed.remove(&s.id) {
                self.seen.insert(s.id.clone(), s.seen.clone());
            }
        }
    }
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
    /// How many the last look has left out, because it got no answer about them.
    pub missed: usize,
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
    language: String,
    #[serde(default)]
    answers: HashMap<String, String>,
    /// Questions that stay without an answer, however often somebody asks.
    #[serde(default)]
    skipped: HashSet<String>,
}
#[derive(Serialize)]
#[serde(untagged)]
pub enum Next {
    /// These have to be asked now, and so many can come after them.
    Ask { requests: Vec<Request>, more: usize },
    /// So much of it is a proposal now, and this can be made right away. So many memories were not
    /// compared.
    Taken { found: usize, make: Vec<String>, missed: usize },
}
/// Which memories of a place are asked about.
#[derive(Clone, Copy, PartialEq)]
enum Which {
    All,
    /// Only where something is new.
    News,
    /// The same, and only what is close to it.
    Near,
    /// What the last look has left out.
    Missed,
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
    /// What the last look has left out of these. Without one, all of them are only new, and one alone
    /// has nothing that it could be compared with.
    fn missed_in<'a>(&self, look: Option<&Look>, group: &[&'a Card]) -> Vec<&'a Card> {
        let Some(look) = look.filter(|l| l.at > 0) else { return vec![] };
        let all = group.iter().copied().filter(|c| look.missed.contains(&c.id));
        Some(all.collect::<Vec<_>>()).filter(|all| all.len() > 1).unwrap_or_default()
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
            fate: Fate::Ask,
            picks: vec![],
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

    fn fate(&self, c: &Change) -> Fate {
        let is_loss = !c.checked || c.gone.iter().any(|f| f.doubt);
        match c.kind {
            What::Conflict => Fate::Ask,
            _ if is_loss || self.is_backwards(c) => Fate::Leave,
            _ => Fate::Make,
        }
    }
    /// Whether an older memory would correct a newer one. Then the newer one counts.
    fn is_backwards(&self, c: &Change) -> bool {
        if c.safe || c.kind != What::Update {
            return false;
        }
        let at = |s: &Side| self.card(&s.id).map(|i| self.day_of(&self.cards[i]));
        let newer =
            |old: &Side| c.proof.iter().any(|p| p.side.id != old.id && at(&p.side) >= at(old));
        let changed: BTreeSet<usize> = c.gone.iter().filter_map(|f| f.note).collect();
        let changed = if changed.is_empty() { [0].into() } else { changed };
        !changed.iter().filter_map(|n| c.notes.get(*n)).all(newer)
    }
    /// The change that makes all others say what this memory of a contradiction says, with the new
    /// text of each. None when it is not clear which sentence of them is wrong.
    fn settled(&self, c: &Change, right: usize) -> Option<(Change, Vec<New>)> {
        let said = |side: &Side| {
            let own = c.proof.iter().filter(|p| p.side.id == side.id);
            own.map(|p| p.quote.as_str()).collect::<Vec<_>>()
        };
        let side = c.notes.get(right).filter(|_| c.kind == What::Conflict)?;
        let true_text = Some(said(side).join(" ")).filter(|t| !t.is_empty())?;
        let mut wrong = c.notes.clone();
        wrong.remove(right);
        let (mut news, mut gone) = (vec![], vec![]);
        for (n, side) in wrong.iter().enumerate() {
            let card = self.still(side).ok().filter(|card| card.edits)?;
            let quotes = said(side);
            // The first one makes room for what is right, and the others go.
            let edit = |(i, quote): (usize, &&str)| Edit {
                find: (*quote).to_owned(),
                put: Some(true_text.clone()).filter(|_| i == 0),
            };
            let edits: Vec<Edit> = quotes.iter().enumerate().map(edit).collect();
            let all = whole(&card.head, self.text(card));
            let new = apart(&edited(&all, &edits).filter(|t| *t != all)?, &card.head);
            news.push(Some(new).filter(|new| !new.text.is_empty())?);
            gone.extend(quotes.into_iter().map(|quote| Fact {
                note: Some(n),
                part: "text".into(),
                text: quote.to_owned(),
                doubt: false,
            }));
        }
        let added = Fact { note: None, part: "text".into(), text: true_text, doubt: false };
        let proof = c.proof.iter().filter(|p| p.side.id == side.id).cloned().collect();
        let new = news.first().cloned();
        let change = Change { notes: wrong, new, gone, added: vec![added], proof, ..c.clone() };
        Some((change, news))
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
        let missed: HashSet<&str> =
            groups.iter().flat_map(|g| self.missed_in(look, g)).map(|c| &*c.id).collect();
        let done = look.map(|l| &l.done[..]).unwrap_or_default().iter();
        Room {
            id: place.to_owned(),
            at: look.map_or(0, |l| l.at),
            notes: cards().count(),
            fresh: cards().filter(|c| self.is_new(look, c) && !missed.contains(&*c.id)).count(),
            missed: missed.len(),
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
                .map(|c| Change {
                    fate: self.fate(&c),
                    picks: (0..c.notes.len()).filter(|n| self.settled(&c, *n).is_some()).collect(),
                    ..c
                })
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

    /// What has to be asked about a place, or about all that have something new. With `missed`, it is
    /// only about what the last look has left out.
    pub fn look_at(&self, place: Option<&str>, missed: bool) -> Vec<Task> {
        let state = State::read(&self.at.kept);
        let which = match place {
            _ if missed => Which::Missed,
            Some(_) => Which::All,
            None => Which::News,
        };
        let ids =
            self.places.iter().map(|p| p.id.as_str()).filter(|id| place.is_none_or(|p| p == *id));
        ids.flat_map(|id| self.tasks(id, &state, which)).collect()
    }
    fn tasks(&self, place: &str, state: &State, which: Which) -> Vec<Task> {
        let look = state.places.get(place);
        let is_open =
            |c: &Card| self.is_new(look, c) || look.is_some_and(|l| l.missed.contains(&c.id));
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
                    new: is_open(c),
                }
            };
            let client = state.of(place).client.unwrap_or_else(|| owner(&cards));
            let (notes, near) = (cards.iter().map(asked).collect(), which == Which::Near);
            Task { place: place.to_owned(), folder: folder.clone(), client, near, notes }
        };
        let mut groups = self.groups(place);
        match which {
            Which::All => {}
            Which::News | Which::Near => groups.retain(|g| g.iter().any(|c| is_open(c))),
            Which::Missed => groups.iter_mut().for_each(|g| *g = self.missed_in(look, g)),
        }
        groups.into_iter().filter(|g| !g.is_empty()).map(task).collect()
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

    /// What can be done without the user now: every change but those that nobody else can decide, and
    /// the one place that has waited longest for a look. That one is not handed out again today, also not to another window.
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
        let on = self.places.iter().filter(|p| p.there && state.of(&p.id).auto);
        let on = on.filter(|p| only.is_none_or(|id| id == p.id));
        let (mut rooms, mut make) = (vec![], vec![]);
        for p in on {
            let room = self.room(&p.id, state.places.get(&p.id));
            let is_quiet = p.at < now() - QUIET;
            // What a client has found is about texts that are still the same. A note without a line
            // can get one in a moment, because its client writes the list after it.
            let ready = |c: &&Change| {
                let found = matches!(c.kind, What::Merge | What::Update);
                c.fate == Fate::Make && (is_quiet || found)
            };
            make.extend(room.changes.iter().filter(ready).map(|c| (p.id.clone(), c.id.clone())));
            if is_quiet {
                rooms.push(room);
            }
        }
        let looks = if state.day == today() { state.looks } else { 0 };
        let asked = |r: &Room| r.at.max(state.places.get(&r.id).map_or(0, |l| l.tried));
        let open = now() >= state.rest && looks < LOOKS;
        let next =
            rooms.iter().filter(|r| open && r.fresh + r.missed > 0 && asked(r) < now() - DAY);
        let next = next.min_by_key(|r| asked(r)).map(|r| r.id.clone());
        let mut ask = vec![];
        if let Some(id) = next {
            ask = self.tasks(&id, &state, Which::Near);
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
        match ask::next(&q.notes, q.near, &q.language, &q.answers, &q.skipped) {
            Step::Ask { requests, more } => Ok(Next::Ask { requests, more }),
            Step::Done(found) => self.found(q, found),
        }
    }
    /// Takes in what a model has found.
    pub fn found(&mut self, q: &Think, found: Found) -> Result<Next, String> {
        let Found { looked, missed, proposals } = found;
        self.again();
        let mut state = State::read(&self.at.kept);
        // The user can have turned it on or off since the question.
        let auto = state.of(&q.place).auto;
        let known: HashMap<&str, &Asked> = q.notes.iter().map(|k| (k.id.as_str(), k)).collect();
        // Only what is still as it was in the question.
        let side = |id: &str| {
            let k = known.get(id)?;
            let title = self.cards[self.card(&k.card)?].title.clone();
            let side = Side { id: k.card.clone(), title, seen: k.seen.clone() };
            self.still(&side).is_ok().then_some(side)
        };
        let look = state.places.entry(q.place.clone()).or_default();
        let card = |id: &String| known.get(id.as_str()).map(|k| k.card.clone());
        let left: Vec<String> = missed.iter().filter_map(card).collect();
        let missed = left.len();
        look.missed.extend(left);
        if missed > 0 && looked.is_empty() && proposals.is_empty() {
            // Without a single answer this was no look.
            state.write(&self.at.kept)?;
            return Ok(Next::Taken { found: 0, make: vec![], missed });
        }
        (state.misses, state.rest) = (0, 0);
        let mut open: Vec<Change> =
            proposals.into_iter().filter_map(|p| self.change_from(p, &side)).collect();
        open.retain(|c| !look.no.contains(&c.key()));
        for k in looked.iter().filter_map(|id| known.get(id.as_str())) {
            look.seen.insert(k.card.clone(), k.seen.clone());
            look.missed.remove(&k.card);
        }
        look.seen.retain(|id, _| self.card(id).is_some());
        look.missed.retain(|id| self.card(id).is_some());
        look.at = now();
        // An older proposal stays until the user decides, or something newer is about the same.
        look.open.retain(|c| {
            let of = |s: &Side| open.iter().any(|n| n.notes.iter().any(|o| o.id == s.id));
            let still =
                !look.no.contains(&c.key()) && c.notes.iter().all(|s| self.still(s).is_ok());
            still && !c.notes.iter().any(of)
        });
        // Where it works by itself, only what nobody else can decide is news for the user.
        let found = open.iter().filter(|c| !auto || self.fate(c) == Fate::Ask).count();
        let ready = open.iter().filter(|c| auto && self.fate(c) == Fate::Make);
        let make = ready.map(|c| c.id.clone()).collect();
        look.open.extend(open);
        state.write(&self.at.kept)?;
        Ok(Next::Taken { found, make, missed })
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
            fate: Fate::Ask,
            picks: vec![],
            line: None,
        };
        let text = change.new.as_ref().map_or("", |n| &n.text);
        change.id = hash(&[&format!("{:?}", change.kind), &change.key(), text]);
        Some(change)
    }

    /// Makes one of the changes. When its memories disagree, `right` says which one the others follow.
    pub fn apply(
        &mut self,
        place: &str,
        id: &str,
        auto: bool,
        right: Option<usize>,
    ) -> Result<Done, String> {
        self.again();
        let mut state = State::read(&self.at.kept);
        let look = state.places.entry(place.to_owned()).or_default();
        let open = look.open.iter().find(|c| c.id == id).cloned();
        let change =
            open.or_else(|| self.free(place).into_iter().find(|c| c.id == id)).ok_or(GONE)?;
        // Also those that stay as they are have to say what the user has seen.
        change.notes.iter().try_for_each(|s| self.still(s).map(|_| ()))?;
        let (change, news) = match change.kind {
            What::Conflict => right.and_then(|n| self.settled(&change, n)).ok_or(FIXED)?,
            _ => (change, vec![]),
        };
        let cards: Vec<Card> =
            change.notes.iter().map(|s| self.still(s).cloned()).collect::<Result<_, _>>()?;
        if cards.iter().any(|c| !c.edits) {
            return Err(FIXED.into());
        }
        let mut work = self.work();
        let made = match change.kind {
            What::Conflict => self.follow(&mut work, &cards, &news),
            _ => self.make(&mut work, &change, &cards),
        };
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
        look.decided(&change);
        let before = self.marks(place, look);
        self.told(&done);
        let stays = first.and_then(|c| {
            let new = |o: &&Card| o.place == place && same(self.text(o)) == text;
            self.card(&c.id).map(|i| &self.cards[i]).or_else(|| self.cards.iter().find(new))
        });
        done.id = stays.map(|c| c.id.clone());
        done.token = Some(token.clone());
        // A contradiction comes back when the user takes the answer back. Until then its memories are
        // not as they were, so nobody sees it.
        look.open.retain(|c| c.id != id || c.kind == What::Conflict);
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
                less: if news.is_empty() { cards.len().saturating_sub(1) } else { 0 },
                auto,
                at: now(),
                guess: auto && !change.safe,
                key: change.key(),
                summary: change.summary,
                reason: change.reason,
                gone: change.gone,
                added: change.added,
                proof: change.proof,
            },
        );
        look.done.retain(|m| m.at > now() - SHOWN);
        look.done.truncate(DONE);
        // The change is made, and the app has to do its part of it in any case.
        let _ = state.write(&self.at.kept);
        Ok(done)
    }
    /// These get their new text, and nothing else changes.
    fn follow(
        &self,
        work: &mut crate::change::Work,
        cards: &[Card],
        news: &[New],
    ) -> Result<(), String> {
        for (card, new) in cards.iter().zip(news) {
            for item in self.items_of(card) {
                work.better(item, card.kind, &new.head, new.text.trim())?;
            }
        }
        Ok(())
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
            look.decided(&change);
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
            let made = look.done.remove(at);
            // Somebody still has to say which one of two is right.
            if made.kind != What::Conflict {
                look.no.insert(made.key);
            }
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
