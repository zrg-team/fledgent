//! Everything that is remembered on this computer, in memory, so that a question is quick.
use crate::{
    block,
    clients::{lender, own, Found, Looks, Notes},
    files::{project_notes, shown, Files},
    gist::PREVIEW,
    index,
    kept::{self, Kept},
    model::{
        Card, Copy, Full, Gone, Hit, Hits, Home, How, Item, Keeper, Listed, Near, Page, Place,
        Project, Reach, Start, Str, Way, WayTo, Where, Whole,
    },
    notes::{self, Whose},
    now,
    places::{repos, Map, ALL},
    search::{self, Question},
    team,
    text::{below, cut, hash, lead, same, words},
    texts::Texts,
};
use fledgent_clients::Client;
use rayon::prelude::*;
use rusqlite::Connection;
use serde_json::json;
use std::{
    borrow::Cow,
    collections::{BTreeMap, HashMap, HashSet},
    hash::{DefaultHasher, Hash, Hasher},
    ops::Range,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};

/// A page asks for several things at once. One look at the disk answers all of them.
const FRESH: Duration = Duration::from_millis(1500);
/// With more memories than this, they only stay while somebody works with them, and there are copies of
/// their texts. Fewer are read again so quickly that nothing has to be saved for them.
const FEW: usize = if cfg!(test) { 0 } else { 2000 };
/// The page asks for news all the time. When it was only that for so long, nobody works with them.
const QUIET: Duration = Duration::from_secs(120);
const WEEK: i64 = 7 * 86_400_000;
/// So many are in the small picture of a project.
const DOTS: usize = 40;
const LATEST: usize = 6;
/// When fewer than these have all words of a search, others that come close are shown, too.
const CLOSE: usize = 10;

/// Everything that a look finds on the disk before it reads what the files say. When all of it is as
/// it was, the memories are too.
#[derive(PartialEq)]
struct Seen {
    at: Where,
    stamps: Vec<(PathBuf, u64, i64)>,
    /// Folders with notes, whose they are, and a number for what is in each.
    own: Vec<(PathBuf, Whose, u64)>,
    there: Vec<bool>,
    kept: Vec<String>,
    times: HashMap<String, i64>,
    /// "New this week" moves on, even when nobody writes anything.
    hour: i64,
}
/// What the clients have found on the disk by now.
struct Sight {
    seen: Seen,
    found: Vec<(Client, Found)>,
    own: Vec<(Whose, Notes)>,
    places: BTreeMap<String, Place>,
}
/// A folder with the notes of a client about one place.
pub struct Folder {
    pub client: Client,
    pub place: String,
    pub dir: PathBuf,
}
/// A folder that was read. It is not read again before something in it changes.
struct Shelf {
    dir: PathBuf,
    whose: Whose,
    stamp: u64,
    /// Which of the memories are from here.
    items: Range<usize>,
    /// The list of its notes.
    list: String,
}
#[derive(Default)]
pub struct Index {
    pub at: Where,
    read: Option<Instant>,
    changes: u64,
    pub files: Files,
    texts: Texts,
    /// What the memories were made from. None while they are not here.
    seen: Option<Seen>,
    /// The last time that somebody needed them.
    used: Option<Instant>,
    looks: Looks,
    pub rev: String,
    /// How often the memories were made.
    #[cfg(test)]
    pub made: usize,
    shelves: Vec<Shelf>,
    pub items: Vec<Item>,
    pub cards: Vec<Card>,
    /// The cards of each place, in the same order.
    within: HashMap<String, Vec<usize>>,
    /// A number for each name of a memory, and its card. The ones that a card shows come first.
    named: HashMap<u64, usize>,
    /// The cards that a card names.
    links: Vec<Vec<usize>>,
    back: Vec<Vec<usize>>,
    missing: Vec<Vec<String>>,
    pub places: Vec<Place>,
    notes: Vec<Folder>,
    pub kept: Vec<Kept>,
    /// The index of what belongs to no project, see search.rs. Made for the first search.
    pub loose: Mutex<Option<Connection>>,
}
/// What was read in a folder: its number then, the memories and the list.
type Read = (u64, Vec<Item>, String);
fn put(shelves: &mut Vec<Shelf>, items: &mut Vec<Item>, mut shelf: Shelf, own: Vec<Item>) {
    shelf.items = items.len()..items.len() + own.len();
    items.extend(own);
    shelves.push(shelf);
}
/// Names a stored memory. A request never holds a path.
pub fn id_of(how: How, path: &Path, text: &str) -> String {
    let text = if how == How::Entry || how == How::Profile { same(text) } else { String::new() };
    let title = if how == How::Handbook { text.clone() } else { String::new() };
    hash(&[&format!("{how:?}"), &path.to_string_lossy(), &text, &title])
}
/// A number for something that is only compared here.
fn number(of: &(impl Hash + ?Sized)) -> u64 {
    let mut sum = DefaultHasher::new();
    of.hash(&mut sum);
    sum.finish()
}

