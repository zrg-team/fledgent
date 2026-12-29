//! Everything that is remembered on this computer, in memory, so that a question is quick.
use crate::{
    block, claude, codex,
    files::{shown, Files, Stamp},
    folder::{Folders, Found},
    index,
    kept::{self, Kept},
    model::{
        Card, Client, Copy, Full, Gone, Hit, Hits, Home, How, Item, Keeper, Near, Page, Place,
        Reach, Start, Way, WayTo, Where, Whole, CLIENTS,
    },
    now,
    text::{alike, below, cut, folder_name, hash, lead, plain, same, words},
};
use fledgent_scan::places::{Places, Repo};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// The place for everything that counts in all projects.
pub const ALL: &str = "all";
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
#[derive(Default)]
pub struct Index {
    pub at: Where,
    read: Option<Instant>,
    changes: u64,
    pub files: Files,
    seen: Option<Seen>,
    folders: Folders,
    pub rev: String,
    pub items: Vec<Item>,
    pub cards: Vec<Card>,
    /// The cards that a card names.
    links: Vec<Vec<usize>>,
    back: Vec<Vec<usize>>,
    missing: Vec<Vec<String>>,
    pub places: Vec<Place>,
    /// The folder with the notes of Claude Code, for each place that has one.
    pub notes: HashMap<String, PathBuf>,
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
    /// The file that OpenCode reads in all projects, and whether Claude Code reads it too.
    pub fn guide(&self) -> (PathBuf, bool) {
        let own = self.at.opencode.join("AGENTS.md");
        // Without an AGENTS.md, OpenCode reads the CLAUDE.md. A new one would hide it.
        match &self.at.opencode_claude {
            Some(other) if !self.files.has(&own) && !self.files.text(other).trim().is_empty() => {
                (other.clone(), true)
            }
            _ => (own, false),
        }
    }
    fn look(&mut self) {
        let at = self.at.clone();
        self.folders.look(&at);
        let folders = claude::notes(&at);
        // Which place each folder of notes belongs to. A repo can hold several projects.
        let mut repos: Vec<Repo> =
            at.projects.iter().map(|p| Repo { id: p.id.clone(), root: p.root.clone() }).collect();
        // The deepest folder is asked first, because one project can be inside another.
        repos.sort_by_key(|r| std::cmp::Reverse(r.root.len()));
        let mut finder = Places::new(&repos, &at.neutral, &at.home);
        let mut places: BTreeMap<String, Place> = BTreeMap::new();
        places.insert(ALL.into(), Place { id: ALL.into(), there: true, ..Default::default() });
        for p in &at.projects {
            let there = Path::new(&p.root).is_dir();
            let name = base(&p.root);
            let (id, agent, folder) = (p.id.clone(), Some(p.id.clone()), Some(p.root.clone()));
            places.insert(
                p.id.clone(),
                Place { id, agent, folder, name, there, ..Default::default() },
            );
        }
        let mut paths: Vec<(PathBuf, Stamp)> = codex::paths(&at);
        let rules = claude::rules(&at);
        let mut own: Vec<(PathBuf, Vec<(PathBuf, Stamp)>, String, Option<String>)> = Vec::new();
        self.notes.clear();
        for n in &folders {
            let list = crate::files::markdown(&n.dir, true, 2);
            let ids = self.owners(&at, &mut finder, &mut places, n);
            for id in ids {
                self.notes.insert(id.clone(), n.dir.clone());
                own.push((n.dir.clone(), list.clone(), id, None));
            }
        }
        if let Some(dir) = &at.claude_dir {
            own.push((dir.clone(), crate::files::markdown(dir, true, 2), ALL.into(), None));
        }
        let mut helpers: Vec<(String, PathBuf, String)> = claude::helpers(&at.claude, true)
            .into_iter()
            .map(|(by, dir)| (by, dir, ALL.to_owned()))
            .collect();
        for p in places.values().filter(|p| p.there) {
            // What is linked in a project can lead anywhere, so it is left out.
            let Some(folder) = &p.folder else { continue };
            let dir = Path::new(folder).join(".claude");
            if dir != at.claude {
                helpers.extend(
                    claude::helpers(&dir, false)
                        .into_iter()
                        .map(|(by, dir)| (by, dir, p.id.clone())),
                );
            }
        }
        for (by, dir, place) in helpers {
            let links = place == ALL;
            own.push((dir.clone(), crate::files::markdown(&dir, links, 2), place, Some(by)));
        }
        paths.extend(rules.iter().cloned());
        paths.extend(own.iter().flat_map(|(_, list, _, _)| list.iter().cloned()));
        paths.push((at.claude.join("CLAUDE.md"), None));
        paths.push((at.opencode.join("AGENTS.md"), None));
        paths.extend(at.opencode_claude.clone().map(|p| (p, None)));
        let seen = Seen {
            stamps: self.files.look(paths.into_iter().collect()),
            own: own.iter().map(|(dir, _, id, by)| (dir.clone(), id.clone(), by.clone())).collect(),
            there: places.values().map(|p| p.there).collect(),
            kept: kept::names(&at.kept),
            times: kept::times(&at.kept),
            hour: now() / 3_600_000,
            at: at.clone(),
        };
        if self.seen.as_ref() == Some(&seen) {
            return;
        }

        let mut items: Vec<Item> = Vec::new();
        for (dir, list, place, by) in &own {
            items.extend(claude::list(&self.files, dir, list, place, by.as_deref()));
        }
        let dir = at.claude.join("rules");
        items.extend(rules.iter().filter_map(|(p, _)| claude::rule(&self.files, p, &dir, ALL)));
        let mut place = |dir: Option<&str>| place_of(&mut finder, &mut places, dir);
        items.extend(codex::list(&at, &self.files, &mut place));
        for (path, clients) in self.shared() {
            let Some(file) = self.files.get(&path) else { continue };
            for e in block::read(&file.text) {
                let mut item = Item::new(How::Entry, Client::Codex, path.clone(), ALL);
                item.clients = clients.clone();
                item.title = e.title.unwrap_or_else(|| lead(&e.text, 90));
                item.at = seen.times.get(&same(&e.text)).copied().unwrap_or(file.at);
                (item.kind, item.text, item.mine) = (e.kind, e.text, true);
                items.push(item);
            }
        }
        for t in at.told.iter().filter(|t| places.contains_key(&t.agent)) {
            let mut item = Item::new(How::Told, Client::Codex, PathBuf::new(), &t.agent);
            item.id = t.id.clone();
            item.clients = t.clients.clone();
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
        self.count(&mut places);
        self.places = places.into_values().collect();
        // Those with news first. The ones without a memory are at the end.
        self.places.sort_by(|a, b| (b.at, &a.name).cmp(&(a.at, &b.name)));
        self.plain.clear();
        let told = serde_json::to_string(&at.told).unwrap_or_default();
        let kept = self.kept.iter().map(|k| k.token.as_str()).collect::<Vec<_>>().join(" ");
        let known: Vec<&str> = self.places.iter().map(|p| p.id.as_str()).collect();
        self.rev = hash(&[
            &format!("{:?}", seen.stamps),
            &told,
            &kept,
            &known.join(" "),
            &format!("{:?}", (at.claude_on, at.codex_on, &at.codex_dir)),
        ]);
        self.seen = Some(seen);
    }
    /// The files for all projects that Fledgent adds memories to, with those who read them.
    fn shared(&self) -> Vec<(PathBuf, Vec<Client>)> {
        let (guide, both) = self.guide();
        let mut all = vec![(codex::guide(&self.at, &self.files), vec![Client::Codex])];
        let mine = self.at.claude.join("CLAUDE.md");
        if both {
            all.push((guide, vec![Client::Claude, Client::OpenCode]));
        } else {
            all.push((guide, vec![Client::OpenCode]));
            all.push((mine, vec![Client::Claude]));
        }
        all
    }
    /// The projects that this folder of notes is about, or else the folder that it is named after.
    fn owners(
        &mut self,
        at: &Where,
        finder: &mut Places,
        places: &mut BTreeMap<String, Place>,
        n: &claude::Notes,
    ) -> Vec<String> {
        let fits = |path: &str| alike(&folder_name(path), &n.name);
        let own: Vec<String> = at
            .projects
            .iter()
            .filter(|p| fits(&p.base) || fits(&p.root))
            .map(|p| p.id.clone())
            .collect();
        if !own.is_empty() {
            return own;
        }
        let Some(dir) = n.dir.parent() else { return vec![] };
        match self.folders.of(dir, &n.name) {
            Found::Path(folder) => vec![place_of(finder, places, Some(&folder))],
            found => {
                let id = hash(&["name", &n.name.to_lowercase()]);
                let (near, name) = match found {
                    Found::Rest(near, name) => (Some(near), name),
                    // The drive is not there. The name of the notes is all there is to show.
                    _ => match n.name.as_bytes() {
                        [_, b'-', b'-', ..] => (None, n.name[3..].to_owned()),
                        _ => (None, n.name.trim_start_matches('-').to_owned()),
                    },
                };
                let place = Place { id: id.clone(), near, name, ..Default::default() };
                places.insert(id.clone(), place);
                vec![id]
            }
        }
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
            clients: CLIENTS.into_iter().map(|c| self.keeper(c)).collect(),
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
        let at = &self.at;
        let (dir, on) = match client {
            Client::Claude => (at.claude.join("projects"), at.claude_on),
            Client::Codex => (at.codex_dir.clone(), at.codex_on),
            Client::OpenCode => (self.guide().0, false),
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
            there: match client {
                Client::Claude => !self.notes.is_empty(),
                _ => dir.exists(),
            },
            dir: shown(&dir),
            count: mine.len(),
            places: places.len(),
            bytes: bytes.map(|t| t.text.len() as u64).sum(),
            at: mine.iter().map(|c| c.at).max().unwrap_or(0),
            waits: mine.iter().filter(|c| c.waits).count(),
        }
    }
    pub fn ways(&self, place: &Place) -> BTreeMap<Client, WayTo> {
        let at = &self.at;
        let to = |how: Way, path: &Path| WayTo { how, file: shown(path) };
        let none = || WayTo { how: Way::None, file: String::new() };
        let mut out = BTreeMap::new();
        if place.id == ALL {
            let (guide, both) = self.guide();
            out.insert(Client::Claude, to(Way::Rule, &at.claude.join("rules").join(claude::RULES)));
            out.insert(Client::Codex, to(Way::Entry, &codex::guide(at, &self.files)));
            out.insert(Client::OpenCode, to(if both { Way::Shared } else { Way::Entry }, &guide));
            return out;
        }
        let project = at.projects.iter().find(|p| p.id == place.id);
        let told = || match project {
            Some(_) => WayTo { how: Way::Told, file: String::new() },
            None => none(),
        };
        let on = at.claude_on && at.claude_dir.is_none() && !project.is_some_and(|p| p.off);
        let notes = self.notes_of(place).filter(|_| on);
        out.insert(Client::Claude, notes.map_or_else(told, |dir| to(Way::Note, &dir)));
        let later = at.codex_on && place.folder.is_some();
        let codex = if later { to(Way::Later, &codex::notes_dir(at)) } else { told() };
        out.insert(Client::Codex, codex);
        out.insert(Client::OpenCode, told());
        out
    }
    /// The folder for the notes of Claude Code about this place, also when it has none yet.
    pub fn notes_of(&self, place: &Place) -> Option<PathBuf> {
        self.notes.get(&place.id).cloned().or_else(|| {
            let project = self.at.projects.iter().find(|p| p.id == place.id);
            claude::dir_of(&self.at, project.map(|p| &p.base).or(place.folder.as_ref())?)
        })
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
        self.guides().into_iter().map(whole).collect()
    }
    fn guides(&self) -> Vec<(PathBuf, Vec<Client>)> {
        let (guide, both) = self.guide();
        let mine = self.at.claude.join("CLAUDE.md");
        let one = both && guide == mine;
        let mut all = vec![(mine, vec![Client::Claude])];
        all.push((codex::guide(&self.at, &self.files), vec![Client::Codex]));
        if one {
            all[0].1.push(Client::OpenCode);
        } else {
            all.push((guide, vec![Client::OpenCode]));
        }
        all
    }
    /// The list of notes that a session in this place starts with.
    fn start(&self, id: &str) -> Option<Start> {
        let dir = if id == ALL { self.at.claude_dir.as_ref() } else { self.notes.get(id) }?;
        self.start_of(&dir.join("MEMORY.md"))
    }
    fn start_of(&self, path: &Path) -> Option<Start> {
        let text = &self.files.get(path)?.text;
        Some(Start {
            id: id_of(How::Index, path, ""),
            file: shown(path),
            lines: text.lines().count(),
            bytes: text.len(),
            max_lines: index::LINES,
            max_bytes: index::BYTES,
        })
    }
    /// A file that is shown and changed as a whole.
    pub fn whole(&self, id: &str) -> Option<(How, PathBuf)> {
        let guides = self.guides().into_iter().map(|(path, _)| (How::File, path));
        let dirs = self.notes.values().chain(&self.at.claude_dir);
        let heads = dirs.map(|d| d.join("MEMORY.md"));
        // Sub-agents have lists of their own.
        let more = self.items.iter().filter(|i| i.in_list()).map(|i| i.path.clone());
        let lists = heads.chain(more).map(|path| (How::Index, path));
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
            return Some(Full {
                card: None,
                place: None,
                ways: BTreeMap::new(),
                file: Some(shown(&path)),
                start: if how == How::Index { self.start_of(&path) } else { None },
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
        let session = items.iter().find_map(|i| Some((i.clients[0], i.session.clone()?)));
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
/// The place of a folder. A folder that has none yet gets one.
fn place_of(
    finder: &mut Places,
    places: &mut BTreeMap<String, Place>,
    dir: Option<&str>,
) -> String {
    let (agent, folder) = finder.of(dir);
    if let Some(agent) = agent {
        return agent;
    }
    let Some(folder) = folder else { return ALL.into() };
    let plain = if cfg!(windows) { folder.to_lowercase() } else { folder.clone() };
    let id = hash(&["folder", plain.trim_end_matches(['/', '\\'])]);
    if !places.contains_key(&id) {
        let (name, there) = (base(&folder), Path::new(&folder).is_dir());
        let place =
            Place { id: id.clone(), folder: Some(folder), name, there, ..Default::default() };
        places.insert(id.clone(), place);
    }
    id
}
fn base(path: &str) -> String {
    fledgent_scan::text::base(path).to_owned()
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
