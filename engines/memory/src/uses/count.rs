//! Turns what sessions did into numbers for each memory, and finds those that are used together.
use super::{circles::circles, paths, Act, Touch, Uses};
use crate::{
    model::{How, Item},
    places::{repos, Map, ALL},
    state::Index,
    text::{hash, slug},
};
use fledgent_clients::Client;
use serde::Serialize;
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    time::UNIX_EPOCH,
};

/// A call that opens more than these has looked through the folder. It says nothing about one of them.
const BROAD: usize = 30;
/// A memory is tied to so many others at most, the strongest first.
const TIES: usize = 4;
/// What was only once used together can be chance.
const SHARED: usize = 2;
/// Memories from the same session belong together half as much as those from the same call.
const SESSION: f64 = 0.5;
/// In a young project all sessions open the same few memories. As long as there are not many more
/// sessions than this, that is not taken for chance.
const UNSURE: f64 = 10.0;
/// So many of the newest calls are told one by one.
const MOMENTS: usize = 4000;

/// What is known about the use of one memory.
#[derive(Serialize, Debug)]
pub struct Used {
    /// The ID of its card.
    pub id: String,
    /// Other notes name it so. None for one that nobody can link to.
    pub name: Option<String>,
    /// How many calls have opened it, and in how many sessions.
    pub reads: usize,
    pub sessions: usize,
    /// How many calls have changed it after it was there.
    pub writes: usize,
    /// When it was opened and changed for the last time.
    pub at: Option<i64>,
    pub changed: Option<i64>,
    /// When a session wrote it, if that is known.
    pub born: Option<i64>,
    /// From 0 to 1, the one that is used most.
    pub weight: f64,
    /// Those with the same number are used together.
    pub circle: Option<usize>,
    /// How many calls of each client have opened it.
    pub clients: BTreeMap<Client, usize>,
}
/// Two memories that are used together: their places in the list, from 0 to 1 how much they belong
/// together, and how many sessions have used both.
type Tie = (usize, usize, f64, usize);
/// A call: when, and what it has opened and changed.
type Moment = (i64, Vec<usize>, Vec<usize>);

#[derive(Serialize, Debug)]
pub struct Counted {
    pub rev: String,
    /// How much of the logs is read by now, in percent. None when it is all of them.
    pub reading: Option<u8>,
    /// The first time that is known.
    pub since: Option<i64>,
    pub sessions: usize,
    /// Every memory that a session has opened or changed.
    pub list: Vec<Used>,
    pub ties: Vec<Tie>,
    pub moments: Vec<Moment>,
}

/// Finds the card that a command meant.
struct Finder<'a> {
    index: &'a Index,
    map: Map<'a>,
    paths: HashMap<String, usize>,
    /// The notes in each folder, for a `*`.
    folders: HashMap<String, Vec<(String, usize)>>,
    /// By the place and the name or the title.
    names: HashMap<(String, String), usize>,
    /// By the name alone. None when several have it.
    only: HashMap<String, Option<usize>>,
    /// Since when a file is there.
    born: HashMap<usize, i64>,
}
impl<'a> Finder<'a> {
    fn new(index: &'a Index, map: Map<'a>) -> Self {
        let mut own = Finder {
            index,
            map,
            paths: HashMap::new(),
            folders: HashMap::new(),
            names: HashMap::new(),
            only: HashMap::new(),
            born: HashMap::new(),
        };
        for (c, card) in index.cards.iter().enumerate() {
            for item in card.items.iter().map(|i| &index.items[*i]) {
                let path = paths::key(&item.path.to_string_lossy());
                if !paths::is_note(&path) || matches!(item.how, How::Index | How::File) {
                    continue;
                }
                own.add(c, item, path);
            }
        }
        own
    }
    fn add(&mut self, c: usize, item: &Item, path: String) {
        if let Some((folder, _)) = path.rsplit_once('/') {
            self.folders.entry(folder.to_owned()).or_default().push((path.clone(), c));
        }
        let own = if item.member.is_some() { "own/" } else { "" };
        let name = own.to_owned() + &path_slug(&item.name);
        let file = own.to_owned() + &slug(paths::last(&path).trim_end_matches(".md"));
        let title = own.to_owned() + &slug(&item.title);
        for name in [name, file, title] {
            let only = self.only.entry(name.clone()).or_insert(Some(c));
            *only = only.filter(|old| *old == c);
            for place in &item.places {
                self.names.entry((place.clone(), name.clone())).or_insert(c);
            }
        }
        self.paths.entry(path).or_insert(c);
    }
    fn by_name(&mut self, name: &str, dir: &str) -> Option<usize> {
        let place = self.map.of(Some(dir).filter(|d| !d.is_empty()));
        let of = |place: &str| self.names.get(&(place.to_owned(), name.to_owned())).copied();
        // A copy of the project is another folder, but its notes are still the same.
        of(&place).or_else(|| of(ALL)).or_else(|| self.only.get(name).copied().flatten())
    }
    fn there(&mut self, card: usize, at: i64) -> bool {
        let index = self.index;
        let born = *self.born.entry(card).or_insert_with(|| {
            let made =
                fs::metadata(&index.first(&index.cards[card]).path).and_then(|m| m.created());
            let since = made.ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
            since.map_or(0, |d| d.as_millis() as i64)
        });
        born <= at
    }
    fn cards(&mut self, touch: &Touch) -> Vec<usize> {
        if let Some(name) = touch.what.strip_prefix('=') {
            let (own, rest) = name.strip_prefix("own/").map_or(("", name), |rest| ("own/", rest));
            let name = own.to_owned() + &path_slug(rest);
            return self.by_name(&name, &touch.dir).into_iter().collect();
        }
        let path = paths::key(&touch.what);
        if let Some(card) = self.paths.get(&path) {
            return vec![*card];
        }
        let Some((folder, name)) = path.rsplit_once('/') else { return vec![] };
        if name.contains('*') {
            let all = self.folders.get(folder).into_iter().flatten();
            let all: Vec<usize> = all.filter(|(p, _)| paths::fits(&path, p)).map(|x| x.1).collect();
            return all.into_iter().filter(|c| self.there(*c, touch.at)).collect();
        }
        // Since then it has moved, for example into the notes that all clients share.
        self.by_name(&slug(name.trim_end_matches(".md")), &touch.dir).into_iter().collect()
    }
}
/// The same for every part of a name with folders in it.
fn path_slug(name: &str) -> String {
    name.split(['/', '\\']).map(slug).collect::<Vec<_>>().join("/")
}