impl Index {
    /// Looks again if something was changed since the last question.
    pub fn expect(&mut self, changes: u64) {
        if self.changes != changes {
            self.changes = changes;
            self.read = None;
        }
    }
    pub fn forget(&mut self) {
        self.read = None;
    }
    /// Everything as it is now.
    pub fn read(&mut self, at: &Where) {
        self.used = Some(Instant::now());
        let is_here = self.seen.is_some();
        if is_here && self.at == *at && self.read.is_some_and(|t| t.elapsed() < FRESH) {
            return;
        }
        self.at = at.clone();
        let sight = self.look();
        if self.seen.as_ref() != Some(&sight.seen) {
            self.build(sight);
        }
        self.read = Some(Instant::now());
    }
    /// Only finds out whether there is something new. Most of the time there is nothing.
    pub fn glance(&mut self, at: &Where) {
        if self.at == *at && self.read.is_some_and(|t| t.elapsed() < FRESH) {
            return;
        }
        self.at = at.clone();
        let sight = self.look();
        if self.seen.as_ref().is_some_and(|seen| *seen != sight.seen) {
            // The next one who needs them finds out the same.
            self.read = None;
            return;
        }
        self.read = Some(Instant::now());
        if self.used.is_none_or(|t| t.elapsed() > QUIET) {
            self.loose = Mutex::default();
            if self.cards.len() > FEW {
                self.rest();
            }
        }
    }
    /// Everything that a question can need is here after this.
    pub fn wake(&mut self) {
        let at = self.at.clone();
        self.read(&at);
    }
    /// Lets go of everything that can be made again.
    pub fn rest(&mut self) {
        self.seen = None;
        self.shelves = vec![];
        self.items = vec![];
        self.cards = vec![];
        self.within = HashMap::new();
        self.named = HashMap::new();
        (self.links, self.back, self.missing) = (vec![], vec![], vec![]);
    }
    /// What is on the disk now. It only opens the few files that are no notes.
    fn look(&mut self) -> Sight {
        let at = self.at.clone();
        let repos = repos(&at);
        let mut places = Map::new(&at, &repos);
        let looks = Client::ALL.iter().zip(&mut self.looks.0);
        let mut found: Vec<(Client, Found)> =
            looks.map(|(client, look)| (*client, look.find(&at, &mut places))).collect();
        // What the clients of a project share when none of them keeps notes about it itself.
        let shared: Vec<Notes> =
            at.projects.par_iter().filter_map(|p| shared_notes(&at, p)).collect();
        let mut own: Vec<(Option<Client>, Notes)> = Vec::new();
        for (client, found) in &mut found {
            own.extend(found.notes.drain(..).map(|n| (Some(*client), n)));
        }
        own.extend(shared.into_iter().map(|n| (None, n)));
        let share: HashSet<&str> =
            at.projects.iter().filter(|p| p.share).map(|p| p.id.as_str()).collect();
        let whose = |(client, n): (Option<Client>, Notes)| {
            let all = n.by.is_none() && share.contains(n.place.as_str());
            (Whose { client, by: n.by.clone(), place: n.place.clone(), all, member: None }, n)
        };
        let mut own: Vec<_> = own.into_iter().map(whose).collect();
        own.extend(
            at.projects.par_iter().flat_map_iter(|p| team::folders(&at, p)).collect::<Vec<_>>(),
        );
        let files = found.iter().flat_map(|(_, f)| &f.files);
        let stamp = |(whose, n): &(Whose, Notes)| (n.dir.clone(), whose.clone(), number(&n.files));
        let seen = Seen {
            stamps: self.files.look(files.cloned().collect()),
            own: own.par_iter().map(stamp).collect(),
            there: places.all.values().map(|p| p.there).collect(),
            kept: kept::names(&at.kept),
            times: kept::times(&at.kept),
            hour: now() / 3_600_000,
            at: at.clone(),
        };
        let set: Vec<_> = at.projects.iter().map(|p| (&p.id, p.share, &p.own)).collect();
        self.rev = hash(&[
            &format!("{:?}", seen.stamps),
            &number(&seen.own).to_string(),
            &serde_json::to_string(&at.told).unwrap_or_default(),
            &seen.kept.join(" "),
            &places.all.keys().map(String::as_str).collect::<Vec<_>>().join(" "),
            &json!([at.clients, set]).to_string(),
        ]);
        let places = places.all;
        Sight { seen, found, own, places }
    }
    /// Makes the memories from what was found. Only the folders with something new are read.
    fn build(&mut self, sight: Sight) {
        let Sight { seen, found, own, places } = sight;
        let at = self.at.clone();
        let repos = repos(&at);
        let mut places = Map::again(&at, &repos, places);
        let mut old = self.unshelve();
        let notes: usize = own.iter().map(|(_, n)| n.files.len()).sum();
        self.texts = Texts::new(&at.kept, notes > FEW);
        let folders: Vec<_> = own.iter().map(|(_, n)| (n.dir.clone(), n.files.len())).collect();

        let is_own = |(whose, _): &&(Whose, Notes)| whose.client.is_some() && whose.by.is_none();
        let folder = |(whose, n): &(Whose, Notes)| {
            Some(Folder { client: whose.client?, place: n.place.clone(), dir: n.dir.clone() })
        };
        self.notes = own.iter().filter(is_own).filter_map(folder).collect();
        let stamps = seen.own.iter().map(|(.., stamp)| *stamp);
        let jobs = own.into_iter().zip(stamps).map(|((whose, n), stamp)| {
            let last = old.remove(&(n.dir.clone(), whose.clone())).filter(|(at, ..)| *at == stamp);
            (whose, n, stamp, last)
        });
        let jobs: Vec<_> = jobs.collect();
        let texts = &self.texts;
        let read = |(whose, n, stamp, last): (Whose, Notes, u64, Option<Read>)| {
            let (items, list) = last.map_or_else(
                || notes::list(&n.dir, &n.files, texts.read(&n.dir, &n.files), &whose),
                |(_, items, list)| (items, list),
            );
            (Shelf { dir: n.dir, whose, stamp, items: 0..0, list }, items)
        };
        let is_new = jobs.iter().any(|(.., last)| last.is_none());
        let mut read: Vec<(Shelf, Vec<Item>)> = jobs.into_par_iter().map(read).collect();
        if !at.focused() && (is_new || !old.is_empty()) {
            self.texts.only(folders.iter().map(|(dir, notes)| (dir.as_path(), *notes)));
        }

        // First the notes of each client and what else it has, and then what all of them share.
        let mut items: Vec<Item> = Vec::new();
        let shared = read.iter().position(|(s, _)| s.whose.client.is_none()).unwrap_or(read.len());
        let mut shared = read.split_off(shared);
        let mut read = read.into_iter().peekable();
        for ((client, found), look) in found.iter().zip(&self.looks.0) {
            while let Some((shelf, own)) = read.next_if(|(s, _)| s.whose.client == Some(*client)) {
                put(&mut self.shelves, &mut items, shelf, own);
            }
            items.extend(look.list(&at, found, &self.files, &mut places));
        }
        for (shelf, own) in shared.drain(..) {
            put(&mut self.shelves, &mut items, shelf, own);
        }
        for (path, clients) in self.entries() {
            let Some(file) = self.files.get(&path) else { continue };
            for e in block::read(&file.text) {
                let mut item = Item::new(How::Entry, &clients, path.clone(), ALL);
                item.title = e.title.unwrap_or_else(|| lead(&e.text, 90));
                item.at = seen.times.get(&same(&e.text)).copied().unwrap_or(file.at);
                (item.kind, item.text, item.mine) = (e.kind, Some(e.text), true);
                items.push(item);
            }
        }
        for t in at.told.iter().filter(|t| places.all.contains_key(&t.agent)) {
            let mut item = Item::new(How::Told, &t.clients, PathBuf::new(), &t.agent);
            item.id = t.id.clone();
            item.title = t.title.clone().unwrap_or_else(|| lead(&t.text, 90));
            (item.kind, item.text, item.at, item.mine) = (t.kind, Some(t.text.clone()), t.at, true);
            items.push(item);
        }
        if at.focused() {
            items.retain(|i| i.places.contains(&at.projects[0].id));
        }
        items.par_iter_mut().filter(|i| i.text.is_some()).for_each(|i| {
            let text = i.text.take().unwrap_or_default();
            // Only a file of its own says what it is about. A title that only repeats the start of the
            // text is made again from another one.
            if i.how != How::Rule {
                i.head.title = Some(i.title.clone()).filter(|t| *t != lead(&text, 90));
            }
            if i.id.is_empty() {
                let text = if i.how == How::Handbook { &i.title } else { &text };
                i.id = id_of(i.how, &i.path, text);
            }
            i.grasp(&text);
            i.text = Some(text);
        });
        self.items = items;
        if self.seen.as_ref().is_none_or(|old| old.kept != seen.kept) {
            self.kept = kept::list(&at.kept);
        }
        self.join();
        self.count(&mut places.all);
        self.places = places.all.into_values().collect();
        // Those with news first. The ones without a memory are at the end.
        self.places.sort_by(|a, b| (b.at, &a.name).cmp(&(a.at, &b.name)));
        self.seen = Some(seen);
        #[cfg(test)]
        {
            self.made += 1;
        }
    }
    /// The memories of each folder that was read before.
    fn unshelve(&mut self) -> HashMap<(PathBuf, Whose), Read> {
        let mut items = std::mem::take(&mut self.items);
        let mut all = HashMap::new();
        for shelf in std::mem::take(&mut self.shelves).into_iter().rev() {
            items.truncate(shelf.items.end);
            let own = items.split_off(shelf.items.start);
            all.insert((shelf.dir, shelf.whose), (shelf.stamp, own, shelf.list));
        }
        all
    }
    /// These files were changed, but still have the time from before.
    pub fn renew<'a>(&mut self, paths: impl Iterator<Item = &'a Path>) {
        for path in paths {
            for shelf in self.shelves.iter_mut().filter(|s| path.starts_with(&s.dir)) {
                shelf.stamp = 0;
                self.seen = None;
                self.texts.forget(&shelf.dir, path.strip_prefix(&shelf.dir).unwrap_or(path));
            }
        }
    }
    /// The whole text of a memory. That of a note is read for this.
    pub fn said<'a>(&self, item: &'a Item) -> Cow<'a, str> {
        match &item.text {
            Some(text) => text.into(),
            None => self.each(&[item], |_, text| text.to_owned()).pop().unwrap_or_default().into(),
        }
    }
    /// The same for many at once, which reads each folder only one time.
    pub fn each<T: Send>(&self, items: &[&Item], make: impl Fn(usize, &str) -> T + Sync) -> Vec<T> {
        let mut dirs: HashMap<&Path, Vec<usize>> = HashMap::new();
        let mut out: Vec<(usize, T)> = Vec::with_capacity(items.len());
        for (i, item) in items.iter().enumerate() {
            match &item.text {
                Some(text) => out.push((i, make(i, text))),
                None => dirs.entry(item.dir().unwrap_or(&item.path)).or_default().push(i),
            }
        }
        let read = |(dir, own): (&Path, Vec<usize>)| {
            let name = |i: &usize| {
                let path = &items[*i].path;
                (path.strip_prefix(dir).unwrap_or(path).to_owned(), items[*i].at)
            };
            let names: Vec<_> = own.iter().map(name).collect();
            let texts = self.texts.some(dir, &names);
            let one = |(i, text): (usize, String)| (i, make(i, &notes::said(items[i], &text)));
            own.into_iter().zip(texts).map(one).collect::<Vec<_>>()
        };
        if dirs.len() < 2 {
            out.extend(dirs.into_iter().flat_map(read));
        } else {
            out.par_extend(dirs.into_par_iter().flat_map_iter(read));
        }
        out.sort_unstable_by_key(|(i, _)| *i);
        out.into_iter().map(|(_, made)| made).collect()
    }
    /// The list of the notes in this folder.
    pub fn list_of(&self, dir: &Path) -> &str {
        self.shelves.iter().find(|s| s.dir == dir).map_or("", |s| &s.list)
    }
    /// The text of a file that is shown and changed as a whole.
    fn whole_text(&self, path: &Path) -> Option<&str> {
        let list = || {
            let dir = path.parent().filter(|_| path.ends_with(notes::LIST))?;
            let own = |s: &&Shelf| s.dir == dir && !s.list.is_empty();
            self.shelves.iter().find(own).map(|s| s.list.as_str())
        };
        self.files.get(path).map(|file| &*file.text).or_else(list)
    }
    /// The cards of a place, in the order of all of them.
    pub fn within<'a>(&'a self, place: &str) -> impl Iterator<Item = &'a Card> + Clone + use<'a> {
        self.numbers(place).iter().map(|c| &self.cards[*c])
    }
    /// Optimize never receives member notes or compares them with the project's notes.
    pub fn project_cards<'a>(
        &'a self,
        place: &str,
    ) -> impl Iterator<Item = &'a Card> + Clone + use<'a> {
        self.within(place).filter(|c| c.member.is_none())
    }
    /// The same as their places in the list of all.
    pub fn numbers(&self, place: &str) -> &[usize] {
        self.within.get(place).map_or(&[], Vec::as_slice)
    }
    /// The files with instructions for all projects, in the order of these clients. Each one has the
    /// clients that read it.
    fn guides(&self, clients: &[Client]) -> Vec<(PathBuf, Vec<Client>)> {
        let mut all: Vec<(PathBuf, Vec<Client>)> = Vec::new();
        for client in clients {
            let Some(guide) = own(*client).guide(&self.at, &self.files) else { continue };
            match all.iter_mut().find(|(path, _)| *path == guide.path) {
                Some((_, readers)) => readers.push(*client),
                None => all.push((guide.path, vec![*client])),
            }
        }
        all.iter_mut().for_each(|(_, readers)| readers.sort_unstable());
        all
    }
    /// The same files for the memories in them. First those of the clients that have no rules, so that
    /// a memory is named after the place that it was added to.
    fn entries(&self) -> Vec<(PathBuf, Vec<Client>)> {
        let mut clients = Client::ALL.to_vec();
        clients.sort_by_key(|c| own(*c).rules(&self.at).is_some());
        self.guides(&clients)
    }
    /// The same text in one place is one card.
    fn join(&mut self) {
        let mut found: HashMap<(&str, Option<&str>, Option<&str>, u64), usize> =
            HashMap::with_capacity(self.items.len());
        let mut order: Vec<usize> = (0..self.items.len()).collect();
        order.sort_by_key(|i| (self.items[*i].how, *i));
        let mut cards: Vec<Card> = Vec::with_capacity(self.items.len());
        for i in order {
            let item = &self.items[i];
            for place in &item.places {
                let key =
                    (place.as_str(), item.member.as_deref(), item.by.as_deref(), item.gist.same);
                if let Some(card) = found.get(&key).map(|c| &mut cards[*c]) {
                    card.items.push(i);
                    card.at = card.at.max(item.at);
                    card.edits &= item.edits();
                    card.mine |= item.mine;
                    card.waits |= item.waits;
                    card.clients.extend(&item.clients);
                    card.hows.push(item.how);
                    let (own, more) = (&mut card.head, &item.head);
                    own.title = own.title.take().or_else(|| more.title.clone());
                    own.line = own.line.take().or_else(|| more.line.clone());
                    own.about = own.about.take().or_else(|| more.about.clone());
                    continue;
                }
                found.insert(key, cards.len());
                cards.push(Card {
                    id: item.id.clone(),
                    place: place.clone(),
                    kind: item.kind,
                    title: item.title.clone(),
                    text: item.gist.part.clone(),
                    at: item.at,
                    clients: item.clients.clone(),
                    from: None,
                    hows: vec![item.how],
                    edits: item.edits(),
                    reach: None,
                    paths: item.paths.clone(),
                    by: item.by.clone(),
                    member: item.member.clone(),
                    mine: item.mine,
                    waits: item.waits,
                    items: vec![i],
                    head: item.head.clone(),
                    mark: item.gist.mark.clone(),
                });
            }
        }
        // Another one of the same text can say more about it.
        let own = |c: &Card| &self.items[c.items[0]];
        let more: Vec<usize> =
            (0..cards.len()).filter(|c| cards[*c].head != own(&cards[*c]).head).collect();
        let items: Vec<&Item> = more.iter().map(|c| own(&cards[*c])).collect();
        let marks = self.each(&items, |i, text| cards[more[i]].marked(text));
        for (c, mark) in more.into_iter().zip(marks) {
            cards[c].mark = mark.into();
        }
        for c in &mut cards {
            c.from = self.items[c.items[0]].author().filter(|_| !c.mine);
            c.clients.sort_unstable();
            c.clients.dedup();
            c.hows.sort_unstable();
            c.hows.dedup();
        }
        cards.sort_by(|a, b| (b.at, &a.id).cmp(&(a.at, &b.id)));
        self.within = HashMap::new();
        for (c, card) in cards.iter().enumerate() {
            match self.within.get_mut(&card.place) {
                Some(own) => own.push(c),
                None => _ = self.within.insert(card.place.clone(), vec![c]),
            }
        }
        self.named = HashMap::with_capacity(cards.len());
        for (c, card) in cards.iter().enumerate() {
            self.named.entry(number(&card.id)).or_insert(c);
        }
        for (c, card) in cards.iter().enumerate() {
            for i in &card.items {
                self.named.entry(number(&self.items[*i].id)).or_insert(c);
            }
        }
        self.cards = cards;
        self.connect();
    }
    /// Which notes name each other, and how a session gets to them.
    fn connect(&mut self) {
        let n = self.cards.len();
        let (mut links, mut back) = (vec![vec![]; n], vec![vec![]; n]);
        let mut missing = vec![vec![]; n];
        let items = &self.items;
        let notes = |card: &Card| {
            let own = card.items.iter().map(|i| &items[*i]);
            own.filter(|i| i.dir().is_some()).collect::<Vec<&Item>>()
        };
        // Notes only know those in their own folder.
        let notes: Vec<Vec<&Item>> = self.cards.iter().map(notes).collect();
        let dirs: Vec<Option<&Path>> = notes.iter().map(|all| all.first()?.dir()).collect();
        let mut named: HashMap<(&Path, String), Vec<usize>> = HashMap::with_capacity(n);
        for (c, own) in notes.iter().enumerate() {
            let Some(dir) = dirs[c] else { continue };
            for i in own {
                named.entry((dir, i.name.to_lowercase())).or_default().push(c);
            }
        }
        // Only a member also knows those of its project, so its notes can name them, too.
        let teams: HashSet<&str> =
            self.cards.iter().filter(|c| c.member.is_some()).map(|c| &*c.place).collect();
        let mut common: HashMap<(&str, String), usize> = HashMap::new();
        for (c, card) in self.cards.iter().enumerate() {
            if card.member.is_none() && card.by.is_none() && teams.contains(&*card.place) {
                for i in &notes[c] {
                    common.entry((&card.place, i.name.to_lowercase())).or_insert(c);
                }
            }
        }
        for (c, card) in self.cards.iter().enumerate() {
            let (Some(dir), Some(item)) = (dirs[c], notes[c].first()) else { continue };
            if item.name == "MEMORY" {
                continue;
            }
            let member = card.member.is_some();
            for name in &item.gist.names {
                // A list for a member says whose a note is before its name.
                let name = name.strip_prefix(team::OWN).filter(|_| member).unwrap_or(name);
                let own = named.get(&(dir, name.to_lowercase()));
                let own =
                    own.and_then(|all| all.iter().find(|t| self.cards[**t].place == card.place));
                let of_all = || common.get(&(&*card.place, name.to_lowercase()));
                match own.or_else(|| member.then(of_all)?) {
                    Some(t) if *t != c && !links[c].contains(t) => {
                        links[c].push(*t);
                        back[*t].push(c);
                    }
                    None if missing[c].iter().all(|n| n != name) => missing[c].push(name.into()),
                    _ => {}
                }
            }
        }
        let reach = |c: usize| {
            let dir = dirs[c]?;
            // The same text can also be in another folder, and this list can name that one, too.
            let listed = |i: &&Item| match i.dir() == Some(dir) {
                true => i.listed(),
                false => notes::listed(&index::pointers(self.list_of(dir)), &i.name),
            };
            let listed = notes[c].iter().map(listed).max().unwrap_or_default();
            // Fledgent tells a member those that its own list does not have.
            let member = |c: usize| self.cards[c].member.is_some();
            let start =
                listed == Listed::Start || member(c) || notes[c].iter().any(|i| i.name == "MEMORY");
            // What only a member has noted leads nobody else there.
            let alone = back[c].iter().all(|b| member(*b));
            Some(match (start, listed == Listed::No && alone) {
                (true, _) => Reach::Start,
                (_, false) => Reach::Linked,
                _ => Reach::Lost,
            })
        };
        let reach: Vec<Option<Reach>> = (0..n).map(reach).collect();
        for (card, reach) in self.cards.iter_mut().zip(reach) {
            card.reach = reach;
        }
        (self.links, self.back, self.missing) = (links, back, missing);
    }
    fn count(&self, places: &mut BTreeMap<String, Place>) {
        let since = now() - WEEK;
        for card in &self.cards {
            let Some(p) = places.get_mut(&card.place) else { continue };
            p.count += 1;
            p.at = p.at.max(card.at);
            p.week += usize::from(card.at > since);
            *p.kinds.entry(card.kind).or_default() += 1;
            for client in &card.clients {
                *p.clients.entry(*client).or_default() += 1;
            }
        }
        for (id, cards) in &self.within {
            let Some(p) = places.get_mut(id) else { continue };
            let mut cards = cards.clone();
            let degree = |c: &usize| self.links[*c].len() + self.back[*c].len();
            cards.sort_by_key(|c| std::cmp::Reverse(degree(c)));
            cards.truncate(DOTS);
            p.dots = cards.iter().map(|c| self.cards[*c].kind).collect();
            for (i, c) in cards.iter().enumerate() {
                let to = self.links[*c].iter().filter_map(|t| cards.iter().position(|c| c == t));
                p.wires.extend(to.map(|t| (i, t)));
            }
        }
    }

    pub fn home(&self) -> Home<'_> {
        let all = self.places.iter().find(|p| p.id == ALL).expect("it is always there");
        Home {
            rev: &self.rev,
            total: self.cards.len(),
            clients: Client::ALL.iter().map(|c| self.keeper(*c)).collect(),
            all,
            places: self
                .places
                .iter()
                .filter(|p| p.id != ALL && (p.count > 0 || p.agent.is_some()))
                .collect(),
            latest: self.cards.iter().take(LATEST).collect(),
        }
    }
    fn keeper(&self, client: Client) -> Keeper {
        // A client without a memory of its own still reads what stands in its instructions.
        let guide = || Some((own(client).guide(&self.at, &self.files)?.path, false));
        let (dir, on) = own(client).keeps(&self.at).or_else(guide).unwrap_or_default();
        let there = match own(client).notes() {
            true => self.notes.iter().any(|n| n.client == client),
            false => dir.exists(),
        };
        let mine: Vec<&Card> = self.cards.iter().filter(|c| c.clients.contains(&client)).collect();
        let places: HashSet<&str> =
            mine.iter().map(|c| c.place.as_str()).filter(|p| *p != ALL).collect();
        let (mut notes, mut files) = (HashSet::new(), HashSet::new());
        let own = self.items.iter().filter(|i| i.clients.contains(&client));
        let bytes = own.map(|i| match i.dir() {
            // Each note is a file, and its ID is made of the path.
            Some(_) if notes.insert(i.id.as_str()) => i.gist.bytes,
            None if files.insert(&i.path) => {
                self.files.get(&i.path).map_or(0, |t| t.text.len() as u64)
            }
            _ => 0,
        });
        Keeper {
            client,
            on,
            there,
            dir: shown(&dir),
            count: mine.len(),
            places: places.len(),
            bytes: bytes.sum(),
            at: mine.iter().map(|c| c.at).max().unwrap_or(0),
            waits: mine.iter().filter(|c| c.waits).count(),
        }
    }
    pub fn ways(&self, place: &Place) -> BTreeMap<Client, WayTo> {
        let to = |how: Way, path: PathBuf| WayTo { how, file: shown(&path), with: None };
        let for_all = |client: Client| {
            if let Some(dir) = own(client).rules(&self.at) {
                return Some(to(Way::Rule, dir));
            }
            let guide = own(client).guide(&self.at, &self.files)?;
            let with = lender(&self.at, &self.files, &guide.path).filter(|_| guide.lent);
            let how = if with.is_some() { Way::Shared } else { Way::Entry };
            Some(WayTo { with, ..to(how, guide.path) })
        };
        // Fledgent starts the sessions of a project, so it can tell them something.
        if let Some(dir) = self.base(place) {
            return Client::ALL.iter().map(|c| (*c, to(Way::Note, dir.clone()))).collect();
        }
        let project = self.at.projects.iter().any(|p| p.id == place.id);
        let told = || to(if project { Way::Told } else { Way::None }, PathBuf::new());
        let way = |client: Client| match place.id == ALL {
            true => for_all(client).unwrap_or_else(|| to(Way::None, PathBuf::new())),
            false => own(client).way(self, place).map_or_else(told, |(how, path)| to(how, path)),
        };
        Client::ALL.iter().map(|c| (*c, way(*c))).collect()
    }
    /// The folder in which this client itself keeps notes about a place that others may change.
    pub fn keeps_notes(&self, client: Client, place: &Place) -> Option<PathBuf> {
        let own = own(client);
        let there = |dir: &Path| dir.parent().is_some_and(Path::is_dir);
        own.keeps(&self.at).filter(|(dir, on)| *on && own.notes() && there(dir))?;
        own.way(self, place).filter(|(way, _)| *way == Way::Note).map(|(_, dir)| dir)
    }
    /// The folder in which a session of this client itself keeps the notes of a member.
    pub fn keeps_own(&self, client: Client, place: &str, member: &str) -> Option<PathBuf> {
        let moves = own(client).moves(&self.at, place);
        moves.then(|| self.member_dir(place, member).ok()).flatten()
    }
    /// The folder with the memory of a project, for all clients. None when it is not shared.
    pub fn base(&self, place: &Place) -> Option<PathBuf> {
        let p = self.at.projects.iter().find(|p| p.id == place.id && p.share)?;
        let of = |c: &Client| self.keeps_notes(*c, place);
        Client::ALL.iter().find_map(of).or_else(|| shared_dir(&self.at, p))
    }
    /// The cards that this one leads to, and those that lead to it.
    pub fn around(&self, card: usize) -> (&[usize], &[usize]) {
        (&self.links[card], &self.back[card])
    }
    /// The folders with notes about this place. A project can have one of its own beside the one of its
    /// repo, which then comes first.
    pub fn notes_of<'a>(&'a self, place: &'a str) -> impl Iterator<Item = &'a Folder> {
        self.notes.iter().rev().filter(move |n| n.place == place)
    }
    pub fn place(&self, id: &str) -> Option<&Place> {
        self.places.iter().find(|p| p.id == id)
    }
    /// The files for all projects, as they are.
    fn wholes(&self) -> Vec<Whole> {
        let whole = |(path, clients): (PathBuf, Vec<Client>)| {
            let text = self.files.text(&path);
            Whole {
                id: id_of(How::File, &path, ""),
                file: shown(&path),
                clients,
                bytes: text.len(),
                there: self.files.has(&path),
                text: cut(&words(text), PREVIEW),
            }
        };
        self.guides(Client::ALL).into_iter().map(whole).collect()
    }
    /// The list of notes that a session in this place starts with.
    fn start(&self, id: &str) -> Option<Start> {
        let own = self.notes_of(id).next()?;
        self.start_of(own.client, &own.dir.join("MEMORY.md"))
    }
    fn start_of(&self, client: Client, path: &Path) -> Option<Start> {
        let text = self.whole_text(path)?;
        Some(Start {
            id: id_of(How::Index, path, ""),
            client,
            file: shown(path),
            lines: text.lines().count(),
            bytes: text.len(),
            max_lines: index::LINES,
            max_bytes: index::BYTES,
        })
    }
    fn lists(&self) -> impl Iterator<Item = (Client, PathBuf)> + '_ {
        let own = self.notes.iter().map(|n| (n.client, n.dir.join("MEMORY.md")));
        // Sub-agents have lists of their own.
        let more = self.items.iter().filter(|i| i.in_list());
        own.chain(more.map(|i| (i.clients[0], i.path.clone())))
    }
    /// A file that is shown and changed as a whole.
    pub fn whole(&self, id: &str) -> Option<(How, PathBuf)> {
        let guides = self.guides(Client::ALL).into_iter().map(|(path, _)| (How::File, path));
        let lists = self.lists().map(|(_, path)| (How::Index, path));
        guides.chain(lists).find(|(how, path)| id_of(*how, path, "") == id)
    }
    pub fn page(&self, id: &str) -> Option<Page<'_>> {
        Some(self.page_of(self.place(id)?, |place| place == id))
    }
    /// The memories of all places in one list, and what counts in all projects.
    pub fn every(&self) -> Page<'_> {
        self.page_of(self.place(ALL).expect("it is always there"), |_| true)
    }
    fn page_of(&self, place: &Place, shown: impl Fn(&str) -> bool) -> Page<'_> {
        let id = &place.id;
        let own: Vec<usize> =
            (0..self.cards.len()).filter(|c| shown(&self.cards[*c].place)).collect();
        let at: HashMap<usize, usize> = own.iter().enumerate().map(|(i, c)| (*c, i)).collect();
        let links = own.iter().enumerate().flat_map(|(i, c)| {
            self.links[*c].iter().filter_map(|t| at.get(t)).map(move |t| (i, *t))
        });
        Page {
            rev: &self.rev,
            list: own.iter().map(|c| &self.cards[*c]).collect(),
            links: links.collect(),
            ways: self.ways(place),
            start: self.start(id),
            files: if id == ALL { self.wholes() } else { vec![] },
            gone: self.gone(shown),
            all: self.place(ALL).map_or(0, |p| p.count),
            place: place.clone(),
        }
    }
    fn gone(&self, shown: impl Fn(&str) -> bool) -> Vec<Gone> {
        let own = self.kept.iter().filter(|k| k.removed && shown(&k.place));
        own.map(|k| Gone {
            token: k.token.clone(),
            place: k.place.clone(),
            kind: k.kind,
            title: k.title.clone(),
            text: cut(&words(below(&k.text, &k.title)), PREVIEW),
            clients: k.clients.clone(),
            at: k.at,
        })
        .collect()
    }
    /// A card by the ID of any place where it is stored.
    pub fn card(&self, id: &str) -> Option<usize> {
        self.named.get(&number(id)).copied()
    }
    /// The first of the places where it is stored has the text.
    pub fn first(&self, card: &Card) -> &Item {
        &self.items[card.items[0]]
    }
    pub fn text(&self, card: &Card) -> Cow<'_, str> {
        self.said(self.first(card))
    }
    pub fn seen(&self, card: &Card) -> String {
        seen(card, &self.text(card))
    }
    /// The words that a search finds it by, too. None when there is no place for them.
    pub fn search_of(&self, card: &Card) -> Option<Str> {
        let all = || card.items.iter().filter_map(|i| self.items[*i].search.as_ref());
        all().find(|words| !words.is_empty()).or_else(|| all().next()).cloned()
    }
    pub fn full(&self, id: &str) -> Option<Full> {
        if let Some((how, path)) = self.whole(id) {
            let text = self.whole_text(&path).unwrap_or_default().to_owned();
            let list = self.lists().find(|(_, p)| how == How::Index && *p == path);
            return Some(Full {
                card: None,
                place: None,
                ways: BTreeMap::new(),
                file: Some(shown(&path)),
                start: list.and_then(|(client, path)| self.start_of(client, &path)),
                whole: None,
                seen: hash(&[&text]),
                text,
                search: None,
                copies: vec![],
                links: vec![],
                back: vec![],
                missing: vec![],
                session: None,
            });
        }
        let c = self.card(id)?;
        let card = &self.cards[c];
        let near = |all: &[usize]| {
            let one = |i: &usize| {
                let c = &self.cards[*i];
                let name = c.items.first().map(|i| self.items[*i].name.clone()).unwrap_or_default();
                Near { id: c.id.clone(), name, title: c.title.clone(), kind: c.kind }
            };
            all.iter().map(one).collect()
        };
        let items: Vec<&Item> = card.items.iter().map(|i| &self.items[*i]).collect();
        let copy = |i: &&Item| Copy {
            how: i.how,
            clients: i.clients.clone(),
            file: shown(&i.path),
            at: i.at,
            waits: i.waits,
        };
        let session = items
            .iter()
            .find_map(|i| Some((i.writer().unwrap_or(i.clients[0]), i.session.clone()?)));
        let place = self.place(&card.place);
        let text = self.text(card).into_owned();
        Some(Full {
            place: place.cloned(),
            ways: place.map(|p| self.ways(p)).unwrap_or_default(),
            file: None,
            start: None,
            whole: items.iter().find(|i| i.in_list()).map(|i| id_of(How::Index, &i.path, "")),
            seen: seen(card, &text),
            text,
            search: self.search_of(card),
            copies: items.iter().map(copy).collect(),
            links: near(&self.links[c]),
            back: near(&self.back[c]),
            missing: self.missing[c].clone(),
            session,
            card: Some(card.clone()),
        })
    }
    /// The memories with all of these words, and when they are only a few, others that come close.
    pub fn find(&self, text: &str, count: usize, place: Option<&str>) -> Hits<'_> {
        let question = Question::new(text, true);
        let found = self.best(&question, place, |_| true);
        let all = || found.iter().filter(|f| f.all);
        let total = all().count();
        let near = search::strong(&found).filter(|f| !f.all).take(CLOSE.saturating_sub(total));
        let shown: Vec<&search::Found> = all().chain(near).take(count).collect();
        let cards: Vec<&Card> = shown.iter().map(|f| &self.cards[f.at]).collect();
        let parts = self.parts(&cards, &question);
        let hit = |(f, part): (&search::Found, String)| {
            let card = &self.cards[f.at];
            let (marks, part_marks) = (question.marks(&card.title), question.marks(&part));
            Hit { card, part, marks, part_marks, near: !f.all }
        };
        Hits { total, list: shown.into_iter().zip(parts).map(hit).collect() }
    }
    /// For each of these cards, the part of its text that has the words, or what it says about itself
    /// when more of them are there. That can be older than the text.
    pub fn parts(&self, cards: &[&Card], question: &Question) -> Vec<String> {
        let firsts: Vec<&Item> = cards.iter().map(|card| self.first(card)).collect();
        self.each(&firsts, |i, text| {
            let about = firsts[i].about.as_deref().unwrap_or_default();
            question.part(&[&words(below(text, &cards[i].title)), about])
        })
    }
}
/// Names the version of a memory that somebody has seen.
pub(crate) fn seen(card: &Card, text: &str) -> String {
    hash(&[card.kind.name(), &card.title, text])
}
/// Where a project keeps the notes that its clients share when none of them keeps any itself.
pub(crate) fn shared_dir(at: &Where, p: &Project) -> Option<PathBuf> {
    let fine = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
    let named = !p.id.is_empty() && p.id.bytes().all(fine);
    named.then(|| at.kept.join("projects").join(&p.id))
}
fn shared_notes(at: &Where, p: &Project) -> Option<Notes> {
    let dir = shared_dir(at, p).filter(|dir| p.share && dir.is_dir())?;
    // The first search makes the folder for its index. That is no news.
    let files = Some(project_notes(&dir)).filter(|files| !files.is_empty())?;
    Some(Notes { files: files.into(), dir, place: p.id.clone(), by: None })
}
