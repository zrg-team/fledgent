//! Adds, changes and removes memories where each client looks for them. Everything it touches is
//! kept as it was, and it only writes to files that it has just found or named itself.
mod member;
use crate::{
    block::{self, Entry},
    clients, files, index,
    kept::{self, Back, Kept},
    model::{Card, Done, Head, How, Item, Kind, Place, Reach, Save, Told, Way},
    note::Note,
    notes::{self, Writer},
    now,
    places::ALL,
    state::Index,
    text::{cut, hash, lead, same, same_sum, slug, words},
    tidy::secret::has,
};
use chrono::{SecondsFormat, Utc};
use fledgent_clients::Client;
use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// Codes for what the app says in its own words.
pub const CHANGED: &str = "changed";
pub const GONE: &str = "gone";
pub const FIXED: &str = "fixed";
const NO_WAY: &str = "noway";
const EMPTY: &str = "empty";
const LONG: &str = "long";
const FULL: &str = "full";
const SECRET: &str = "secret";
/// Sessions start with everything that Fledgent tells them, on one command line.
const TOLD: usize = 40;
pub const TOLD_TEXT: usize = 2000;
const TOLD_ALL: usize = 8000;
/// The longest text of one memory.
const MOST: usize = 8000;

/// What the user wants, with the parts that follow from it.
pub struct Want<'a> {
    pub kind: Kind,
    /// Only when the user gave one.
    pub title: Option<&'a str>,
    pub text: &'a str,
    /// The words that a search finds it by, too. Without them, those of before stay.
    pub search: Option<&'a str>,
}
impl Want<'_> {
    fn head(&self) -> String {
        self.title.map_or_else(|| lead(self.text, 90), str::to_owned)
    }
    /// The words behind the title in the list of notes.
    fn hook(&self) -> String {
        let all = words(self.text);
        let head = self.head();
        let rest = match self.title {
            Some(_) => all.as_str(),
            None => all.strip_prefix(head.trim_end_matches('…')).unwrap_or(""),
        };
        let rest = rest.trim_start_matches(['.', ',', ':', ';', '!', '?', ' ', '-', '–', '—']);
        cut(rest.trim_end_matches('.'), 140)
    }
    fn entry(&self) -> Entry {
        let title = self.title.map(str::to_owned);
        Entry { kind: self.kind, title, text: self.text.to_owned() }
    }
}
pub struct Work<'a> {
    index: &'a Index,
    pub back: Vec<Back>,
    pub done: Done,
    by: Writer,
    when: String,
}
fn fail(e: io::Error) -> String {
    format!("write {}", e.kind())
}