#[derive(Default)]
struct Sum {
    reads: usize,
    writes: usize,
    sessions: HashSet<usize>,
    at: Option<i64>,
    changed: Option<i64>,
    born: Option<i64>,
    clients: BTreeMap<Client, usize>,
    /// The sessions that have changed it. They know what it says.
    wrote: HashSet<usize>,
}
/// A set of memories counts less for each pair in it, the more there are.
fn share(n: usize) -> f64 {
    1.0 / (n as f64 + std::f64::consts::E - 2.0).ln()
}
/// A session, with the memories of each of its calls.
#[derive(Default)]
struct Visit {
    all: BTreeSet<usize>,
    calls: Vec<BTreeSet<usize>>,
}
impl Visit {
    /// How much each pair belongs together here.
    fn pairs(&self) -> HashMap<(usize, usize), f64> {
        let mut out = HashMap::new();
        let mut add = |set: &BTreeSet<usize>, much: f64| {
            let list: Vec<usize> = set.iter().copied().collect();
            for (n, a) in list.iter().enumerate() {
                for b in &list[n + 1..] {
                    let own: &mut f64 = out.entry((*a, *b)).or_default();
                    *own = own.max(much);
                }
            }
        };
        if self.all.len() <= BROAD * 2 {
            add(&self.all, SESSION * share(self.all.len().max(2)));
        }
        for call in self.calls.iter().filter(|c| c.len() > 1) {
            add(call, share(call.len()));
        }
        out
    }
}

