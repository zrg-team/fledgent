//! Remembers when each item of a list has last changed. Whoever has seen the list before gets only
//! what is new since then, so that hundreds of sessions cost no more than those that do something.
use crate::{fault::Res, types::now};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::value::RawValue;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};

/// A list as it is now. Items that are not in `list` are as they were.
#[derive(Serialize)]
pub struct News {
    pub at: u64,
    pub ids: Vec<String>,
    pub list: Vec<Box<RawValue>>,
}
struct State {
    now: u64,
    known: HashMap<String, ([u8; 32], u64)>,
}
pub struct Changes(Mutex<State>);
impl Default for Changes {
    fn default() -> Self {
        // Later than any number of an earlier start, so that an old one means everything.
        Changes(Mutex::new(State { now: now() as u64, known: HashMap::new() }))
    }
}
impl Changes {
    pub fn news(&self, all: Vec<(String, impl Serialize)>, since: u64) -> Res<News> {
        let mut state = self.0.lock();
        let State { now, known } = &mut *state;
        let (mut ids, mut list) = (vec![], vec![]);
        for (id, item) in all {
            let text = js::text(&item);
            let hash: [u8; 32] = Sha256::digest(&text).into();
            let at = match known.get(&id) {
                Some((old, at)) if *old == hash => *at,
                _ => {
                    *now += 1;
                    known.insert(id.clone(), (hash, *now));
                    *now
                }
            };
            if at > since {
                list.push(RawValue::from_string(text)?);
            }
            ids.push(id);
        }
        if known.len() > ids.len() {
            let here: HashSet<&String> = ids.iter().collect();
            known.retain(|id, _| here.contains(id));
        }
        Ok(News { at: *now, ids, list })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn of(all: &[(&str, u32)]) -> Vec<(String, u32)> {
        all.iter().map(|(id, v)| (id.to_string(), *v)).collect()
    }
    fn said(news: &News) -> Vec<&str> {
        news.list.iter().map(|x| x.get()).collect()
    }
    #[test]
    fn only_what_has_changed_is_told_again() {
        let changes = Changes::default();
        let first = changes.news(of(&[("a", 1), ("b", 2)]), 0).unwrap();
        assert_eq!((said(&first), first.ids.len()), (vec!["1", "2"], 2));
        let same = changes.news(of(&[("a", 1), ("b", 2)]), first.at).unwrap();
        assert_eq!((said(&same).len(), same.ids.len(), same.at), (0, 2, first.at));
        let next = changes.news(of(&[("b", 3), ("a", 1)]), first.at).unwrap();
        assert_eq!((said(&next), &*next.ids), (vec!["3"], &["b".to_owned(), "a".into()][..]));
        // Another window has not seen it yet.
        assert_eq!(said(&changes.news(of(&[("b", 3)]), first.at).unwrap()), ["3"]);
        // One that comes back is new.
        let back = changes.news(of(&[("b", 3), ("a", 1)]), next.at).unwrap();
        assert_eq!(said(&back), ["1"]);
        assert_eq!(said(&changes.news(of(&[("b", 3)]), 0).unwrap()), ["3"]);
    }
}
