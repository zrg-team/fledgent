//! What a session gets of the memory that all clients of a project share: a list of what it does not
//! know by itself, single notes by their names, and a search.
use crate::{
    clients::own,
    model::{Card, How, Item, Kind, Place},
    state::Index,
    text::{alike, below, cut, day, lead, plain, same, slug, words},
    tidy::secret::{clean, has},
};
use fledgent_clients::Client;
use serde::Serialize;
use std::collections::HashSet;

/// The longest line of a list.
const LINE: usize = 120;
/// So much of a text is shown around the words that were found.
const PART: usize = 200;

#[derive(Serialize, Debug, Default)]
pub struct Known {
    /// Each one is a line of Markdown with the name, the title and what it is about.
    pub lines: Vec<String>,
    /// So many more did not fit.
    pub more: usize,
    /// This client keeps the notes by itself, so it needs no command to write one.
    pub keeps: bool,
}
/// One memory, as a session reads it.
#[derive(Serialize, Debug)]
pub struct Noted {
    pub id: String,
    /// Names this version. Changing it needs that, so that nothing newer gets lost.
    pub seen: String,
    pub name: String,
    pub title: String,
    pub kind: Kind,
    pub text: String,
    /// When it was changed last, such as 2026-12-28.
    pub day: String,
    /// The client that wrote it. None is the user.
    pub by: Option<Client>,
    pub session: Option<String>,
    /// The names of those that it leads to, and of those that lead to it.
    pub links: Vec<String>,
    pub back: Vec<String>,
    pub edits: bool,
    /// Something in it looks like a password or a key, and is not in this text.
    pub hidden: bool,
}
/// A card with the name that sessions use for it.
struct Named<'a> {
    name: String,
    at: usize,
    card: &'a Card,
    item: &'a Item,
}

