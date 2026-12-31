//! Memories without words for the search, and what they get.
//!
//! They wait as one change for the user, however many there are, because nobody wants to say yes a
//! hundred times to something that loses nothing.
use super::{owner, Asked, Change, Fact, Look, Named, Side, What};
use crate::{change::Work, model::Card, state::Index, text::hash};
use fledgent_clients::Client;
use std::{
    cmp::Reverse,
    collections::{HashMap, HashSet},
};

/// Those of these groups about which nobody was asked yet, the newest first. Each one has the client
/// that it belongs to.
pub fn open<'a>(
    index: &Index,
    groups: &[Vec<&'a Card>],
    look: Option<&Look>,
) -> Vec<(Client, &'a Card)> {
    // When one has changed since, there can be other words for it.
    let asked = |c: &Card| {
        let then = look.and_then(|l| l.worded.get(&c.id));
        then.is_some_and(|seen| seen.is_empty() || **seen == *c.mark)
    };
    let mut all = vec![];
    for group in groups {
        let client = owner(group);
        let own = group.iter().filter(|c| index.is_wordless(c) && !asked(c));
        all.extend(own.map(|c| (client, *c)));
    }
    all.sort_by_key(|(_, c)| Reverse(c.at));
    all
}
impl Index {
    /// Whether there is a place for words that a search finds it by, and none are there.
    fn is_wordless(&self, card: &Card) -> bool {
        card.edits && self.search_of(card).is_some_and(|words| words.is_empty())
    }
    pub(super) fn without_words(&self, place: &str) -> HashSet<String> {
        let all = self.project_cards(place).filter(|c| self.is_wordless(c));
        all.map(|c| c.id.clone()).collect()
    }
    /// What is left of such a change: those that still say the same and still have no words.
    pub(super) fn left_of(&self, look: &Look, c: &Change) -> Option<Change> {
        let is_open = |side: &Side| {
            let wanted = look.worded.get(&side.id).is_none_or(|seen| !seen.is_empty());
            wanted && self.still(side).is_ok_and(|card| self.is_wordless(card))
        };
        let all = c.notes.iter().zip(&c.added).filter(|(side, _)| is_open(side));
        let all: Vec<_> = all.map(|(side, fact)| (side.clone(), fact.text.clone())).collect();
        Some(Change { id: c.id.clone(), ..change(all)? })
    }
    /// Takes in the words of an answer. Where it works by itself, each answer is made at once. Else
    /// those that wait already are in the same change.
    pub(super) fn take_words(
        &self,
        look: &mut Look,
        asked: &[Asked],
        named: Named,
        auto: bool,
    ) -> Option<Change> {
        let known: HashMap<&str, &Asked> = asked.iter().map(|k| (k.id.as_str(), k)).collect();
        let side = |id: &String| self.side_of(known.get(id.as_str())?);
        let all = named.asked.iter().filter_map(side);
        look.worded.extend(all.map(|s| (s.id, s.seen)));
        let new = named.words.into_iter().filter_map(|(id, words)| Some((side(&id)?, words)));
        // Somebody can have written some while the client was thinking.
        let is_open = |s: &Side| self.still(s).is_ok_and(|card| self.is_wordless(card));
        let mut new: Vec<_> = new.filter(|(side, _)| is_open(side)).collect();
        if !auto && !new.is_empty() {
            let (old, rest) = std::mem::take(&mut look.open)
                .into_iter()
                .partition::<Vec<_>, _>(|c| c.kind == What::Words);
            look.open = rest;
            let old = old.iter().filter_map(|c| self.left_of(look, c));
            let old =
                old.flat_map(|c| c.notes.into_iter().zip(c.added.into_iter().map(|f| f.text)));
            let old: Vec<_> = old.filter(|(s, _)| !new.iter().any(|(n, _)| n.id == s.id)).collect();
            new.extend(old);
        }
        change(new)
    }
    /// Each of these gets its words. Whatever it says is as old as before.
    pub(super) fn name(
        &self,
        work: &mut Work,
        change: &Change,
        cards: &[Card],
    ) -> Result<(), String> {
        for (card, words) in cards.iter().zip(&change.added) {
            for item in self.items_of(card).filter(|i| i.search.is_some()) {
                work.find_by(&item.path, &words.text)?;
            }
        }
        Ok(())
    }
    /// Those about which somebody was asked and that still say the same.
    pub(super) fn asked_about(&self, look: &Look) -> HashSet<String> {
        let card = |id: &String| self.card(id).map(|i| &self.cards[i]);
        let all = look.worded.iter();
        let same = all.filter(|(id, seen)| card(id).is_some_and(|c| *c.mark == ***seen));
        same.map(|(id, _)| id.clone()).collect()
    }
    /// A change that was made here itself is no news for these, so the words that wait still fit.
    pub(super) fn still_asked(&self, look: &mut Look, all: &HashSet<String>) {
        for card in all.iter().filter_map(|id| self.card(id).map(|i| &self.cards[i])) {
            look.worded.insert(card.id.clone(), card.mark.to_string());
            let waits = look.open.iter_mut().filter(|c| c.kind == What::Words);
            for side in waits.flat_map(|c| &mut c.notes).filter(|s| s.id == card.id) {
                *side = self.side(card);
            }
        }
    }
    /// One that has words, or is gone, need not be remembered. While words wait for it, it can come
    /// back.
    pub(super) fn forget_named(&self, place: &str, look: &mut Look) {
        if look.worded.is_empty() {
            return;
        }
        let mut stays = self.without_words(place);
        let waits = look.open.iter().filter(|c| c.kind == What::Words);
        stays.extend(waits.flat_map(|c| &c.notes).map(|s| s.id.clone()));
        look.worded.retain(|id, _| stays.contains(id));
    }
}
/// The change that gives each of these its words.
fn change(all: Vec<(Side, String)>) -> Option<Change> {
    let (notes, words): (Vec<Side>, Vec<String>) = all.into_iter().unzip();
    let fact = |(i, text)| Fact { note: Some(i), part: "search".into(), text, doubt: false };
    let added: Vec<Fact> = words.into_iter().enumerate().map(fact).collect();
    let said = notes.iter().zip(&added).flat_map(|(s, f)| [&*s.id, &*s.seen, &*f.text]);
    let id = hash(&std::iter::once("Words").chain(said).collect::<Vec<_>>());
    (!notes.is_empty()).then(|| Change { id, added, ..Change::sure(What::Words, notes) })
}
