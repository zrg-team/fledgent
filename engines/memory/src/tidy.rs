//! Better memories: what says the same twice, what is no longer true, and what nobody finds. A model
//! is asked about them. Here is what was found, what the user has decided, and the change itself,
//! which can always be taken back.
mod ask;
mod facts;
mod named;
mod near;
mod parts;
pub mod secret;
mod words;

use crate::{
    change::{take_back, CHANGED, FIXED, GONE, TOLD_TEXT},
    clients, files, index,
    kept::Kept,
    model::{Card, Done, Head, How, Item, Kind, Reach},
    notes, now,
    state::Index,
    text::{alike, hash, same_sum, words},
};
pub use ask::Found;
use ask::{Request, Said, Step, FIND, QUESTION, QUESTIONS};
use chrono::{DateTime, Utc};
use fledgent_clients::Client;
use parts::{apart, edited, whole, Edit};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};
pub use words::Named;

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
/// So many of the memories that have got words are named there.
const FEW: usize = 5;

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
    /// A search finds these only by the words that they have. They get others that somebody could type.
    Words,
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
    /// `title`, `line`, `about`, `text`, `file` or `search`.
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
    /// For `Words` there is one for each memory, in the same order.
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
    /// So many memories have got words for the search. `notes` and `added` have the first few of them.
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub count: Option<usize>,
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub notes: Vec<Side>,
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
    /// Memories without words for the search about which somebody was asked, as they were then. An
    /// empty one says that the user wants it to stay without.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    worded: BTreeMap<String, String>,
    open: Vec<Change>,
    /// The user wants these as they are.
    no: BTreeSet<String>,
    done: Vec<Made>,
    /// The part of `open` and of `done` that is about words, only as long as this is in its file. A
    /// Fledgent before 0.17 does not know that kind, and would forget the whole file because of it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    open_words: Vec<Change>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    done_words: Vec<Made>,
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
    fn apart(&mut self) {
        let open = std::mem::take(&mut self.open).into_iter();
        (self.open_words, self.open) = open.partition(|c| c.kind == What::Words);
        let done = std::mem::take(&mut self.done).into_iter();
        (self.done_words, self.done) = done.partition(|m| m.kind == What::Words);
    }
    fn together(&mut self) {
        self.open.append(&mut self.open_words);
        self.done.append(&mut self.done_words);
        self.done.sort_by_key(|m| std::cmp::Reverse(m.at));
    }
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
        let mut all: Self = serde_json::from_slice(&bytes).unwrap_or_default();
        all.places.values_mut().for_each(Look::together);
        all
    }
    fn write(&mut self, dir: &Path) -> Result<(), String> {
        self.places.values_mut().for_each(Look::apart);
        let text = serde_json::to_string(self).map_err(|e| e.to_string());
        self.places.values_mut().for_each(Look::together);
        files::write(&Self::file(dir), &text?).map_err(|e| format!("write {}", e.kind()))
    }
    /// What counts in this place.
    fn of(&self, place: &str) -> Choice {
        self.places.get(place).and_then(|look| look.own).unwrap_or(self.all)
    }
}