impl Index {
    pub fn save(&mut self, q: &Save) -> Result<Done, String> {
        self.again();
        if let Some(id) = q.id.as_deref() {
            if let Some(member) = self.card(id).and_then(|i| self.cards[i].member.clone()) {
                if q.by.is_some() {
                    return Err(FIXED.into());
                }
                return self.save_member(&member, q);
            }
        }
        let text = q.text.replace("\r\n", "\n");
        let text = text.trim();
        if let Some((how, path)) = q.id.as_deref().and_then(|id| self.whole(id)) {
            return self.save_whole(how, &path, &q.text, q.seen.as_deref());
        }
        if text.is_empty() {
            return Err(EMPTY.into());
        }
        let title = q.title.as_deref().map(|t| t.split_whitespace().collect::<Vec<_>>().join(" "));
        let title = title.filter(|t| !t.is_empty());
        let search = q.search.as_deref().map(notes::searched);
        // The user can write down what they want. A session would only pass on what it has seen.
        let said = [Some(text), title.as_deref(), search.as_deref()];
        if q.by.is_some() && said.into_iter().flatten().any(has) {
            return Err(SECRET.into());
        }
        let place = self.place(&q.place).cloned().ok_or(GONE)?;
        let old = match &q.id {
            Some(id) => {
                let card = self.cards[self.card(id).ok_or(GONE)?].clone();
                if q.seen.as_deref().is_some_and(|seen| seen != self.seen(&card)) {
                    return Err(CHANGED.into());
                }
                if !card.edits {
                    return Err(FIXED.into());
                }
                Some(card)
            }
            None => None,
        };
        // A title that only repeats the start of the text is made again from the new text.
        let own = old.as_ref().is_some_and(|c| {
            title.as_deref() == Some(&*c.title) && lead(&self.text(c), 90) == c.title
        });
        let title = if own { None } else { title };
        // In another place it is a new note, and its words go along.
        let words = |c: &Card| self.search_of(c).map(|words| words.to_string());
        let search = search.or_else(|| old.as_ref().and_then(words));
        let want = Want { kind: q.kind, title: title.as_deref(), text, search: search.as_deref() };
        self.fits(&place, q, text)?;
        // A text is read from its file, so what it was has to be known before that changes.
        let before = old.as_ref().map(|c| self.text(c).into_owned());
        let mut work = self.work();
        work.by = Writer { client: q.by, session: q.session.clone() };
        let mut left = q.clients.clone();
        // A client can read the file of another one. One entry in it is enough for both of them then.
        let ways = self.ways(&place);
        let known: Vec<Client> = q.clients.iter().filter_map(|c| ways.get(c)?.with).collect();
        let lent =
            |c: &Client| clients::own(*c).guide(&self.at, &self.files).is_some_and(|g| g.lent);
        if let Some(card) = &old {
            let items = card.items.iter().map(|i| &self.items[*i]);
            let stays = card.place == place.id;
            for item in items {
                let wanted = item.clients.iter().any(|c| q.clients.contains(c));
                let twice = item.how == How::Rule && item.mine && known.contains(&item.clients[0]);
                let more = item.clients.iter().any(|c| !q.clients.contains(c) && lent(c));
                let split = item.how == How::Entry && more;
                if !stays || twice || split || (!wanted && item.how != How::Told) {
                    work.remove(item)?;
                } else if item.how != How::Told {
                    let titled = card.title != q.title.clone().unwrap_or_default();
                    work.change(item, &want, titled, card.reach == Some(Reach::Lost))?;
                    left.retain(|c| !item.clients.contains(c));
                }
            }
            let told = card.items.iter().map(|i| &self.items[*i]).find(|i| i.how == How::Told);
            if let (true, Some(item)) = (stays, told) {
                let keep = |c: &Client| {
                    item.clients.contains(c) || ways.get(c).is_some_and(|w| w.how == Way::Told)
                };
                let clients: Vec<Client> = left.iter().copied().filter(keep).collect();
                left.retain(|c| !clients.contains(c));
                if clients.is_empty() {
                    work.remove(item)?;
                } else {
                    work.tell(&place.id, Some(item), clients, &want);
                }
            }
        }
        left.retain(|c| !known.contains(c));
        if !left.is_empty() {
            work.add(&place, &left, &want)?;
        }
        if work.back.is_empty() {
            return Err(NO_WAY.into());
        }
        let (title, kind) = (want.head(), want.kind);
        let kept = |old: Option<&Card>, before: Option<String>| Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: old.map_or(place.id.clone(), |c| c.place.clone()),
            kind: old.map_or(kind, |c| c.kind),
            title: old.map_or(title.clone(), |c| c.title.clone()),
            text: before.unwrap_or_else(|| text.to_owned()),
            clients: old.map_or(q.clients.clone(), |c| c.clients.clone()),
            back: vec![],
        };
        let (back, mut done) = (work.back, work.done);
        self.moved(&back);
        done.token = Some(self.keep(kept(old.as_ref(), before), back)?);
        self.again();
        done.id = self.id_after(&place.id, text, &done);
        Ok(done)
    }
    /// Nothing is written when one of the places has no room for it.
    fn fits(&self, place: &Place, q: &Save, text: &str) -> Result<(), String> {
        let long = text.chars().count();
        let ways = self.ways(place);
        let told = q.clients.iter().any(|c| ways.get(c).is_some_and(|w| w.how == Way::Told));
        if long > MOST || (told && long > TOLD_TEXT) {
            return Err(LONG.into());
        }
        let others = self.at.told.iter().filter(|t| {
            let own = |c: usize| self.cards[c].items.iter().any(|i| self.items[*i].id == t.id);
            t.agent == place.id && !q.id.as_deref().and_then(|id| self.card(id)).is_some_and(own)
        });
        let (count, all) = others.fold((0, 0), |(n, all), t| (n + 1, all + t.text.chars().count()));
        if told && (count >= TOLD || all + long > TOLD_ALL) {
            return Err(FULL.into());
        }
        Ok(())
    }
    fn save_whole(
        &mut self,
        how: How,
        path: &Path,
        text: &str,
        seen: Option<&str>,
    ) -> Result<Done, String> {
        let before = files::now(path).map_err(fail)?;
        if seen.is_some_and(|seen| seen != hash(&[before.as_deref().unwrap_or_default()])) {
            return Err(CHANGED.into());
        }
        // The page shows every line break the same way. The file keeps its own.
        let windows = before.as_deref().is_some_and(|t| t.contains("\r\n"));
        let mut text = text.replace("\r\n", "\n");
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        if windows {
            text = text.replace('\n', "\r\n");
        }
        files::write(path, &text).map_err(fail)?;
        let back = Back::File { path: path.into(), before, after: Some(hash(&[&text])) };
        let title = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: ALL.into(),
            kind: Kind::Project,
            title,
            text: String::new(),
            clients: vec![],
            back: vec![],
        };
        let token = self.keep(kept, vec![back])?;
        self.again();
        let id = crate::state::id_of(how, path, "");
        Ok(Done { id: Some(id), token: Some(token), ..Default::default() })
    }
    pub fn remove(&mut self, id: &str, seen: Option<&str>) -> Result<Done, String> {
        self.again();
        let card = self.cards[self.card(id).ok_or(GONE)?].clone();
        if seen.is_some_and(|seen| seen != self.seen(&card)) {
            return Err(CHANGED.into());
        }
        if !card.edits {
            return Err(FIXED.into());
        }
        let text = self.text(&card).into_owned();
        let mut work = self.work();
        for item in card.items.iter().map(|i| &self.items[*i]) {
            work.remove(item)?;
        }
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: true,
            place: card.place.clone(),
            kind: card.kind,
            title: card.title.clone(),
            text,
            clients: card.clients.clone(),
            back: vec![],
        };
        let (back, mut done) = (work.back, work.done);
        done.token = Some(self.keep(kept, back)?);
        self.again();
        self.unlist(&card.place);
        Ok(done)
    }
    /// What Fledgent has told the clients of this project so far becomes notes that they share.
    pub fn adopt(&mut self, id: &str) -> Result<Done, String> {
        self.again();
        let place = self.place(id).cloned().ok_or(GONE)?;
        let dir = self.base(&place).ok_or(NO_WAY)?;
        let mut work = self.work();
        let made = self.cards.iter().filter(|c| c.place == place.id).try_for_each(|card| {
            let items = || card.items.iter().map(|i| &self.items[*i]);
            let Some(told) = items().find(|i| i.how == How::Told) else { return Ok(()) };
            // A note can say the same already.
            if !items().any(|i| i.how == How::Note) {
                let (title, text) = (told.head.title.as_deref(), self.said(told));
                let want = Want { kind: told.kind, title, text: &text, search: None };
                work.add_note(&dir, &want)?;
            }
            work.remove(told)
        });
        let (back, mut done) = (work.back, work.done);
        if let Err(e) = made {
            take_back(&back, &mut Done::default())?;
            return Err(e);
        }
        if back.is_empty() {
            return Ok(done);
        }
        let kept = Kept {
            token: String::new(),
            at: now(),
            removed: false,
            place: place.id,
            kind: Kind::Project,
            title: String::new(),
            text: String::new(),
            clients: vec![],
            back: vec![],
        };
        done.token = Some(self.keep(kept, back)?);
        self.again();
        Ok(done)
    }
    /// Takes a change back, unless something else has changed the same since.
    pub fn restore(&mut self, token: &str) -> Result<Done, String> {
        self.again();
        let kept = self.kept.iter().find(|k| k.token == token).cloned().ok_or(GONE)?;
        for back in &kept.back {
            if let Back::File { path, after, .. } = back {
                let text = files::now(path).map_err(fail)?;
                let is_left = |text: Option<&str>| text.map(|t| hash(&[t])) == *after;
                // Search words that came later are no other version.
                let bare = text.as_deref().map(|t| notes::found_by(t, ""));
                if !is_left(text.as_deref()) && !is_left(bare.as_deref()) {
                    return Err(CHANGED.into());
                }
            }
        }
        let mut done = Done::default();
        let taken = take_back(&kept.back, &mut done);
        self.moved(&kept.back);
        taken?;
        kept::drop(&self.at.kept, token);
        self.again();
        done.id = self.id_after(&kept.place, &kept.text, &done);
        Ok(done)
    }

    /// Those that only name another note now, or only have other search words, keep their time.
    pub fn moved(&mut self, back: &[Back]) {
        let near = |b: &Back| match b {
            Back::Near { path, .. } | Back::Words { path, .. } => Some(path.clone()),
            _ => None,
        };
        let paths: Vec<PathBuf> = back.iter().filter_map(near).collect();
        self.renew(paths.iter().map(PathBuf::as_path));
    }
    /// Looks at the disk now, also right after the last look.
    pub fn again(&mut self) {
        self.forget();
        let at = std::mem::take(&mut self.at);
        self.read(&at);
    }
    pub fn work(&self) -> Work<'_> {
        let when = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
        let (by, done) = (Writer::default(), Done::default());
        Work { index: self, back: vec![], done, by, when }
    }
    pub fn keep(&self, mut kept: Kept, back: Vec<Back>) -> Result<String, String> {
        kept.back = back;
        kept::add(&self.at.kept, &kept, &self.kept).map_err(fail)
    }
    /// The card with this text. What Fledgent tells is only known when it has saved it.
    fn id_after(&self, place: &str, text: &str, done: &Done) -> Option<String> {
        let told = done.tell.last().map(|t| t.id.clone());
        let wanted = same_sum(text);
        let card = self.project_cards(place).find(|c| self.first(c).gist.same == wanted);
        match (card, told) {
            (Some(card), Some(told)) => {
                let first = card.hows.first().is_some_and(|how| *how < How::Told);
                Some(if first { card.id.clone() } else { told })
            }
            (card, told) => card.map(|c| c.id.clone()).or(told),
        }
    }
}
/// Puts everything back as it was, the last change first.
pub fn take_back(all: &[Back], done: &mut Done) -> Result<(), String> {
    for back in all.iter().rev() {
        match back {
            Back::File { path, before: Some(text), after } => {
                let now = files::now(path).map_err(fail)?;
                let later = now.filter(|t| Some(hash(&[t])) != *after).map(|t| notes::words_of(&t));
                let later = later.filter(|w| !w.is_empty() && notes::words_of(text).is_empty());
                let text = later.map_or_else(|| text.clone(), |w| notes::found_by(text, &w));
                files::write(path, &text).map_err(fail)?
            }
            Back::File { path, before: None, .. } => gone(path)?,
            Back::Near { path, before, after } => {
                let text = files::now(path).map_err(fail)?;
                if text.is_some_and(|t| hash(&[&t]) == *after) {
                    aside(path, before)?;
                }
            }
            Back::Words { path, before, after } => {
                let text = files::now(path).map_err(fail)?;
                // It can have got other ones since, or be gone.
                if let Some(text) = text.filter(|t| notes::words_of(t) == *after) {
                    aside(path, &notes::found_by(&text, before))?;
                }
            }
            Back::Line { path, name, before } => {
                let text = files::now(path).map_err(fail)?.unwrap_or_default();
                let line = before.as_ref().map(|(_, l)| l.as_str());
                let new = index::with(&text, name, line, before.as_ref().map(|(at, _)| *at));
                if new != text {
                    put_list(path, &new)?;
                }
            }
            Back::Entry { path, before, after } => {
                let text = files::now(path).map_err(fail)?.unwrap_or_default();
                let mut all = block::read(&text);
                all.retain(|e| !after.as_ref().is_some_and(|a| a.is(e)));
                if let Some(old) = before.as_ref().filter(|b| !all.iter().any(|e| e.is(b))) {
                    all.push(old.clone());
                }
                put(path, &text, &all)?;
            }
            Back::Told { before: Some(told), .. } => done.tell.push(told.clone()),
            Back::Told { before: None, after } => done.untell.extend(after.clone()),
        }
    }
    Ok(())
}
fn gone(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(fail(e)),
        _ => Ok(()),
    }
}
/// Writes a file whose own text has not changed, so it keeps its time.
fn aside(path: &Path, text: &str) -> Result<(), String> {
    let at = fs::metadata(path).and_then(|m| m.modified());
    files::write(path, text).map_err(fail)?;
    if let (Ok(at), Ok(file)) = (at, fs::File::options().write(true).open(path)) {
        let _ = file.set_modified(at);
    }
    Ok(())
}
/// A list without a line is no list.
fn put_list(path: &Path, text: &str) -> Result<(), String> {
    if text.trim().is_empty() {
        gone(path)
    } else {
        files::write(path, text).map_err(fail)
    }
}
/// The file with these entries. An AGENTS.md without a word would hide the file of another client.
fn put(path: &Path, text: &str, entries: &[Entry]) -> Result<(), String> {
    let new = block::write(text, entries);
    if new.is_empty() && path.file_name().is_some_and(|n| n == "AGENTS.md") {
        return gone(path);
    }
    files::write(path, &new).map_err(fail)
}
/// Windows keeps some names for itself, the list has its own, and the rest are commands of
/// `freehand memory`.
const KEPT: [&str; 10] =
    ["con", "prn", "aux", "nul", "memory", "find", "add", "change", "remove", "own"];
