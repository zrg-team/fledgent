//! What a session gets of the memory that all clients of a project share: a list of what it does not
//! know by itself, single notes by their names, and a search.
use crate::{
    clients::own,
    gist::LINE,
    model::{Card, How, Item, Kind, Listed, Place, Str},
    search::{strong, Question},
    state::Index,
    team::{Scope, OWN},
    text::{alike, below, cut, day, lead, plain, same, slug, words},
};
use fledgent_secret::{clean, has};
use fledgent_clients::Client;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
};

/// So much is shown of a note that was found.
const PART: usize = 200;

#[derive(Serialize, Debug, Default)]
pub struct Known {
    /// Each one is a line of Markdown with the name, the title and what it is about.
    pub lines: Vec<String>,
    /// So many more did not fit.
    pub more: usize,
    /// This client keeps the notes by itself, so it needs no command to write one.
    pub keeps: bool,
    /// The folder in which it does so for a member.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<PathBuf>,
}
/// One memory, as a session reads it.
#[derive(Serialize, Debug)]
pub struct Noted {
    pub id: String,
    pub own: bool,
    /// Names this version. Changing it needs that, so that nothing newer gets lost.
    pub seen: String,
    pub name: String,
    pub title: String,
    pub kind: Kind,
    pub text: String,
    /// The words that a search finds it by, too. None when it has no place for them.
    pub search: Option<Str>,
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
    fn named(&self, place: &str, scope: Option<&Scope>) -> Vec<Named<'_>> {
        let project = scope.is_none_or(|s| s.project) && self.shared(place).is_some();
        let own = self.numbers(place).iter().map(|at| (*at, &self.cards[*at]));
        let mut all: Vec<Named> = own
            .filter_map(|(at, card)| {
                match card.member.as_deref() {
                    Some(id) if scope.is_none_or(|s| !s.own || s.member != id) => return None,
                    None if !project => return None,
                    _ => {}
                }
                let mut items = card.items.iter().map(|i| &self.items[*i]);
                // The notes of a sub-agent are its own, and what Fledgent tells is told as a whole.
                let item = items.find(|i| !matches!(i.how, How::Helper | How::Told))?;
                let name = match item.name.is_empty() {
                    true => format!("{}/{}", item.clients[0].name(), slug(&item.title)),
                    false => item.name.clone(),
                };
                let name = if card.member.is_some() { format!("{OWN}{name}") } else { name };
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
    #[cfg(test)]
    pub fn known(&self, place: &str, client: Option<Client>, room: usize) -> Option<Known> {
        self.known_for(place, client, room, None)
    }
    pub fn known_for(
        &self,
        place: &str,
        client: Option<Client>,
        room: usize,
        scope: Option<&Scope>,
    ) -> Option<Known> {
        let own = if scope.is_some() { self.place(place)? } else { self.shared(place)? };
        let mut all = self.named(place, scope);
        // One that works with the notes of the project alone gets them like any other session.
        let apart = scope.filter(|s| s.own || !s.project);
        let folder = apart
            .filter(|s| s.own)
            .zip(client)
            .and_then(|(s, c)| self.keeps_own(c, place, &s.member));
        all.retain(|n| match apart {
            // It starts with its own list then.
            Some(_) => {
                folder.is_none() || n.card.member.is_none() || n.item.gist.listed != Listed::Start
            }
            // The own memory of a client, beside its notes, is off while a member works.
            None => client.is_none_or(|c| {
                !self.has_it(c, own, n.item) || (scope.is_some() && n.item.how != How::Note)
            }),
        });
        // How to work and for whom comes first, then what others lead to, then the newest.
        all.sort_by_key(|n| {
            let kind = match n.card.kind {
                Kind::User | Kind::Feedback => 0,
                Kind::Project | Kind::Reference => 1,
                Kind::Session => 2,
            };
            (
                n.card.member.is_none(),
                kind,
                std::cmp::Reverse((self.around(n.at).1.len().min(3), n.card.at)),
            )
        });
        let keeps = match apart {
            Some(_) => folder.is_some(),
            None => {
                self.shared(place).is_some()
                    && client.is_some_and(|c| self.keeps_notes(c, own).is_some())
            }
        };
        let mut known = Known { keeps, folder, ..Known::default() };
        let mut left = room;
        for n in &all {
            let line = self.line(n, LINE, None);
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
    #[cfg(test)]
    pub fn search(&self, place: &str, text: &str, count: usize) -> Option<Known> {
        self.search_for(place, text, count, None)
    }
    pub fn search_for(
        &self,
        place: &str,
        text: &str,
        count: usize,
        scope: Option<&Scope>,
    ) -> Option<Known> {
        if scope.is_none() {
            self.shared(place)?;
        }
        let named = self.named(place, scope);
        let named: HashMap<usize, Named> = named.into_iter().map(|n| (n.at, n)).collect();
        let question = Question::new(text, false);
        let found = self.best(&question, Some(place), |at| named.contains_key(&at));
        let shown: Vec<&Named> = strong(&found).take(count).map(|f| &named[&f.at]).collect();
        // Only those with all of the words are worth another question.
        let more = strong(&found).skip(count).filter(|f| f.all).count();
        let parts = self.parts(&shown.iter().map(|n| n.card).collect::<Vec<_>>(), &question);
        let line = |(n, part): (&&Named, &String)| self.line(n, PART, Some(part));
        Some(Known {
            lines: shown.iter().zip(&parts).map(line).collect(),
            more,
            ..Known::default()
        })
    }
    #[cfg(test)]
    pub fn noted(&self, place: &str, name: &str) -> Option<Noted> {
        self.noted_for(place, name, None)
    }
    /// One note by its name, its title or its ID, always within this session's scope.
    pub fn noted_for(&self, place: &str, name: &str, scope: Option<&Scope>) -> Option<Noted> {
        if scope.is_none() {
            self.shared(place)?;
        }
        let named = self.named(place, scope);
        let name = name.trim().trim_end_matches(".md");
        let found = named
            .iter()
            .find(|n| n.name == name)
            .or_else(|| named.iter().find(|n| alike(&n.name, name) || n.card.id == name))
            .or_else(|| {
                named
                    .iter()
                    .find(|n| n.name.strip_prefix(OWN).is_some_and(|slug| alike(slug, name)))
            })
            .or_else(|| named.iter().find(|n| plain(&n.card.title) == plain(name)))?;
        let names = |all: &[usize]| {
            let name = |at: &usize| named.iter().find(|n| n.at == *at).map(|n| n.name.clone());
            all.iter().filter_map(name).collect()
        };
        let (links, back) = self.around(found.at);
        let (card, text) = (found.card, self.text(found.card));
        Some(Noted {
            id: card.id.clone(),
            own: card.member.is_some(),
            seen: self.seen(card),
            name: found.name.clone(),
            title: clean(&card.title),
            kind: card.kind,
            text: clean(&text),
            search: self.search_of(card).map(|words| clean(&words).into()),
            day: day(card.at),
            by: found.item.writer(),
            session: found.item.session.clone(),
            links: names(links),
            back: names(back),
            edits: card.edits,
            hidden: has(&text) || has(&card.title),
        })
    }
    /// The name, the title when it says more than that, what it is about, and the day.
    fn line(&self, n: &Named, most: usize, part: Option<&str>) -> String {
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
                None if n.item.about.is_none() && n.item.title == n.card.title => {
                    n.item.gist.start.clone()
                }
                None => lead(below(&self.said(n.item), &n.card.title), LINE),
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
}
