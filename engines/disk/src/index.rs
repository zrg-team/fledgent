//! All sessions of this computer in memory, so that a question about thousands of them is quick.
use crate::{
    clients::{own, Look},
    model::{name, Group, Ids, Item, Page, Query, Row, Session, Sort, Sum, Totals, Where},
    now,
};
use chrono::{Local, TimeZone};
use fledgent_clients::Client;
use fledgent_scan::places::Places;
use rayon::prelude::*;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    time::{Duration, Instant},
};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// A page asks for several things at once. One look at the disk answers all of them.
const FRESH: Duration = Duration::from_millis(1500);

pub struct Index {
    at: Where,
    read: Option<Instant>,
    changes: u64,
    when: i64,
    items: Vec<Item>,
    /// What a search looks through, for each session.
    texts: Vec<String>,
    looks: Vec<Box<dyn Look>>,
}
impl Default for Index {
    fn default() -> Self {
        Index {
            at: Where::default(),
            read: None,
            changes: 0,
            when: 0,
            items: vec![],
            texts: vec![],
            looks: Client::ALL.iter().map(|c| own(*c).look()).collect(),
        }
    }
}

/// Lower case and without accents, so that a search finds both spellings.
fn plain(text: &str) -> String {
    let same = |c: char| if matches!(c, 'đ' | 'Đ') { 'd' } else { c };
    let marks = text.nfd().filter(|c| !is_combining_mark(*c));
    marks.map(same).flat_map(char::to_lowercase).collect()
}
impl Index {
    /// Looks again if something was changed since the last question.
    pub fn expect(&mut self, changes: u64) {
        if self.changes != changes {
            self.changes = changes;
            self.read = None;
        }
    }
    pub fn read(&mut self, at: &Where) {
        if self.at == *at && self.read.is_some_and(|t| t.elapsed() < FRESH) {
            return;
        }
        let mut items: Vec<Item> =
            self.looks.par_iter_mut().flat_map_iter(|look| look.list(at)).collect();
        let mut places = Places::new(&at.repos, &at.neutral, &at.home);
        for s in items.iter_mut().map(|i| &mut i.session) {
            (s.agent, s.folder) = places.of(s.dir.as_deref());
        }
        // The ID keeps the order of equal ones, so that pages do not overlap.
        items.sort_by(|a, b| (b.session.used, &a.session.id).cmp(&(a.session.used, &b.session.id)));
        let text = |i: &Item| {
            let s = &i.session;
            let all = [&s.title, &s.prompt, &s.dir, &s.branch, &Some(s.key.clone())];
            plain(&all.into_iter().flatten().map(String::as_str).collect::<Vec<_>>().join("\n"))
        };
        self.texts = items.iter().map(text).collect();
        self.items = items;
        self.at = at.clone();
        self.read = Some(Instant::now());
        self.when = now();
    }
    fn find(&self, q: &Query) -> Vec<&Session> {
        let text = q.text.as_deref().map(plain).unwrap_or_default();
        let words: Vec<&str> = text.split_whitespace().collect();
        let same = |want: &Option<String>, has: Option<&str>| {
            want.as_deref().is_none_or(|w| Some(w) == has)
        };
        let fits = |(item, text): &(&Item, &String)| {
            let s = &item.session;
            same(&q.agent, s.agent.as_deref())
                && same(&q.folder, s.folder.as_deref())
                && q.client.is_none_or(|c| c == s.client)
                && q.before.is_none_or(|t| s.used < t)
                && q.after.is_none_or(|t| s.used >= t)
                && q.packed.is_none_or(|p| p == s.packed)
                && !(q.own && s.helper)
                && q.keys.as_ref().is_none_or(|k| k.contains(&name(s.client, &s.key)))
                && (q.without.is_empty() || !q.without.contains(&name(s.client, &s.key)))
                && words.iter().all(|w| text.contains(w))
        };
        self.items.iter().zip(&self.texts).filter(fits).map(|(i, _)| &i.session).collect()
    }
    pub fn page(&self, q: &Query) -> Page<'_> {
        let mut list = self.find(q);
        // They are in the order of their last use already.
        match q.sort {
            Sort::New => {}
            Sort::Old => list.reverse(),
            Sort::Size => list.sort_by_key(|s| std::cmp::Reverse(s.bytes)),
        }
        let bytes = list.iter().map(|s| s.bytes).sum();
        let total = list.len();
        Page { total, bytes, list: list.into_iter().skip(q.from).take(q.count).collect() }
    }
    pub fn ids(&self, q: &Query) -> Ids {
        let list = self.find(q);
        let packs = || list.iter().filter(|s| s.packs);
        Ids {
            bytes: list.iter().map(|s| s.bytes).sum(),
            packs: packs().count(),
            pack_bytes: packs().map(|s| s.bytes).sum(),
            packed: list.iter().filter(|s| s.packed).count(),
            ids: list.iter().map(|s| s.id.clone()).collect(),
        }
    }
    pub fn totals(&self) -> Totals {
        let mut days: HashMap<i64, String> = HashMap::new();
        let mut rows: BTreeMap<Group, Sum> = BTreeMap::new();
        for s in self.items.iter().map(|i| &i.session) {
            // Asking for the local day is slow, and a quarter of an hour is always on one day.
            let day = days.entry(s.used.div_euclid(900_000)).or_insert_with(|| {
                let at = Local.timestamp_millis_opt(s.used).single();
                at.map_or_else(String::new, |t| t.format("%Y-%m-%d").to_string())
            });
            let group = Group {
                day: day.clone(),
                client: s.client,
                agent: s.agent.clone(),
                folder: s.folder.clone(),
                helper: s.helper,
            };
            let sum = rows.entry(group).or_default();
            sum.sessions += 1;
            sum.agents += s.agents;
            sum.bytes += s.bytes;
            sum.used = sum.used.max(s.used);
            sum.packed += usize::from(s.packed);
            sum.saved += s.full.saturating_sub(s.bytes);
            sum.packs += usize::from(s.packs);
            sum.pack_bytes += if s.packs { s.bytes } else { 0 };
        }
        let rows = rows.into_iter().map(|(group, sum)| Row { group, sum }).collect();
        Totals { at: self.when, rows }
    }
    /// The sessions of a change. Only what was found on the disk just now can be in it.
    pub fn pick(self, ids: &[String]) -> Vec<Item> {
        let ids: HashSet<&String> = ids.iter().collect();
        self.items.into_iter().filter(|i| ids.contains(&i.session.id)).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn index() -> Index {
        let one = |id: usize, client, used, bytes, title: &str| {
            Item::alone(Session {
                used,
                bytes,
                full: bytes * 2,
                title: Some(title.to_owned()),
                folder: Some("/x".into()),
                packs: client == Client::Claude,
                ..Session::new(client, format!("{client}/{id}"), id.to_string())
            })
        };
        let items = vec![
            one(1, Client::Claude, 3000, 5, "Sửa lỗi Đăng nhập"),
            one(2, Client::Codex, 2000, 50, "Fix the parser"),
            one(3, Client::Claude, 1000, 7, "Fix the login"),
        ];
        let texts = items.iter().map(|i| plain(i.session.title.as_ref().unwrap())).collect();
        Index { items, texts, ..Default::default() }
    }
    #[test]
    fn finds_sorts_and_pages() {
        let index = index();
        let keys = |q: Query| {
            index.page(&q).list.iter().map(|s| s.key.clone()).collect::<Vec<_>>().join(" ")
        };
        let all = || Query { count: 9, ..Default::default() };
        assert_eq!(keys(all()), "2 3 1");
        assert_eq!(keys(Query { sort: Sort::New, ..all() }), "1 2 3");
        assert_eq!(keys(Query { sort: Sort::Old, ..all() }), "3 2 1");
        assert_eq!(keys(Query { from: 1, count: 1, ..all() }), "3");
        assert_eq!(keys(Query { text: Some("dang LOI".into()), ..all() }), "1");
        assert_eq!(keys(Query { text: Some("đăng".into()), ..all() }), "1");
        assert_eq!(keys(Query { before: Some(2500), client: Some(Client::Claude), ..all() }), "3");
        let between = Query { after: Some(2000), before: Some(3000), ..all() };
        assert_eq!(keys(between), "2");
        assert_eq!(keys(Query { agent: Some("a".into()), ..all() }), "");
        let one = HashSet::from(["codex:2".to_owned()]);
        assert_eq!(keys(Query { without: one.clone(), ..all() }), "3 1");
        assert_eq!(keys(Query { keys: Some(one), ..all() }), "2");
        let ids = index.ids(&all());
        assert_eq!((ids.ids.len(), ids.bytes, ids.packs, ids.pack_bytes), (3, 62, 2, 12));
    }
    #[test]
    fn adds_up_by_day() {
        let totals = index().totals();
        assert_eq!(totals.rows.len(), 2);
        let claude = &totals.rows[0];
        let group = (claude.group.client, claude.sum.sessions, claude.sum.bytes);
        assert_eq!(group, (Client::Claude, 2, 12));
        assert_eq!((claude.sum.saved, claude.sum.used), (12, 3000));
    }
}