/// A name that no file in this folder has yet.
fn free(dir: &Path, title: &str) -> (String, PathBuf) {
    let own = slug(title);
    let kept = KEPT.contains(&&*own);
    let own = if kept { format!("{own}-note") } else { own };
    let names = std::iter::once(own.clone()).chain((2..).map(|n| format!("{own}-{n}")));
    let mut all = names.map(|name| (dir.join(format!("{name}.md")), name));
    let (path, name) = all.find(|(path, _)| !path.exists()).expect("there is always one more");
    (name, path)
}
impl Work<'_> {
    /// Brings a new memory to each of these clients.
    fn add(&mut self, place: &Place, clients: &[Client], want: &Want) -> Result<(), String> {
        let ways = self.index.ways(place);
        let mut told = Vec::new();
        let mut noted = false;
        for client in clients {
            let Some(way) = ways.get(client) else { continue };
            let file = PathBuf::from(&way.file);
            match way.how {
                // One note is enough for everybody who shares them.
                Way::Note if noted => {}
                Way::Note => {
                    noted = true;
                    self.add_note(&file, want)?;
                }
                Way::Rule => {
                    let (name, path) = free(&file, &want.head());
                    let text = self.compose(&name, want);
                    self.create(path, &text)?;
                }
                Way::Entry | Way::Shared => self.enter(&file, None, Some(want.entry()))?,
                Way::Later => {
                    let folder = place.folder.as_deref();
                    let later =
                        clients::own(*client).later(folder, want.kind, &want.head(), want.text);
                    let Some((name, text)) = later else { continue };
                    self.create(file.join(name), &text)?;
                }
                Way::Told => told.push(*client),
                Way::None => {}
            }
        }
        if !told.is_empty() {
            self.tell(&place.id, None, told, want);
        }
        Ok(())
    }
    fn compose(&self, name: &str, want: &Want) -> String {
        notes::compose(name, want, &self.by, &self.when)
    }
    fn create(&mut self, path: PathBuf, text: &str) -> Result<(), String> {
        if path.exists() {
            return Err(CHANGED.into());
        }
        files::write(&path, text).map_err(fail)?;
        self.back.push(Back::File { path, before: None, after: Some(hash(&[text])) });
        Ok(())
    }
    fn rewrite(&mut self, path: &Path, make: impl Fn(&str) -> String) -> Result<bool, String> {
        let before = files::now(path).map_err(fail)?.ok_or(GONE)?;
        let text = make(&before);
        if text == before {
            return Ok(false);
        }
        files::write(path, &text).map_err(fail)?;
        let after = Some(hash(&[&text]));
        self.back.push(Back::File { path: path.into(), before: Some(before), after });
        Ok(true)
    }
    fn delete(&mut self, path: &Path) -> Result<(), String> {
        let before = files::now(path).map_err(fail)?;
        gone(path)?;
        self.back.push(Back::File { path: path.into(), before, after: None });
        Ok(())
    }
    fn add_note(&mut self, dir: &Path, want: &Want) -> Result<(), String> {
        let (name, path) = free(dir, &want.head());
        let text = self.compose(&name, want);
        self.create(path, &text)?;
        self.list(dir, &name, Some(index::line_of(&name, &want.head(), &want.hook())))
    }
    /// Writes the line that leads to a note, or takes it away.
    pub fn list(&mut self, dir: &Path, name: &str, line: Option<String>) -> Result<(), String> {
        let path = dir.join("MEMORY.md");
        let old = files::now(&path).map_err(fail)?.unwrap_or_default();
        let before = index::find(&old, name);
        let text = index::with(&old, name, line.as_deref(), None);
        if text == old {
            return Ok(());
        }
        put_list(&path, &text)?;
        self.back.push(Back::Line { path, name: name.to_owned(), before });
        Ok(())
    }
    fn enter(
        &mut self,
        path: &Path,
        old: Option<&Entry>,
        new: Option<Entry>,
    ) -> Result<(), String> {
        let text = files::now(path).map_err(fail)?.unwrap_or_default();
        let mut all = block::read(&text);
        let at = old.and_then(|o| all.iter().position(|e| e.is(o)));
        let before = at.map(|i| all[i].clone());
        if before == new {
            return Ok(());
        }
        match (at, &new) {
            (Some(i), Some(new)) => all[i] = new.clone(),
            (Some(i), None) => {
                all.remove(i);
            }
            (None, Some(new)) if !all.iter().any(|e| e.is(new)) => all.push(new.clone()),
            _ => return Ok(()),
        }
        put(path, &text, &all)?;
        if let Some(new) = &new {
            let mut there: Vec<String> = all.iter().map(|e| same(&e.text)).collect();
            let entries = self.index.items.iter().filter(|i| i.how == How::Entry);
            there.extend(entries.map(|i| same(&self.index.said(i))));
            kept::note(&self.index.at.kept, &same(&new.text), now(), &there);
        }
        self.back.push(Back::Entry { path: path.into(), before, after: new });
        Ok(())
    }
    fn tell(&mut self, agent: &str, old: Option<&Item>, clients: Vec<Client>, want: &Want) {
        let at = now();
        let before = old.and_then(|i| self.index.at.told.iter().find(|t| t.id == i.id)).cloned();
        let id = before.as_ref().map(|t| t.id.clone());
        let id = id.unwrap_or_else(|| hash(&[want.text, &at.to_string()])[..12].to_owned());
        let told = Told {
            agent: agent.to_owned(),
            id: id.clone(),
            title: want.title.map(str::to_owned),
            text: want.text.to_owned(),
            kind: want.kind,
            clients,
            at,
        };
        let same = |t: &Told| {
            (&t.title, &t.text, t.kind, &t.clients)
                == (&told.title, &told.text, told.kind, &told.clients)
        };
        if before.as_ref().is_some_and(same) {
            return;
        }
        self.back.push(Back::Told { before, after: Some((agent.to_owned(), id)) });
        self.done.tell.push(told);
    }
    /// `lost` says that nothing leads to a note. Saving it is enough to put it on the list.
    fn change(&mut self, item: &Item, want: &Want, titled: bool, lost: bool) -> Result<(), String> {
        let head = want.head();
        match item.how {
            How::Note | How::Helper | How::Rule => {
                let title = titled.then_some(head.as_str());
                let first = |t: &str| same(t.trim().split("\n\n").next().unwrap_or_default());
                let other = first(&self.index.said(item)) != first(want.text);
                let when = self.when.clone();
                let changed = self.rewrite(&item.path, |old| {
                    // The time alone is no change.
                    let same = Note::read(old).body == want.text && item.kind == want.kind;
                    if same && title.is_none() {
                        return old.to_owned();
                    }
                    notes::change(old, want, title, &when)
                })?;
                match want.search.filter(|_| !changed) {
                    Some(words) if item.dir().is_some() => self.find_by(&item.path, words)?,
                    // A rule that keeps its time would not be read again.
                    Some(words) => {
                        self.rewrite(&item.path, |old| notes::found_by(old, words))?;
                    }
                    None => {}
                }
                let new = changed && (titled || other);
                if item.member.is_some() || item.how == How::Rule || !(new || lost) {
                    return Ok(());
                }
                let Some(dir) = item.dir() else { return Ok(()) };
                let list = files::now(&dir.join("MEMORY.md")).map_err(fail)?.unwrap_or_default();
                // What the note says about itself is better than the start of its text.
                let own = item.about.clone().filter(|_| !changed);
                let hook = own.unwrap_or_else(|| want.hook());
                let line = match index::find(&list, &item.name) {
                    Some((_, old)) if new => {
                        index::renamed(&old, &item.name, Some(&head), other.then_some(&*hook))
                    }
                    Some(_) => return Ok(()),
                    None => index::line_of(&item.name, &head, &hook),
                };
                self.list(dir, &item.name, Some(line))
            }
            How::Entry => self.enter(&item.path, Some(&self.entry(item)), Some(want.entry())),
            How::Later => {
                let place = item.places.first().and_then(|p| self.index.place(p));
                let folder = place.and_then(|p| p.folder.clone());
                let client = clients::own(item.clients[0]);
                let later = client.later(folder.as_deref(), want.kind, &head, want.text);
                let (_, text) = later.ok_or(FIXED)?;
                self.rewrite(&item.path, |_| text.clone()).map(|_| ())
            }
            _ => Err(FIXED.into()),
        }
    }
    /// Another text for a memory, and what is said about it where a session sees it first. What is not
    /// given stays: a title that repeats the start of the text follows it, as everywhere. `found_by` are
    /// all the words that a search finds it by from now on.
    pub fn better(
        &mut self,
        item: &Item,
        kind: Kind,
        head: &Head,
        text: &str,
        found_by: Option<&str>,
    ) -> Result<(), String> {
        let want = Want { kind, title: head.title.as_deref(), text, search: None };
        match item.how {
            How::Note | How::Helper | How::Rule => {
                let when = self.when.clone();
                let (about, title) = (head.about.as_deref(), head.title.as_deref());
                self.rewrite(&item.path, |old| {
                    let new = notes::better(old, about, title, text, &when);
                    found_by.map_or_else(|| new.clone(), |words| notes::found_by(&new, words))
                })?;
                let Some(dir) = item.dir() else { return Ok(()) };
                let list = files::now(&dir.join("MEMORY.md")).map_err(fail)?.unwrap_or_default();
                let Some((_, line)) = index::find(&list, &item.name) else { return Ok(()) };
                let Some(old) = index::pointers(&line).pop() else { return Ok(()) };
                // A line that only repeats what the note is about goes on doing so.
                let both = item.about.as_ref().is_some_and(|about| same(about) == same(&old.hook));
                let hook = head.line.as_deref().or(about.filter(|_| both));
                let hook = hook.filter(|h| *h != old.hook);
                let title = title.filter(|t| old.title.as_deref() != Some(t));
                if title.is_none() && hook.is_none() {
                    return Ok(());
                }
                self.list(dir, &item.name, Some(index::renamed(&line, &item.name, title, hook)))
            }
            How::Told => {
                let agent = item.places.first().cloned().unwrap_or_default();
                self.tell(&agent, Some(item), item.clients.clone(), &want);
                Ok(())
            }
            _ => self.change(item, &want, false, false),
        }
    }
    /// Lets another note lead to `to` instead of `from`.
    pub fn relink(&mut self, path: &Path, from: &str, to: &str) -> Result<(), String> {
        let new = self.beside(path, |text| index::relinked(text, from, to))?;
        self.back.extend(new.map(|(before, text)| Back::Near {
            path: path.into(),
            before,
            after: hash(&[&text]),
        }));
        Ok(())
    }
    /// Only the words that a search finds a note by. What it says is as old as before.
    pub fn find_by(&mut self, path: &Path, words: &str) -> Result<(), String> {
        let new = self.beside(path, |text| notes::found_by(text, words))?;
        self.back.extend(new.map(|(before, _)| Back::Words {
            path: path.into(),
            before: notes::words_of(&before),
            after: words.to_owned(),
        }));
        Ok(())
    }
    /// A change that is none of what a note says, so it keeps its time. The text before and after it.
    fn beside(
        &self,
        path: &Path,
        make: impl Fn(&str) -> String,
    ) -> Result<Option<(String, String)>, String> {
        let Some(before) = files::now(path).map_err(fail)? else { return Ok(None) };
        let text = make(&before);
        if text == before {
            return Ok(None);
        }
        aside(path, &text)?;
        Ok(Some((before, text)))
    }
    pub fn remove(&mut self, item: &Item) -> Result<(), String> {
        match item.how {
            How::Note | How::Helper => {
                self.delete(&item.path)?;
                if item.member.is_some() {
                    return Ok(());
                }
                item.dir().map_or(Ok(()), |dir| self.list(dir, &item.name, None))
            }
            How::Rule | How::Later => {
                self.delete(&item.path)?;
                // Only goes when it is empty, and only the one that is made here.
                let made = clients::own(item.clients[0]).rules(&self.index.at);
                if let Some(dir) = made.filter(|dir| item.path.parent() == Some(dir)) {
                    let _ = fs::remove_dir(dir);
                }
                Ok(())
            }
            How::Entry => self.enter(&item.path, Some(&self.entry(item)), None),
            How::Told => {
                let before = self.index.at.told.iter().find(|t| t.id == item.id).cloned();
                let agent = item.places.first().cloned().unwrap_or_default();
                self.done.untell.push((agent, item.id.clone()));
                self.back.push(Back::Told { before, after: None });
                Ok(())
            }
            _ => Err(FIXED.into()),
        }
    }
    fn entry(&self, item: &Item) -> Entry {
        Entry { kind: item.kind, title: None, text: self.index.said(item).into_owned() }
    }
}