/// So many memories, and about so much it takes to ask about them.
#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Effort {
    pub notes: usize,
    pub questions: usize,
    pub tokens: usize,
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
    /// Those without words for the search about which nobody was asked yet.
    pub words: Effort,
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
/// Memories that somebody is asked about, and who that is.
#[derive(Serialize)]
pub struct Task {
    pub place: String,
    /// The folder, when it is no project of the app. A project has a name there.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    pub client: Client,
    /// Only what is new, with what is close to it.
    pub near: bool,
    /// These are compared with each other.
    pub notes: Vec<Asked>,
    /// These get words for the search. One can be in both.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub wordless: Vec<Asked>,
}
/// The memories of a task, with all answers so far.
#[derive(Deserialize)]
pub struct Think {
    place: String,
    notes: Vec<Asked>,
    #[serde(default)]
    wordless: Vec<Asked>,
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
    /// So much of it is a proposal now, and this can be made right away. About so many memories
    /// there was no answer.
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
    /// Nothing is compared. These only get words for the search.
    Words,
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
    /// One that loses nothing and needs nobody to check it.
    fn sure(kind: What, notes: Vec<Side>) -> Self {
        Self {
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
            safe: true,
            fate: Fate::Ask,
            picks: vec![],
            line: None,
        }
    }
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
        Side { id: card.id.clone(), title: card.title.clone(), seen: card.mark.to_string() }
    }
    /// The memory of a change, when it is still as it was.
    fn still(&self, side: &Side) -> Result<&Card, String> {
        let card = &self.cards[self.card(&side.id).ok_or(GONE)?];
        if card.member.is_some() {
            return Err(GONE.into());
        }
        if *card.mark == side.seen {
            Ok(card)
        } else {
            Err(CHANGED.into())
        }
    }
    fn items_of<'a>(&'a self, card: &'a Card) -> impl Iterator<Item = &'a Item> {
        card.items.iter().map(|i| &self.items[*i])
    }
    /// All memories that somebody can be asked about. Those together are for the same agent and for
    /// the same files.
    fn groups(&self, place: &str) -> Vec<Vec<&Card>> {
        let mut all: BTreeMap<Readers, Vec<&Card>> = BTreeMap::new();
        for card in self.project_cards(place).filter(|c| c.edits) {
            // A rule that the user has written is theirs alone.
            let own = self.items_of(card).all(|i| i.how != How::Rule || i.mine);
            if own && card.kind != Kind::Session {
                let keeper = card.clients.iter().copied().find(|c| clients::own(*c).notes());
                all.entry((keeper, card.by.as_deref(), &card.paths)).or_default().push(card);
            }
        }
        all.into_values().collect()
    }
    fn is_new(&self, look: Option<&Look>, card: &Card) -> bool {
        look.and_then(|l| l.seen.get(&card.id)).is_none_or(|seen| **seen != *card.mark)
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
        head + self.first(card).gist.letters + 80
    }

    /// What can be seen without asking anybody.
    fn free(&self, place: &str) -> Vec<Change> {
        let mut out = Vec::new();
        let fact =
            |part: &str, text: String| Fact { note: None, part: part.into(), text, doubt: false };
        for card in self.project_cards(place).filter(|c| c.edits) {
            let mut notes = self.items_of(card).filter(|i| i.dir().is_some());
            let Some(first) = notes.next() else { continue };
            if notes.any(|i| i.dir() == first.dir()) {
                let mut change = Change::sure(What::Twice, vec![self.side(card)]);
                change.gone =
                    self.spare(card).map(|i| fact("file", files::shown(&i.path))).collect();
                out.push(change);
            } else if card.reach == Some(Reach::Lost) {
                let mut change = Change::sure(What::List, vec![self.side(card)]);
                change.added.push(fact("line", self.line_for(first)));
                out.push(change);
            }
        }
        let items = || self.project_cards(place).flat_map(|c| self.items_of(c));
        let dirs: BTreeSet<&Path> = items().filter_map(Item::dir).collect();
        // To ask the disk for each line of the lists would take long.
        let there: HashSet<&Path> = items().map(|i| i.path.as_path()).collect();
        let dirs = dirs.into_iter().chain(self.notes_of(place).map(|n| n.dir.as_path()));
        for dir in dirs.collect::<BTreeSet<_>>() {
            let list = dir.join("MEMORY.md");
            for text in self.list_of(dir).lines().filter(|l| l.contains("](")) {
                let [p] = &index::pointers(text)[..] else { continue };
                let note = dir.join(format!("{}.md", p.name));
                if there.contains(&*note) || note.exists() || !text.contains(".md") {
                    continue;
                }
                // What it says is still read by every session, so it only goes by itself when it says nothing.
                let doubt = !p.hook.is_empty();
                let mut change = Change { safe: !doubt, ..Change::sure(What::Line, vec![]) };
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
            let list = i.dir().map_or("", |d| self.list_of(d));
            index::find(list, &i.name).is_some()
        };
        let stays = notes().find(listed).or_else(|| notes().next()).map(|i| i.id.clone());
        let dir =
            notes().find(|i| Some(&i.id) == stays.as_ref()).and_then(Item::dir).map(Path::to_owned);
        notes().filter(move |i| Some(&i.id) != stays.as_ref() && i.dir() == dir.as_deref())
    }
    fn line_for(&self, item: &Item) -> String {
        index::line_of(&item.name, &item.title, item.about.as_ref().unwrap_or(&item.gist.hook))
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
            let all = whole(&card.head, &self.text(card));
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
        let wordless = named::open(self, &groups, look);
        let words = words::effort(wordless.iter().map(|(_, c)| self.letters(c)));
        let groups = compared(groups);
        let sizes: Vec<usize> =
            groups.iter().map(|g| g.iter().map(|c| self.letters(c)).sum()).collect();
        let parts: Vec<usize> = sizes.iter().map(|s| s.div_ceil(QUESTION).min(QUESTIONS)).collect();
        let letters = |(all, n): (&usize, &usize)| *all.min(&(n * QUESTION)) + n * FIND.len();
        let cards = || groups.iter().flatten();
        let mut theirs = BTreeMap::new();
        for card in self.project_cards(place) {
            let Some(item) = self.items_of(card).find(|i| !i.how.edits()) else { continue };
            for client in &item.clients {
                *theirs.entry(*client).or_default() += 1;
            }
        }
        let no = |c: &Change| look.is_some_and(|l| l.no.contains(&c.key()));
        let open = look.into_iter().flat_map(|l| l.open.iter().map(move |c| (l, c)));
        let fits = |(look, c): (&Look, &Change)| {
            let mut sides = c.notes.iter().chain(c.proof.iter().map(|p| &p.side));
            match c.kind {
                What::Words => self.left_of(look, c),
                _ => sides.all(|s| self.still(s).is_ok()).then(|| c.clone()),
            }
        };
        let mut changes: Vec<Change> = open
            .filter_map(fits)
            .chain(self.free(place))
            .filter(|c| !no(c))
            .map(|c| Change {
                fate: self.fate(&c),
                picks: (0..c.notes.len()).filter(|n| self.settled(&c, *n).is_some()).collect(),
                ..c
            })
            .collect();
        // What is wrong comes before what could be found more easily.
        changes.sort_by_key(|c| c.kind == What::Words);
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
            clients: {
                let compared = groups.iter().map(|g| owner(g));
                let all = compared.chain(wordless.iter().map(|(client, _)| *client));
                all.collect::<BTreeSet<_>>().into_iter().collect()
            },
            words,
            changes,
            done: done.filter(|m| there.contains(&*m.token)).cloned().collect(),
        }
    }
    fn tidy_rev(&self, state: &State, place: Option<&str>) -> String {
        let text = serde_json::to_string(state).unwrap_or_default();
        hash(&[&self.rev, &text, place.unwrap_or_default()])
    }
    /// Whether it is still as `rev` says. The memories do not have to be here for this.
    pub fn is_tidy(&self, place: Option<&str>, rev: Option<&str>) -> bool {
        rev.is_some_and(|rev| rev == self.tidy_rev(&State::read(&self.at.kept), place))
    }
    /// Null when it is still as `rev` says.
    pub fn tidy(&self, place: Option<&str>, rev: Option<&str>) -> Result<Option<Tidy>, String> {
        let state = State::read(&self.at.kept);
        let now = self.tidy_rev(&state, place);
        if rev == Some(&now) {
            return Ok(None);
        }
        let wanted = |id: &str| place.is_none_or(|p| p == id);
        if place.is_some_and(|p| self.place(p).is_none()) {
            return Err(GONE.into());
        }
        let rooms: Vec<&str> =
            self.places.iter().map(|p| p.id.as_str()).filter(|id| wanted(id)).collect();
        let rooms = rooms.into_par_iter().map(|id| self.room(id, state.places.get(id)));
        let some = |r: &Room| {
            let empty = r.notes == 0 && r.theirs.is_empty();
            place.is_some() || !empty || !r.changes.is_empty() || !r.done.is_empty()
        };
        let places = rooms.filter(|r| some(r)).collect();
        let choice = place.map_or(state.all, |id| state.of(id));
        let other = |id: &&str| place.is_none() && state.of(id).auto != choice.auto;
        let except = self.places.iter().map(|p| p.id.as_str()).filter(other);
        Ok(Some(Tidy { rev: now, choice, except: except.map(str::to_owned).collect(), places }))
    }

    /// What has to be asked about a place, or about all that have something new. With `missed`, it is
    /// only about what the last look has left out, and with `words` only for those without any.
    pub fn look_at(&self, place: Option<&str>, missed: bool, words: bool) -> Vec<Task> {
        let state = State::read(&self.at.kept);
        let which = match place {
            _ if missed => Which::Missed,
            _ if words => Which::Words,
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
        let chosen = state.of(place).client;
        let asked = |cards: &[&Card]| {
            let name =
                |c: &Card| self.items_of(c).find(|i| i.dir().is_some()).map(|i| i.name.clone());
            let mut names: HashMap<String, usize> = HashMap::new();
            for n in cards.iter().filter_map(|c| name(c)) {
                *names.entry(n).or_default() += 1;
            }
            let asked = |i: usize, text: &str| {
                let c = cards[i];
                let own = name(c).filter(|n| names[n] == 1).map(|n| n + ".md");
                Asked {
                    id: own.unwrap_or_else(|| c.id.clone()),
                    card: c.id.clone(),
                    seen: c.mark.to_string(),
                    title: c.title.clone(),
                    head: c.head.clone(),
                    text: text.to_owned(),
                    at: self.day_of(c),
                    new: is_open(c),
                }
            };
            let firsts: Vec<&Item> = cards.iter().map(|c| self.first(c)).collect();
            self.each(&firsts, asked)
        };
        let task = |client: Client, notes: Vec<Asked>, wordless: Vec<Asked>| {
            let (place, folder, near) = (place.to_owned(), folder.clone(), which == Which::Near);
            Task { place, folder, client, near, notes, wordless }
        };
        let groups = self.groups(place);
        // Everybody is asked for words only about what is their own, too.
        let mut wordless: BTreeMap<Client, Vec<&Card>> = BTreeMap::new();
        for (owner, card) in named::open(self, &groups, look) {
            if which != Which::Missed {
                wordless.entry(chosen.unwrap_or(owner)).or_default().push(card);
            }
        }
        let mut groups = compared(groups);
        match which {
            Which::All => {}
            Which::News | Which::Near => groups.retain(|g| g.iter().any(|c| is_open(c))),
            Which::Missed => groups.iter_mut().for_each(|g| *g = self.missed_in(look, g)),
            Which::Words => groups.clear(),
        }
        let mut tasks = vec![];
        for group in groups.into_iter().filter(|g| !g.is_empty()) {
            let client = chosen.unwrap_or_else(|| owner(&group));
            // Both questions go to the same client, so they are asked at the same time.
            let own = wordless.remove(&client).unwrap_or_default();
            tasks.push(task(client, asked(&group), asked(&own)));
        }
        tasks.extend(wordless.into_iter().map(|(client, own)| task(client, vec![], asked(&own))));
        tasks
    }
    /// When its text was written. A note says so itself, because the time of its file also changes
    /// when it is copied.
    fn day_of(&self, card: &Card) -> String {
        let own =
            self.items_of(card).filter(|i| matches!(i.how, How::Note | How::Helper | How::Rule));
        let at = own.filter_map(|i| i.gist.changed).max().unwrap_or(card.at);
        let at = DateTime::from_timestamp_millis(at);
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
                let found = matches!(c.kind, What::Merge | What::Update | What::Words);
                c.fate == Fate::Make && (is_quiet || found)
            };
            let mut ready: Vec<&Change> = room.changes.iter().filter(ready).collect();
            // Memories that become one keep the words of all.
            ready.sort_by_key(|c| c.kind != What::Words);
            make.extend(ready.into_iter().map(|c| (p.id.clone(), c.id.clone())));
            if is_quiet {
                rooms.push(room);
            }
        }
        let looks = if state.day == today() { state.looks } else { 0 };
        let asked = |r: &Room| r.at.max(state.places.get(&r.id).map_or(0, |l| l.tried));
        let open = now() >= state.rest && looks < LOOKS;
        let is_due = |r: &&Room| r.fresh + r.missed + r.words.notes > 0 && asked(r) < now() - DAY;
        let next = rooms.iter().filter(|r| open && is_due(r));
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
        let said = Said { language: &q.language, answers: &q.answers, skipped: &q.skipped };
        match (ask::next(&q.notes, q.near, &said), words::next(&q.wordless, &said)) {
            (Step::Done(found), Step::Done(named)) => self.found(q, found, named),
            (found, named) => {
                let ((mut requests, more), (others, _)) = (found.open(), named.open());
                requests.extend(others);
                Ok(Next::Ask { requests, more })
            }
        }
    }
    /// Takes in what a model has found, and the words that it has for the search.
    pub fn found(&mut self, q: &Think, found: Found, named: Named) -> Result<Next, String> {
        let Found { looked, missed, proposals } = found;
        self.again();
        let mut state = State::read(&self.at.kept);
        // The user can have turned it on or off since the question.
        let auto = state.of(&q.place).auto;
        let known: HashMap<&str, &Asked> = q.notes.iter().map(|k| (k.id.as_str(), k)).collect();
        let side = |id: &str| self.side_of(known.get(id)?);
        let look = state.places.entry(q.place.clone()).or_default();
        let without = named.missed;
        if !named.asked.is_empty() {
            (state.misses, state.rest) = (0, 0);
        }
        let words = self.take_words(look, &q.wordless, named, auto);
        let card = |id: &String| known.get(id.as_str()).map(|k| k.card.clone());
        let left: Vec<String> = missed.iter().filter_map(card).collect();
        let missed = left.len() + without;
        look.missed.extend(left);
        let mut open: Vec<Change> = vec![];
        // Without a single answer this was no look.
        if !looked.is_empty() || !proposals.is_empty() {
            (state.misses, state.rest) = (0, 0);
            open.extend(proposals.into_iter().filter_map(|p| self.change_from(p, &side)));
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
                c.kind == What::Words || still && !c.notes.iter().any(of)
            });
        }
        // Memories that become one keep the words of all, so these come first.
        let open: Vec<Change> = words.into_iter().chain(open).collect();
        // Where it works by itself, only what nobody else can decide is news for the user.
        let found = open.iter().filter(|c| !auto || self.fate(c) == Fate::Ask).count();
        let ready = open.iter().filter(|c| auto && self.fate(c) == Fate::Make);
        let make = ready.map(|c| c.id.clone()).collect();
        look.open.extend(open);
        state.write(&self.at.kept)?;
        Ok(Next::Taken { found, make, missed })
    }
    /// A memory of a question, when it is still as it was there.
    fn side_of(&self, k: &Asked) -> Option<Side> {
        let title = self.cards[self.card(&k.card)?].title.clone();
        let side = Side { id: k.card.clone(), title, seen: k.seen.clone() };
        self.still(&side).is_ok().then_some(side)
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
            new: p.new,
            summary: p.summary,
            reason: p.reason,
            gone,
            added: p.added,
            proof: proof.collect::<Option<_>>()?,
            checked: p.checked,
            safe: p.safe,
            ..Change::sure(p.kind, notes)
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
        let is_words = change.kind == What::Words;
        // One of many that has changed keeps none of the others from their words.
        let change = if is_words { self.left_of(look, &change).ok_or(CHANGED)? } else { change };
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
        let asked = self.asked_about(look);
        // Many memories that only get words have none that stands for the others.
        let first = cards.first().filter(|_| !is_words);
        let before = first.map(|c| self.text(c).into_owned()).unwrap_or_default();
        let mut work = self.work();
        let made = match change.kind {
            What::Conflict => self.follow(&mut work, &cards, &news),
            What::Words => self.name(&mut work, &change, &cards),
            _ => self.make(&mut work, &change, &cards),
        };
        let (back, mut done) = (work.back, work.done);
        self.moved(&back);
        let title = first.map(|c| c.title.clone()).or(change.line.as_ref().map(|(_, n)| n.clone()));
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: place.to_owned(),
            kind: first.map_or(Kind::Project, |c| c.kind),
            title: title.clone().unwrap_or_default(),
            text: before,
            clients: first.map(|c| c.clients.clone()).unwrap_or_default(),
            back: vec![],
        };
        let text = same_sum(change.new.as_ref().map_or(&kept.text, |n| &n.text));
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
        self.still_asked(look, &asked);
        let stays = first.and_then(|c| {
            let new = |o: &&Card| self.first(o).gist.same == text;
            self.card(&c.id).map(|i| &self.cards[i]).or_else(|| self.project_cards(place).find(new))
        });
        done.id = stays.map(|c| c.id.clone());
        done.token = Some(token.clone());
        done.count = is_words.then_some(cards.len());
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
        // Each memory shows its own words, so a few of them are enough here.
        let some = if is_words { FEW } else { usize::MAX };
        look.done.insert(
            0,
            Made {
                token,
                kind: change.kind,
                id: done.id.clone(),
                title: stays.map(|c| c.title.clone()).or(title).unwrap_or_default(),
                less: match change.kind {
                    What::Words | What::Conflict => 0,
                    _ => cards.len().saturating_sub(1),
                },
                auto,
                at: now(),
                guess: auto && !change.safe,
                key: change.key(),
                summary: change.summary,
                reason: change.reason,
                gone: change.gone,
                added: change.added.into_iter().take(some).collect(),
                proof: change.proof,
                count: done.count,
                notes: change.notes.into_iter().filter(|_| is_words).take(some).collect(),
            },
        );
        look.done.retain(|m| m.at > now() - SHOWN);
        look.done.truncate(DONE);
        self.forget_named(place, look);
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
                work.better(item, card.kind, &new.head, new.text.trim(), None)?;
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
        // Who looks for one of those that go finds the one that stays.
        let found_by: Vec<&str> = cards
            .iter()
            .flat_map(|c| self.items_of(c))
            .filter_map(|i| i.search.as_deref())
            .collect();
        let found_by = Some(notes::searched(&found_by.join(","))).filter(|words| !words.is_empty());
        // Links to a note that goes lead to the one that stays, in its own text too.
        let names: Vec<(&Path, &str)> =
            less.iter().filter_map(|i| Some((i.dir()?, &*i.name))).collect();
        if let Some(new) = &change.new {
            let mut text = new.text.clone();
            for (_, from) in names.iter().filter(|(dir, _)| stay.and_then(Item::dir) == Some(dir)) {
                text = index::relinked(&text, from, stay.map_or("", |i| &i.name));
            }
            for item in self.items_of(keep) {
                work.better(item, keep.kind, &new.head, text.trim(), found_by.as_deref())?;
            }
        } else if let (Some(stay), Some(words)) = (stay, &found_by) {
            work.find_by(&stay.path, words)?;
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
        if change.kind == What::Words {
            // Those that come later are asked about all the same.
            let want = |s: &Side| if back { s.seen.clone() } else { String::new() };
            look.worded.extend(change.notes.iter().map(|s| (s.id.clone(), want(s))));
        } else if back {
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
        self.project_cards(place)
            .filter(|c| self.is_new(Some(look), c))
            .map(|c| c.id.clone())
            .collect()
    }
    fn settle(&self, place: &str, look: &mut Look, news: &HashSet<String>) {
        for card in self.project_cards(place).filter(|c| !news.contains(&c.id)) {
            look.seen.insert(card.id.clone(), card.mark.to_string());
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
        let without = self.without_words(&place);
        let asked = self.asked_about(&state.places[&place]);
        let done = self.restore(token)?;
        self.told(&done);
        let look = state.places.entry(place.clone()).or_default();
        self.still_asked(look, &asked);
        if let Some(at) = look.done.iter().position(|m| m.token == token) {
            let made = look.done.remove(at);
            match made.kind {
                // Somebody still has to say which one of two is right.
                What::Conflict => {}
                What::Words => {
                    let mut now = self.without_words(&place);
                    now.retain(|id| !without.contains(id));
                    look.worded.extend(now.into_iter().map(|id| (id, String::new())));
                }
                _ => _ = look.no.insert(made.key),
            }
        }
        self.settle(&place, look, &news);
        let _ = state.write(&self.at.kept);
        Ok(done)
    }
}
/// Those of these groups in which something can be compared.
fn compared(groups: Vec<Vec<&Card>>) -> Vec<Vec<&Card>> {
    groups.into_iter().filter(|g| g.len() > 1).collect()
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