impl Index {
    /// The place of a project whose clients share their memory.
    fn shared(&self, place: &str) -> Option<&Place> {
        let share = self.at.projects.iter().any(|p| p.id == place && p.share);
        self.place(place).filter(|_| share)
    }
    /// Everything in this place that sessions can ask for. The newest is first.
    fn named(&self, place: &str) -> Vec<Named<'_>> {
        let own = self.cards.iter().enumerate().filter(|(_, c)| c.place == place);
        let mut all: Vec<Named> = own
            .filter_map(|(at, card)| {
                let mut items = card.items.iter().map(|i| &self.items[*i]);
                // The notes of a sub-agent are its own, and what Fledgent tells is told as a whole.
                let item = items.find(|i| !matches!(i.how, How::Helper | How::Told))?;
                let name = match item.name.is_empty() {
                    true => format!("{}/{}", item.clients[0].name(), slug(&item.title)),
                    false => item.name.clone(),
                };
                Some(Named { name, at, card, item })
            })
            .collect();
        // Two that have the same name are still told apart. A note keeps the one of its file.
        let mut seen = HashSet::new();
        for own in [true, false] {
            for n in all.iter_mut().filter(|n| (n.item.how == How::Note) == own) {
                let first = n.name.clone();
                let mut count = 1;
                while !seen.insert(n.name.to_lowercase()) {
                    count += 1;
                    n.name = format!("{first}-{count}");
                }
            }
        }
        all
    }
    /// Whether the client knows this one by itself: it is in its own notes, or in what else it keeps.
    fn has_it(&self, client: Client, place: &Place, item: &Item) -> bool {
        if item.how == How::Note {
            return self.keeps_notes(client, place).is_some_and(|dir| item.path.starts_with(dir));
        }
        let on = own(client).keeps(&self.at).is_some_and(|(_, on)| on);
        on && item.clients.contains(&client)
    }
    /// What this client does not know from its own memory, the most useful first. None when the
    /// project does not share its memory. `room` is how many characters all lines may have.
    pub fn known(&self, place: &str, client: Option<Client>, room: usize) -> Option<Known> {
        let own = self.shared(place)?;
        let mut all = self.named(place);
        all.retain(|n| client.is_none_or(|c| !self.has_it(c, own, n.item)));
        // How to work and for whom comes first, then what others lead to, then the newest.
        all.sort_by_key(|n| {
            let kind = match n.card.kind {
                Kind::User | Kind::Feedback => 0,
                Kind::Project | Kind::Reference => 1,
                Kind::Session => 2,
            };
            (kind, std::cmp::Reverse((self.around(n.at).1.len().min(3), n.card.at)))
        });
        let keeps = client.is_some_and(|c| self.keeps_notes(c, own).is_some());
        let mut known = Known { keeps, ..Known::default() };
        let mut left = room;
        for n in &all {
            let line = line(n, LINE, None);
            let long = line.chars().count() + 1;
            if long > left {
                break;
            }
            left -= long;
            known.lines.push(line);
        }
        known.more = all.len() - known.lines.len();
        Some(known)
    }
    /// The notes with all of these words.
    pub fn search(&mut self, place: &str, text: &str, count: usize) -> Option<Known> {
        self.shared(place)?;
        let all = self.cards.len();
        let hits = self.find(text, all, Some(place));
        let found: Vec<(String, String)> =
            hits.list.into_iter().map(|h| (h.card.id.clone(), h.part)).collect();
        let named = self.named(place);
        let own = found.iter().filter_map(|(id, part)| {
            Some(line(named.iter().find(|n| n.card.id == *id)?, PART, Some(part)))
        });
        let mut lines: Vec<String> = own.collect();
        let more = lines.len().saturating_sub(count);
        lines.truncate(count);
        Some(Known { lines, more, keeps: false })
    }
    /// One note by its name, its title or its ID.
    pub fn noted(&self, place: &str, name: &str) -> Option<Noted> {
        self.shared(place)?;
        let named = self.named(place);
        let name = name.trim().trim_end_matches(".md");
        let found = named
            .iter()
            .find(|n| n.name == name)
            .or_else(|| named.iter().find(|n| alike(&n.name, name) || n.card.id == name))
            .or_else(|| named.iter().find(|n| plain(&n.card.title) == plain(name)))?;
        let names = |all: &[usize]| {
            let name = |at: &usize| named.iter().find(|n| n.at == *at).map(|n| n.name.clone());
            all.iter().filter_map(name).collect()
        };
        let (links, back) = self.around(found.at);
        let (card, text) = (found.card, self.text(found.card));
        Some(Noted {
            id: card.id.clone(),
            seen: self.seen(card),
            name: found.name.clone(),
            title: clean(&card.title),
            kind: card.kind,
            text: clean(text),
            day: day(card.at),
            by: found.item.writer(),
            session: found.item.session.clone(),
            links: names(links),
            back: names(back),
            edits: card.edits,
            hidden: has(text) || has(&card.title),
        })
    }
}
/// The name, the title when it says more than that, what it is about, and the day.
fn line(n: &Named, most: usize, part: Option<&str>) -> String {
    let title = words(&n.card.title);
    let own = n.name.rsplit('/').next().unwrap_or_default();
    // A long one is cut in the name, and one with accents has lost them there.
    let known = |t: &str| t.is_ascii() && t.len() < 50 && slug(t) == slug(own);
    let title = Some(title).filter(|t| !t.is_empty() && !known(t));
    let head = &n.item.head;
    let about = match part {
        Some(part) => part.to_owned(),
        None => match head.line.as_ref().or(n.item.about.as_ref()) {
            Some(about) => words(about),
            None => lead(below(&n.item.text, &n.card.title), LINE),
        },
    };
    let twice = title.as_ref().is_some_and(|t| same(t) == same(&about));
    let about = Some(about).filter(|a| !a.is_empty() && !twice);
    let said: Vec<String> = title.into_iter().chain(about).collect();
    let day = day(n.card.at);
    let own = format!("- {}", n.name);
    let text = match said.is_empty() {
        true => own,
        false => format!("{own} — {}", said.join(": ")),
    };
    // A key is taken out before the line is cut, because half of one is not recognized.
    format!("{} ({day})", cut(&clean(&text), most.saturating_sub(day.len() + 3)))
}