impl Index {
    /// How the memories of this place are used, or those of all places. None when it is still as `rev`
    /// says.
    pub fn uses(&self, uses: &mut Uses, place: Option<&str>, rev: Option<&str>) -> Option<Counted> {
        let reading = uses.part();
        let now =
            [&self.rev, place.unwrap_or("*"), &uses.version().to_string(), &format!("{reading:?}")];
        let now = hash(&now);
        if rev == Some(&now) {
            return None;
        }
        let touches = uses.all(&self.at.kept);
        let shown = |card: usize| place.is_none_or(|id| self.cards[card].place == id);
        Some(Counted { rev: now, reading, ..self.counted(&touches, shown) })
    }
    fn link_name(&self, card: usize) -> Option<String> {
        let item = self.first(&self.cards[card]);
        (item.how == How::Note && !item.in_list()).then(|| item.name.clone())
    }
    /// `touches` begins with the oldest one.
    pub fn counted(&self, touches: &[Touch], shown: impl Fn(usize) -> bool) -> Counted {
        let repos = repos(&self.at);
        let places = self.places.iter().map(|p| (p.id.clone(), p.clone())).collect();
        let mut finder = Finder::new(self, Map::again(&self.at, &repos, places));
        let mut sessions: HashMap<(Client, &str), usize> = HashMap::new();
        let mut sums: BTreeMap<usize, Sum> = BTreeMap::new();
        let mut visits: BTreeMap<usize, Visit> = BTreeMap::new();
        let mut moments: Vec<(i64, BTreeSet<usize>, BTreeSet<usize>)> = vec![];
        for call in touches.chunk_by(|a, b| a.call == b.call && a.at == b.at) {
            let (mut read, mut wrote) = (BTreeSet::new(), BTreeSet::new());
            for touch in call {
                let cards = finder.cards(touch);
                let all = if touch.act == Act::Write { &mut wrote } else { &mut read };
                all.extend(cards);
            }
            if read.len() > BROAD {
                read.clear();
            }
            read.retain(|c| shown(*c));
            wrote.retain(|c| shown(*c));
            let first = &call[0];
            let next = sessions.len();
            let session = *sessions.entry((first.client, &first.session)).or_insert(next);
            for card in &wrote {
                let sum = sums.entry(*card).or_default();
                if sum.reads + sum.writes == 0 && sum.born.is_none() {
                    sum.born = Some(first.at);
                } else {
                    sum.writes += 1;
                    sum.changed = Some(first.at);
                }
                sum.wrote.insert(session);
            }
            // Whoever has just written a note only looks whether it is right.
            read.retain(|c| !sums.get(c).is_some_and(|sum| sum.wrote.contains(&session)));
            for card in &read {
                let sum = sums.entry(*card).or_default();
                sum.reads += 1;
                sum.at = Some(first.at);
                sum.sessions.insert(session);
                *sum.clients.entry(first.client).or_default() += 1;
            }
            if read.is_empty() && wrote.is_empty() {
                continue;
            }
            let visit = visits.entry(session).or_default();
            visit.all.extend(&read);
            visit.calls.push(read.clone());
            moments.push((first.at, read, wrote));
        }
        let numbers: HashMap<usize, usize> =
            sums.keys().enumerate().map(|(n, c)| (*c, n)).collect();
        let ties = ties(&sums, &visits, &numbers);
        let circles = circles(sums.len(), &ties);
        let much = |sum: &Sum| {
            let again = (sum.reads - sum.sessions.len()) as f64;
            (1.0 + sum.sessions.len() as f64 + 0.25 * (again + sum.writes as f64)).ln()
        };
        let most = sums.values().map(much).fold(f64::MIN_POSITIVE, f64::max);
        let round = |n: f64| (n * 1000.0).round() / 1000.0;
        let list = sums.iter().zip(circles).map(|((card, sum), circle)| Used {
            id: self.cards[*card].id.clone(),
            name: self.link_name(*card),
            reads: sum.reads,
            sessions: sum.sessions.len(),
            writes: sum.writes,
            at: sum.at,
            changed: sum.changed,
            born: sum.born,
            weight: round(much(sum) / most),
            circle,
            clients: sum.clients.clone(),
        });
        let list = list.collect();
        let since = moments.first().map(|m| m.0);
        let late = moments.len().saturating_sub(MOMENTS);
        let own = |all: &BTreeSet<usize>| all.iter().map(|c| numbers[c]).collect();
        Counted {
            rev: String::new(),
            reading: None,
            since,
            sessions: visits.len(),
            list,
            ties: ties.into_iter().map(|(a, b, much, n)| (a, b, round(much), n)).collect(),
            moments: moments[late..].iter().map(|(at, r, w)| (*at, own(r), own(w))).collect(),
        }
    }
}
/// The strongest pairs of each memory. Two that are always opened together, and only then, come close to
/// 1. What nearly every session opens meets all others by chance, so that says little.
fn ties(
    sums: &BTreeMap<usize, Sum>,
    visits: &BTreeMap<usize, Visit>,
    numbers: &HashMap<usize, usize>,
) -> Vec<Tie> {
    let mut all: BTreeMap<(usize, usize), (f64, usize)> = BTreeMap::new();
    for visit in visits.values() {
        for (pair, much) in visit.pairs() {
            let own = all.entry(pair).or_default();
            own.0 += much;
            own.1 += 1;
        }
    }
    let of = |card: &usize| sums[card].sessions.len() as f64;
    let strong = all.iter().filter(|(_, (_, n))| *n >= SHARED).filter_map(|((a, b), (much, n))| {
        let n_all = *n as f64;
        let chance = of(a) * of(b) / (visits.len() as f64 + UNSURE);
        // Two sessions say less than twenty, even when both did the same.
        let sure = n_all / (n_all + 1.0) * (1.0 - chance / n_all);
        let much = (much / (of(a) * of(b)).sqrt() * sure).min(1.0);
        (much > 0.0).then(|| (numbers[a], numbers[b], much, *n))
    });
    let mut strong: Vec<Tie> = strong.collect();
    strong.sort_by(|x, y| y.2.total_cmp(&x.2).then((x.0, x.1).cmp(&(y.0, y.1))));
    let mut count: HashMap<usize, usize> = HashMap::new();
    strong.retain(|(a, b, ..)| {
        let full = |n: &usize| count.get(n).is_some_and(|c| *c >= TIES);
        // It stays when it is one of the strongest for either of them.
        let keep = !full(a) || !full(b);
        if keep {
            *count.entry(*a).or_default() += 1;
            *count.entry(*b).or_default() += 1;
        }
        keep
    });
    strong.sort_by_key(|(a, b, _, n)| (*a, Reverse(*n), *b));
    strong
}
