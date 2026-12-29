//! Everything that is remembered on this computer, in memory, so that a question is quick.
use crate::{
    block,
    clients::{lender, own, Found, Looks, Notes},
    files::{markdown, shown, Files},
    index,
    kept::{self, Kept},
    model::{
        Card, Copy, Full, Gone, Hit, Hits, Home, How, Item, Keeper, Near, Page, Place, Project,
        Reach, Start, Way, WayTo, Where, Whole,
    },
    notes, now,
    places::{repos, Map, ALL},
    text::{alike, below, cut, hash, lead, plain, same, words},
};
use fledgent_clients::Client;
use serde_json::json;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// A page asks for several things at once. One look at the disk answers all of them.
const FRESH: Duration = Duration::from_millis(1500);
const WEEK: i64 = 7 * 86_400_000;
/// So many are in the small picture of a project.
const DOTS: usize = 40;
const LATEST: usize = 6;
/// So much of a text is shown in a list.
const PREVIEW: usize = 260;

/// Everything that a look finds on the disk before it reads what the files say. When all of it is as
/// it was, the memories are too.
#[derive(PartialEq)]
struct Seen {
    at: Where,
    stamps: Vec<(PathBuf, u64, i64)>,
    /// Folders with notes, the place of each, and the sub-agent that keeps them.
    own: Vec<(PathBuf, String, Option<String>)>,
    there: Vec<bool>,
    kept: Vec<String>,
    times: HashMap<String, i64>,
    /// "New this week" moves on, even when nobody writes anything.
    hour: i64,
}
/// A folder with the notes of a client about one place.
pub struct Folder {
    pub client: Client,
    pub place: String,
    pub dir: PathBuf,
}
#[derive(Default)]
pub struct Index {
    pub at: Where,
    read: Option<Instant>,
    changes: u64,
    pub files: Files,
    seen: Option<Seen>,
    looks: Looks,
    pub rev: String,
    pub items: Vec<Item>,
    pub cards: Vec<Card>,
    /// The cards that a card names.
    links: Vec<Vec<usize>>,
    back: Vec<Vec<usize>>,
    missing: Vec<Vec<String>>,
    pub places: Vec<Place>,
    notes: Vec<Folder>,
    pub kept: Vec<Kept>,
    /// What a search looks through, for each card. Made for the first one.
    plain: Vec<(String, String)>,
}
/// Names a stored memory. A request never holds a path.
pub fn id_of(how: How, path: &Path, text: &str) -> String {
    let text = if how == How::Entry || how == How::Profile { same(text) } else { String::new() };
    let title = if how == How::Handbook { text.clone() } else { String::new() };
    hash(&[&format!("{how:?}"), &path.to_string_lossy(), &text, &title])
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
    pub fn read(&mut self, at: &Where) {
        if self.at == *at && self.read.is_some_and(|t| t.elapsed() < FRESH) {
            return;
        }
        self.at = at.clone();
        self.look();
        self.read = Some(Instant::now());
    }
    fn look(&mut self) {
        let at = self.at.clone();
        let repos = repos(&at);
        let mut places = Map::new(&at, &repos);
        let looks = Client::ALL.iter().zip(&mut self.looks.0);
        let found: Vec<(Client, Found)> =
            looks.map(|(client, look)| (*client, look.find(&at, &mut places))).collect();
        // What the clients of a project share when none of them keeps notes about it itself.
        let shared: Vec<Notes> = at.projects.iter().filter_map(|p| shared_notes(&at, p)).collect();
        let notes = || found.iter().flat_map(|(client, f)| f.notes.iter().map(|n| (*client, n)));
        let all = || notes().map(|(_, n)| n).chain(&shared);
        let files = found.iter().flat_map(|(_, f)| &f.files);
        let files = files.chain(all().flat_map(|n| &n.files));
        let seen = Seen {
            stamps: self.files.look(files.cloned().collect()),
            own: all().map(|n| (n.dir.clone(), n.place.clone(), n.by.clone())).collect(),
            there: places.all.values().map(|p| p.there).collect(),
            kept: kept::names(&at.kept),
            times: kept::times(&at.kept),
            hour: now() / 3_600_000,
            at: at.clone(),
        };
        if self.seen.as_ref() == Some(&seen) {
            return;
        }

        let own = notes().filter(|(_, n)| n.by.is_none());
        self.notes = own
            .map(|(client, n)| Folder { client, place: n.place.clone(), dir: n.dir.clone() })
            .collect();
        let mut items: Vec<Item> = Vec::new();
        for ((client, found), look) in found.iter().zip(&self.looks.0) {
            items.extend(found.notes.iter().flat_map(|n| notes::list(&self.files, *client, n)));
            items.extend(look.list(&at, found, &self.files, &mut places));
        }
        for item in items.iter_mut().filter(|i| i.how == How::Note) {
            item.from = item.from.or(item.clients.first().copied());
        }
        items.extend(shared.iter().flat_map(|n| notes::list(&self.files, Client::ALL[0], n)));
        let project = |id: &String| at.projects.iter().any(|p| p.share && p.id == *id);
        for item in items.iter_mut().filter(|i| i.how == How::Note && i.places.iter().any(project))
        {
            item.clients = Client::ALL.to_vec();
        }
        for (path, clients) in self.entries() {
            let Some(file) = self.files.get(&path) else { continue };
            for e in block::read(&file.text) {
                let mut item = Item::new(How::Entry, &clients, path.clone(), ALL);
                item.title = e.title.unwrap_or_else(|| lead(&e.text, 90));
                item.at = seen.times.get(&same(&e.text)).copied().unwrap_or(file.at);
                (item.kind, item.text, item.mine) = (e.kind, e.text, true);
                items.push(item);
            }
        }
        for t in at.told.iter().filter(|t| places.all.contains_key(&t.agent)) {
            let mut item = Item::new(How::Told, &t.clients, PathBuf::new(), &t.agent);
            item.id = t.id.clone();
            item.title = t.title.clone().unwrap_or_else(|| lead(&t.text, 90));
            (item.kind, item.text, item.at, item.mine) = (t.kind, t.text.clone(), t.at, true);
            items.push(item);
        }
        for i in &mut items {
            // Only a file of its own says what it is about. A title that only repeats the start of the
            // text is made again from another one.
            if !matches!(i.how, How::Note | How::Helper | How::Rule) {
                i.head.title = Some(i.title.clone()).filter(|t| *t != lead(&i.text, 90));
            }
        }
        for i in items.iter_mut().filter(|i| i.id.is_empty()) {
            let text = if i.how == How::Handbook { &i.title } else { &i.text };
            i.id = id_of(i.how, &i.path, text);
        }
        self.items = items;
        self.kept = kept::list(&at.kept);
        self.join();
        self.count(&mut places.all);
        self.places = places.all.into_values().collect();
        // Those with news first. The ones without a memory are at the end.
        self.places.sort_by(|a, b| (b.at, &a.name).cmp(&(a.at, &b.name)));
        self.plain.clear();
        let told = serde_json::to_string(&at.told).unwrap_or_default();
        let kept = self.kept.iter().map(|k| k.token.as_str()).collect::<Vec<_>>().join(" ");
        let known: Vec<&str> = self.places.iter().map(|p| p.id.as_str()).collect();
        let set: Vec<_> = at.projects.iter().map(|p| &p.own).collect();
        self.rev = hash(&[
            &format!("{:?}", seen.stamps),
            &told,
            &kept,
            &known.join(" "),
            &json!([at.clients, set]).to_string(),
        ]);
        self.seen = Some(seen);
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
        let mut found: HashMap<(String, String), usize> = HashMap::new();
        let mut order: Vec<usize> = (0..self.items.len()).collect();
        order.sort_by_key(|i| (self.items[*i].how, *i));
        self.cards.clear();
        for i in order {
            let item = &self.items[i];
            for place in &item.places {
                let key = (place.clone(), same(&item.text));
                if let Some(card) = found.get(&key).map(|c| &mut self.cards[*c]) {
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
                found.insert(key, self.cards.len());
                let text =
                    item.about.clone().unwrap_or_else(|| words(below(&item.text, &item.title)));
                self.cards.push(Card {
                    id: item.id.clone(),
                    place: place.clone(),
                    kind: item.kind,
                    title: item.title.clone(),
                    text: cut(&text, PREVIEW),
                    at: item.at,
                    clients: item.clients.clone(),
                    hows: vec![item.how],
                    edits: item.edits(),
                    reach: None,
                    paths: item.paths.clone(),
                    by: item.by.clone(),
                    mine: item.mine,
                    waits: item.waits,
                    items: vec![i],
                    head: item.head.clone(),
                    mark: String::new(),
                });
            }
        }
        for c in &mut self.cards {
            c.clients.sort_unstable();
            c.clients.dedup();
            c.hows.sort_unstable();
            c.hows.dedup();
            let text = c.items.first().map_or("", |i| &self.items[*i].text);
            let part = |t: &Option<String>| t.clone().unwrap_or_default();
            let (line, about) = (part(&c.head.line), part(&c.head.about));
            c.mark = hash(&[c.kind.name(), &c.title, text, &line, &about]);
        }
        self.cards.sort_by(|a, b| (b.at, &a.id).cmp(&(a.at, &b.id)));
        self.connect();
    }
    /// Which notes name each other, and how a session gets to them.
    fn connect(&mut self) {
        let n = self.cards.len();
        (self.links, self.back) = (vec![vec![]; n], vec![vec![]; n]);
        self.missing = vec![vec![]; n];
        // Notes only know those in their own folder.
        let mut named: HashMap<(&Path, String), Vec<usize>> = HashMap::new();
        let dir_of = |i: &Item| i.dir().map(Path::to_owned);
        let dirs: Vec<Option<PathBuf>> = self
            .cards
            .iter()
            .map(|c| c.items.iter().find_map(|i| dir_of(&self.items[*i])))
            .collect();
        for (c, card) in self.cards.iter().enumerate() {
            let Some(dir) = &dirs[c] else { continue };
            for i in card.items.iter().map(|i| &self.items[*i]).filter(|i| dir_of(i).is_some()) {
                named.entry((dir, i.name.to_lowercase())).or_default().push(c);
            }
        }
        let mut heads: HashMap<&Path, Vec<index::Pointer>> = HashMap::new();
        for (c, card) in self.cards.iter().enumerate() {
            let Some(dir) = dirs[c].as_deref() else { continue };
            heads
                .entry(dir)
                .or_insert_with(|| index::pointers(self.files.text(&dir.join("MEMORY.md"))));
            let Some(item) =
                card.items.iter().map(|i| &self.items[*i]).find(|i| dir_of(i).is_some())
            else {
                continue;
            };
            if item.name == "MEMORY" {
                continue;
            }
            for (name, _) in index::names(&item.text) {
                let to = named.get(&(dir, name.to_lowercase()));
                let to =
                    to.and_then(|all| all.iter().find(|t| self.cards[**t].place == card.place));
                match to {
                    Some(t) if *t != c && !self.links[c].contains(t) => {
                        self.links[c].push(*t);
                        self.back[*t].push(c);
                    }
                    None if !self.missing[c].contains(&name) => self.missing[c].push(name),
                    _ => {}
                }
            }
        }
        let mut reach: Vec<Option<Reach>> = vec![None; n];
        for (c, card) in self.cards.iter().enumerate() {
            let Some(pointers) = dirs[c].as_deref().and_then(|d| heads.get(d)) else { continue };
            let mut own =
                card.items.iter().map(|i| &self.items[*i]).filter(|i| dir_of(i).is_some());
            let names: Vec<String> = own.by_ref().map(|i| i.name.clone()).collect();
            let mine: Vec<&index::Pointer> =
                pointers.iter().filter(|p| names.iter().any(|n| alike(n, &p.name))).collect();
            let start = mine.iter().any(|p| p.read) || names.iter().any(|n| n == "MEMORY");
            reach[c] = Some(match (start, mine.is_empty() && self.back[c].is_empty()) {
                (true, _) => Reach::Start,
                (_, false) => Reach::Linked,
                _ => Reach::Lost,
            });
        }
        for (card, reach) in self.cards.iter_mut().zip(reach) {
            card.reach = reach;
        }
    }
    fn count(&self, places: &mut BTreeMap<String, Place>) {
        let since = now() - WEEK;
        let mut of: HashMap<&str, Vec<usize>> = HashMap::new();
        for (c, card) in self.cards.iter().enumerate() {
            of.entry(&card.place).or_default().push(c);
            let Some(p) = places.get_mut(&card.place) else { continue };
            p.count += 1;
            p.at = p.at.max(card.at);
            p.week += usize::from(card.at > since);
            *p.kinds.entry(card.kind).or_default() += 1;
            for client in &card.clients {
                *p.clients.entry(*client).or_default() += 1;
            }
        }
        for (id, mut cards) in of {
            let Some(p) = places.get_mut(id) else { continue };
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
        let mut paths = HashSet::new();
        let own = self.items.iter().filter(|i| i.clients.contains(&client));
        let bytes = own.filter(|i| paths.insert(&i.path)).filter_map(|i| self.files.get(&i.path));
        Keeper {
            client,
            on,
            there,
            dir: shown(&dir),
            count: mine.len(),
            places: places.len(),
            bytes: bytes.map(|t| t.text.len() as u64).sum(),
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
        let text = &self.files.get(path)?.text;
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
        let own = self.cards.iter().position(|c| c.id == id);
        own.or_else(|| {
            self.cards.iter().position(|c| c.items.iter().any(|i| self.items[*i].id == id))
        })
    }
    pub fn text(&self, card: &Card) -> &str {
        card.items.first().map_or("", |i| &self.items[*i].text)
    }
    pub fn seen(&self, card: &Card) -> String {
        hash(&[card.kind.name(), &card.title, self.text(card)])
    }
    pub fn full(&self, id: &str) -> Option<Full> {
        if let Some((how, path)) = self.whole(id) {
            let text = self.files.text(&path).to_owned();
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
        Some(Full {
            place: place.cloned(),
            ways: place.map(|p| self.ways(p)).unwrap_or_default(),
            file: None,
            start: None,
            whole: items.iter().find(|i| i.in_list()).map(|i| id_of(How::Index, &i.path, "")),
            text: self.text(card).to_owned(),
            seen: self.seen(card),
            copies: items.iter().map(copy).collect(),
            links: near(&self.links[c]),
            back: near(&self.back[c]),
            missing: self.missing[c].clone(),
            session,
            card: Some(card.clone()),
        })
    }
    pub fn find(&mut self, text: &str, count: usize, place: Option<&str>) -> Hits<'_> {
        if self.plain.len() != self.cards.len() {
            let own = |c: &Card| {
                let all = c.items.iter().map(|i| &self.items[*i]);
                let more = all
                    .flat_map(|i| [i.name.replace('-', " "), i.about.clone().unwrap_or_default()]);
                let more = more.collect::<Vec<_>>().join("\n");
                (plain(&c.title), plain(&format!("{more}\n{}", words(self.text(c)))))
            };
            self.plain = self.cards.iter().map(own).collect();
        }
        let text = plain(text);
        let wanted: Vec<&str> = text.split_whitespace().collect();
        let mut found: Vec<(usize, usize)> = Vec::new();
        for (c, (title, body)) in self.plain.iter().enumerate() {
            if place.is_some_and(|p| self.cards[c].place != p) {
                continue;
            }
            let one = |w: &&str| match (title.contains(w), body.contains(w)) {
                (true, _) => 3,
                (_, true) => 1,
                _ => 0,
            };
            let points: Vec<usize> = wanted.iter().map(one).collect();
            if points.iter().all(|p| *p > 0) {
                // All words side by side say more than each of them somewhere.
                let whole =
                    usize::from(title.contains(&*text)) * 3 + usize::from(body.contains(&*text));
                found.push((points.iter().sum::<usize>() + whole, c));
            }
        }
        // The cards are sorted by time already, so equal ones keep the newest first.
        found.sort_by_key(|(points, _)| std::cmp::Reverse(*points));
        let hit = |(_, c): &(usize, usize)| {
            let card = &self.cards[*c];
            Hit { card, part: around(&words(below(self.text(card), &card.title)), &wanted) }
        };
        Hits { total: found.len(), list: found.iter().take(count).map(hit).collect() }
    }
}
/// Where a project keeps the notes that its clients share when none of them keeps any itself.
fn shared_dir(at: &Where, p: &Project) -> Option<PathBuf> {
    let fine = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
    let named = !p.id.is_empty() && p.id.bytes().all(fine);
    named.then(|| at.kept.join("projects").join(&p.id))
}
fn shared_notes(at: &Where, p: &Project) -> Option<Notes> {
    let dir = shared_dir(at, p).filter(|dir| p.share && dir.is_dir())?;
    Some(Notes { files: markdown(&dir, false, 2), dir, place: p.id.clone(), by: None })
}
/// The part of a text around the first of these words.
fn around(text: &str, wanted: &[&str]) -> String {
    // The letters without accents, each with its place in the text.
    let mut letters = String::new();
    let mut from = Vec::new();
    for (i, c) in text.char_indices() {
        let own = plain(c.encode_utf8(&mut [0; 4]));
        from.extend(std::iter::repeat_n(i, own.len()));
        letters += &own;
    }
    let first = wanted.iter().filter_map(|w| letters.find(w)).min().unwrap_or(0);
    let at = from.get(first).copied().unwrap_or(0);
    let before = text[..at].chars().count();
    if before < 80 {
        return cut(text, PREVIEW);
    }
    // Starts with a whole word a little before it.
    let start = text[..at].char_indices().rev().nth(50).map_or(0, |(i, _)| i);
    let start = text[start..at].find(' ').map_or(start, |i| start + i + 1);
    "…".to_owned() + &cut(&text[start..], PREVIEW)
}
