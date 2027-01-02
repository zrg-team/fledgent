//! Finds memories by their words, the best one first. SQLite does it (FTS5), with one small index for
//! each project. An index is only a copy: it catches up with the files before each search, and a broken
//! or an old one is made again. No search waits for another program. What belongs to no project has its
//! index only in memory.
//!
//! `npm run eval memory-search` shows what a change here is good for. A search by meaning would be one
//! more table in the same index, with a row of numbers for each note, and its points would be added to
//! `Found::score`, see docs/ui-concepts/team/team.md.
use crate::{
    gist::PREVIEW,
    model::Card,
    state::Index,
    team::project_dir,
    text::{cut, hash, plain, words},
};
use fledgent_secret::clean;
use rayon::prelude::*;
use rusqlite::{params, Connection, ErrorCode, OpenFlags, Result};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::PoisonError,
    time::Duration,
};
use unicode_normalization::char::is_combining_mark;

/// Another number makes all of them again.
const VERSION: i64 = 2;
const SCHEMA: &str = "
    CREATE TABLE notes(id INTEGER PRIMARY KEY, file TEXT NOT NULL UNIQUE, stamp TEXT NOT NULL);
    CREATE VIRTUAL TABLE words USING fts5(title, search, text, tokenize = 'porter unicode61');
    INSERT INTO words(words, rank) VALUES('secure-delete', 1);
";
/// They say nothing about what somebody looks for.
const EMPTY: &str =
    "a an the i to of in on for with is are do does did can may should what which who why how it we my \
     our and or not at by from be has have";
/// SQLite takes these for two words: "deploy" is "deploi" for it, and "deployment" is "deploy". So the
/// other one is looked for, too.
const FORMS: [(&str, &str); 12] = [
    ("yment", "y"),
    ("yments", "y"),
    ("oy", "oyment"),
    ("oys", "oyment"),
    ("oyed", "oyment"),
    ("oying", "oyment"),
    ("pay", "payment"),
    ("paying", "payment"),
    ("ify", "ification"),
    ("ifies", "ification"),
    ("ified", "ification"),
    ("ifying", "ification"),
];
/// More words than these are no question any more.
const MOST: usize = 64;
/// What has less than this part of the points of the best one is only there by chance. The first few are
/// worth a look in any case.
const WEAK: f64 = 0.25;
const FEW: usize = 5;
/// So far apart, words still show in the same part of a text.
const NEAR: usize = 100;
/// The endings of the forms of a word. SQLite knows them for the search, and here it is only about what
/// is shown.
const ENDS: [&str; 9] = ["ments", "ment", "ings", "ing", "ers", "er", "ed", "es", "s"];

/// What somebody looks for.
pub struct Question {
    words: Vec<String>,
    /// The words as they were typed. A memory with all of them is what somebody wants who types more.
    typed: Vec<String>,
    /// The last one, when it may not be complete yet.
    open: Option<String>,
    /// The same words for SQLite. Any of them is enough.
    query: String,
}
/// A memory that has something to do with a question.
pub struct Found {
    /// The number of its card.
    pub at: usize,
    pub score: f64,
    /// Every word is in it, at least as a part of another one.
    pub all: bool,
}

/// Some languages put no spaces between words, so each of their letters is a word of its own here.
fn is_dense(c: char) -> bool {
    c >= '\u{e00}' && c.is_alphanumeric()
}
/// "releases", "released" and "releasing" are the same word here.
fn stem(word: &str) -> &str {
    let is_long = |rest: &&str| rest.chars().count() > 2 && !rest.ends_with("ss");
    let short = ENDS.iter().find_map(|end| word.strip_suffix(end).filter(is_long));
    let own = short.unwrap_or(word);
    let mut last = own.chars().rev();
    let twice = last.next().filter(|c| last.next() == Some(*c) && !"lsz".contains(*c));
    if let Some(c) = twice.filter(|_| short.is_some()) {
        return &own[..own.len() - c.len_utf8()];
    }
    own.strip_suffix(['e', 'y', 'i']).filter(|rest| rest.chars().count() > 3).unwrap_or(own)
}
/// The other form of a word that SQLite takes for another word.
fn other_form(word: &str) -> Option<String> {
    FORMS.iter().find_map(|(end, other)| Some(word.strip_suffix(end)?.to_owned() + other))
}
/// Where a word is after so many of its letters, as `plain` counts them.
fn reach(word: &str, letters: usize) -> usize {
    let mut seen = 0;
    for (at, c) in word.char_indices() {
        let own = plain(c.encode_utf8(&mut [0; 4])).chars().count();
        if seen >= letters && own > 0 {
            return at;
        }
        seen += own;
    }
    word.len()
}
fn apart(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut last = ' ';
    for c in text.chars() {
        if (is_dense(c) && !last.is_whitespace()) || (is_dense(last) && !c.is_whitespace()) {
            out.push(' ');
        }
        out.push(c);
        last = c;
    }
    out
}

impl Question {
    /// `typing` says that the last word may not be complete yet.
    pub fn new(text: &str, typing: bool) -> Self {
        let text = plain(text);
        let is_empty = |word: &&str| EMPTY.split(' ').any(|empty| empty == *word);
        // Without a word that says something, the others are all there is.
        let some = |all: Vec<&str>| {
            let mut full = all.iter().filter(|word| !word.is_empty() && !is_empty(word)).peekable();
            let all: Vec<&str> = if full.peek().is_some() { full.copied().collect() } else { all };
            let mut seen = HashSet::new();
            let once = all.into_iter().filter(|word| !word.is_empty() && seen.insert(*word));
            once.take(MOST).map(str::to_owned).collect::<Vec<_>>()
        };
        let signs = [
            '.', ',', ';', ':', '!', '?', '"', '\'', '(', ')', '“', '”', '…', '。', '、', '「',
            '」',
        ];
        let typed = some(text.split_whitespace().map(|word| word.trim_matches(signs)).collect());
        // Somebody can also look for signs alone.
        let typed = match typed.is_empty() {
            true => text.split_whitespace().map(str::to_owned).collect(),
            false => typed,
        };
        let words = some(text.split(|c: char| !c.is_alphanumeric()).collect());
        let is_open = |word: &&String| word.chars().count() > 1 && text.ends_with(word.as_str());
        let open = words.iter().filter(|_| typing).rfind(is_open).cloned();
        let term = |word: &String| {
            let is_open = open.as_ref() == Some(word);
            let more = !word.contains(is_dense) && (word.chars().count() > 3 || is_open);
            // In quotes, no word means anything else to SQLite.
            let own = format!("\"{}\"{}", apart(word), if more { "*" } else { "" });
            std::iter::once(own).chain(other_form(word).map(|other| format!("\"{other}\"*")))
        };
        let query = words.iter().flat_map(term).collect::<Vec<_>>().join(" OR ");
        Question { typed: typed.iter().map(|word| apart(word)).collect(), open, query, words }
    }
    /// The part of one of these texts that has most of the words. When none of them has any, it is the
    /// start of the first one that says something.
    pub fn part(&self, texts: &[&str]) -> String {
        let mut best = (0, "", 0);
        for text in texts.iter().filter(|text| !text.is_empty()) {
            let (count, at) = self.place(text);
            if count > best.0 || best.1.is_empty() {
                best = (count, text, at);
            }
        }
        let (_, text, at) = best;
        if text[..at].chars().count() < 80 {
            return cut(text, PREVIEW);
        }
        // Starts with a whole word a little before it.
        let start = text[..at].char_indices().rev().nth(50).map_or(0, |(i, _)| i);
        let start = text[start..at].find(' ').map_or(start, |i| start + i + 1);
        "…".to_owned() + &cut(&text[start..], PREVIEW)
    }
    /// So many of the words stand together in a text, and where.
    fn place(&self, text: &str) -> (usize, usize) {
        let all = self.places(text);
        let mut best = (0, 0);
        for (i, (at, ..)) in all.iter().enumerate() {
            let near = all[i..].iter().take_while(|(from, ..)| from - at < NEAR);
            let count = near.map(|(.., word)| *word).collect::<HashSet<_>>().len();
            if count > best.0 {
                best = (count, *at);
            }
        }
        best
    }
    /// Where the words are in a text, as a page counts its letters.
    pub fn marks(&self, text: &str) -> Vec<(usize, usize)> {
        let units = |part: &str| part.encode_utf16().count();
        let (mut out, mut last, mut before) = (vec![], 0, 0);
        for (from, to, _) in self.places(text) {
            if from >= last {
                let start = before + units(&text[last..from]);
                before = start + units(&text[from..to]);
                last = to;
                out.push((start, before));
            }
        }
        out
    }
    /// The start and the end of each word that fits, with the number of the word that was asked for. A
    /// word in another form counts as a whole, and a longer one as far as it was typed. What is no word
    /// here can still be a part of one.
    fn places(&self, text: &str) -> Vec<(usize, usize, usize)> {
        let is_sign = |c: char| !c.is_alphanumeric() && !is_combining_mark(c);
        let (mut own, mut at) = (Vec::new(), 0);
        for part in text.split_inclusive(is_sign) {
            let word = part.trim_end_matches(is_sign);
            if !word.is_empty() {
                own.push((at, word, plain(word)));
            }
            at += part.len();
        }
        let mut all = Vec::new();
        for (i, word) in self.words.iter().enumerate() {
            let (count, short, form) = (word.chars().count(), stem(word), other_form(word));
            let before = all.len();
            for (at, own, letters) in own.iter().filter(|_| !word.contains(is_dense)) {
                let is_form = stem(letters) == short
                    || form.as_ref().is_some_and(|form| letters.starts_with(form.as_str()));
                if is_form {
                    all.push((*at, at + own.len(), i));
                } else if (count > 3 || self.is_open(word)) && letters.starts_with(word.as_str()) {
                    all.push((*at, at + reach(own, count), i));
                }
            }
            if all.len() > before || (count < 3 && !word.contains(is_dense)) {
                continue;
            }
            for (at, own, letters) in &own {
                let Some(from) = letters.find(word.as_str()) else { continue };
                let from = letters[..from].chars().count();
                all.push((at + reach(own, from), at + reach(own, from + count), i));
            }
        }
        all.sort_unstable_by_key(|(from, to, _)| (*from, std::cmp::Reverse(*to)));
        all
    }
    /// Whether somebody is still typing this word.
    fn is_open(&self, word: &str) -> bool {
        self.open.as_deref() == Some(word)
    }
}

/// Without those that are only there by chance. The best one is the first.
pub fn strong(found: &[Found]) -> impl Iterator<Item = &Found> {
    let least = found.first().map_or(0.0, |best| best.score * WEAK);
    found.iter().enumerate().filter(move |(i, f)| *i < FEW || f.score >= least).map(|(_, f)| f)
}

fn open(path: &Path) -> Result<Connection> {
    let flags = OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(Duration::ZERO)?;
    // The text of a note that is gone does not stay in the file.
    db.execute_batch("PRAGMA secure_delete = ON")?;
    if db.query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))? != VERSION {
        db.execute_batch(&format!(
            "BEGIN IMMEDIATE;
             DROP TABLE IF EXISTS words;
             DROP TABLE IF EXISTS notes;
             {SCHEMA}
             PRAGMA user_version = {VERSION};
             COMMIT"
        ))?;
    }
    Ok(db)
}
fn in_memory() -> Result<Connection> {
    let db = Connection::open_in_memory()?;
    db.execute_batch(SCHEMA)?;
    Ok(db)
}
fn is_broken(error: &rusqlite::Error) -> bool {
    matches!(error.sqlite_error_code(), Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase))
}
/// A text as an index has it. A password in it is not copied.
fn searched(text: &str) -> String {
    apart(&plain(&clean(text)))
}

impl Index {
    /// Where the index of a project is. None for what belongs to no project.
    fn index_of(&self, place: &str) -> Option<PathBuf> {
        let project = self.at.projects.iter().find(|p| p.id == place)?;
        Some(project_dir(&self.at, project)?.join("index.db"))
    }
    /// The memories that have something to do with a question, the best first, in one place or in all of
    /// them. `may` says which cards can be among them.
    pub fn best(
        &self,
        question: &Question,
        place: Option<&str>,
        may: impl Fn(usize) -> bool + Sync,
    ) -> Vec<Found> {
        let projects: HashSet<&str> = self.at.projects.iter().map(|p| p.id.as_str()).collect();
        // Where an index is asks the disk, so that is not done for a project that nobody asks about.
        let may_be = |id: &str| place.is_none_or(|place| place == id) || !projects.contains(id);
        let places = self.places.par_iter().filter(|p| may_be(&p.id));
        let places: Vec<_> = places.map(|p| (self.index_of(&p.id), self.numbers(&p.id))).collect();
        let (mut kept, mut loose) = (Vec::new(), Vec::new());
        for (file, cards) in places {
            match file {
                Some(file) => kept.push((file, cards)),
                None => loose.extend(cards),
            }
        }
        let own = kept.par_iter().flat_map_iter(|(file, cards)| self.kept(file, question, cards));
        let mut found: Vec<Found> = own.collect();
        let is_here = |at: usize| place.is_none_or(|id| self.cards[at].place == id);
        if loose.iter().any(|at| is_here(*at)) {
            found.extend(self.loose(question, &loose).into_iter().filter(|f| is_here(f.at)));
        }
        found.retain(|f| may(f.at));
        // Of equal ones, the own note of a member comes first, then the newest. The cards are sorted by
        // time already.
        let own = |f: &Found| (self.cards[f.at].member.is_none(), f.at);
        found.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| own(a).cmp(&own(b))));
        found
    }
    /// What the index of a project says.
    fn kept(&self, file: &Path, question: &Question, cards: &[usize]) -> Vec<Found> {
        if cards.is_empty() && !file.exists() {
            return vec![];
        }
        let ask = || open(file).and_then(|mut db| self.ask(&mut db, question, cards));
        let there = file.parent().is_some_and(|dir| fs::create_dir_all(dir).is_ok());
        let found = there.then(ask).and_then(|found| match found {
            Err(e) if is_broken(&e) => {
                let _ = fs::remove_file(file.with_extension("db-journal"));
                fs::remove_file(file).ok().and_then(|()| ask().ok())
            }
            found => found.ok(),
        });
        // Another program is writing to it. This time it works without it.
        let once = || in_memory().and_then(|mut db| self.ask(&mut db, question, cards));
        found.or_else(|| once().ok()).unwrap_or_default()
    }
    /// The same for everything that belongs to no project. To look at a folder leaves nothing on the
    /// disk.
    fn loose(&self, question: &Question, cards: &[usize]) -> Vec<Found> {
        let mut index = self.loose.lock().unwrap_or_else(PoisonError::into_inner);
        let found = index.take().map_or_else(in_memory, Ok).and_then(|mut db| {
            let found = self.ask(&mut db, question, cards)?;
            *index = Some(db);
            Ok(found)
        });
        found.unwrap_or_default()
    }
    /// A note that was deleted leaves the index at once, and not only with the next search.
    pub fn unlist(&self, place: &str) {
        let Some(file) = self.index_of(place).filter(|file| file.exists()) else { return };
        let done = open(&file).and_then(|mut db| {
            let work = db.transaction()?;
            self.catch_up(&work, self.numbers(place))?;
            work.commit()
        });
        if done.is_err() {
            let _ = fs::remove_file(file);
        }
    }
    fn ask(&self, db: &mut Connection, question: &Question, cards: &[usize]) -> Result<Vec<Found>> {
        let work = db.transaction()?;
        let cards = self.catch_up(&work, cards)?;
        let mut scores: HashMap<i64, f64> = HashMap::new();
        if !question.query.is_empty() {
            // The title and the names count twice. For SQLite, the best one has the lowest number.
            let mut ask = work.prepare(
                "SELECT rowid, -bm25(words, 2.0, 1.0, 1.0) FROM words WHERE words MATCH ?",
            )?;
            let rows = ask.query_map([&question.query], |row| Ok((row.get(0)?, row.get(1)?)))?;
            scores = rows.collect::<Result<_>>()?;
        }
        let mut found = Vec::with_capacity(scores.len());
        let mut ask = work.prepare("SELECT rowid, title, search, text FROM words")?;
        let mut rows = ask.query([])?;
        while let Some(row) = rows.next()? {
            let id: i64 = row.get(0)?;
            let mut parts = [""; 3];
            for (i, part) in parts.iter_mut().enumerate() {
                *part = row.get_ref(i + 1)?.as_str()?;
            }
            let has = |word: &String| parts.iter().any(|part| part.contains(word));
            let all = !question.typed.is_empty() && question.typed.iter().all(has);
            let score = scores.get(&id).copied();
            if let Some(at) = cards.get(&id).filter(|_| all || score.is_some()) {
                found.push(Found { at: *at, score: score.unwrap_or(0.0), all });
            }
        }
        drop(rows);
        drop(ask);
        work.commit()?;
        Ok(found)
    }
    /// Brings an index up to date, and says which card each of its notes is.
    fn catch_up(&self, db: &Connection, cards: &[usize]) -> Result<HashMap<i64, usize>> {
        let mut ask = db.prepare("SELECT file, id, stamp FROM notes")?;
        let row = |row: &rusqlite::Row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?)));
        let mut old: HashMap<String, (i64, String)> =
            ask.query_map([], row)?.collect::<Result<_>>()?;
        let mut ids = HashMap::with_capacity(cards.len());
        let (mut new, mut gone) = (vec![], vec![]);
        for at in cards {
            let card = &self.cards[*at];
            // The same file can count for two places.
            let file = format!("{}/{}", card.place, card.id);
            // Each place where it is stored can have a name and search words of its own.
            let mut parts = vec![&*card.mark];
            for item in card.items.iter().map(|i| &self.items[*i]) {
                parts.extend([&*item.name, item.about.as_deref().unwrap_or_default()]);
                parts.push(item.search.as_deref().unwrap_or_default());
            }
            let stamp = hash(&parts);
            match old.remove(&file) {
                Some((id, before)) if before == stamp => {
                    ids.insert(id, *at);
                    continue;
                }
                Some((id, _)) => gone.push(id),
                None => {}
            }
            new.push((*at, file, stamp));
        }
        gone.extend(old.into_values().map(|(id, _)| id));
        for id in gone {
            db.execute("DELETE FROM words WHERE rowid = ?", [id])?;
            db.execute("DELETE FROM notes WHERE id = ?", [id])?;
        }
        if new.is_empty() {
            return Ok(ids);
        }
        let firsts: Vec<_> = new.iter().map(|(at, ..)| self.first(&self.cards[*at])).collect();
        let texts = self.each(&firsts, |_, text| searched(&words(text)));
        let mut note = db.prepare("INSERT INTO notes(file, stamp) VALUES(?, ?)")?;
        let mut word =
            db.prepare("INSERT INTO words(rowid, title, search, text) VALUES(?, ?, ?, ?)")?;
        for ((at, file, stamp), text) in new.into_iter().zip(texts) {
            let (title, search) = self.labels(&self.cards[at]);
            note.execute([file, stamp])?;
            let id = db.last_insert_rowid();
            word.execute(params![id, searched(&title), searched(&search), text])?;
            ids.insert(id, at);
        }
        Ok(ids)
    }
    /// The title and the names of a memory, and what it says that it is about, with its search words.
    fn labels(&self, card: &Card) -> (String, String) {
        let (mut title, mut search) = (vec![&*card.title], vec![]);
        for item in card.items.iter().map(|i| &self.items[*i]) {
            title.push(&item.name);
            search.extend(item.about.as_deref());
            search.extend(item.search.as_deref());
        }
        (title.join("\n"), search.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_question_has_no_words_without_a_meaning() {
        let q = Question::new("Can I release the app on Friday?", false);
        assert_eq!(q.typed, ["release", "app", "friday"]);
        assert_eq!(q.query, "\"release\"* OR \"app\" OR \"friday\"*");
        // When there is nothing else, they count.
        assert_eq!(Question::new("how to", false).query, "\"how\" OR \"to\"");
        assert_eq!(Question::new("", true).query, "");
        assert_eq!(Question::new("=>", true).typed, ["=>"]);
        assert_eq!(Question::new("!!", true).typed, ["!!"]);
    }
    #[test]
    fn a_word_that_is_still_typed_stands_for_longer_ones() {
        assert_eq!(Question::new("map ve", true).query, "\"map\" OR \"ve\"*");
        assert_eq!(Question::new("map ve", false).query, "\"map\" OR \"ve\"");
        assert_eq!(Question::new("map ve ", true).query, "\"map\" OR \"ve\"");
        assert_eq!(Question::new("map v", true).query, "\"map\" OR \"v\"");
    }
    #[test]
    fn other_forms_are_looked_for_when_sqlite_does_not_know_them() {
        let query = |word: &str| Question::new(word, false).query;
        assert_eq!(query("deploy"), "\"deploy\"* OR \"deployment\"*");
        assert_eq!(query("Deployments"), "\"deployments\"* OR \"deploy\"*");
        assert_eq!(query("notify"), "\"notify\"* OR \"notification\"*");
        assert_eq!(query("key"), "\"key\"");
    }
    #[test]
    fn a_language_without_spaces_is_taken_apart() {
        assert_eq!(apart("通知の音 off"), "通 知 の 音 off");
        assert_eq!(apart("rust言語x"), "rust 言 語 x");
        let q = Question::new("音を消す Rust言語", false);
        assert_eq!(q.query, "\"音 を 消 す\" OR \"rust 言 語\"");
        assert_eq!(Question::new("ตั้งค่า", true).query, "\"ต ง ค า\"");
    }
    #[test]
    fn whole_words_and_their_forms_are_marked() {
        let marked = |question: &str, text: &str| {
            let units: Vec<u16> = text.encode_utf16().collect();
            let part = |(a, b): (usize, usize)| String::from_utf16(&units[a..b]).unwrap();
            let marks = Question::new(question, true).marks(text);
            marks.into_iter().map(part).collect::<Vec<_>>()
        };
        let text = "Going back keeps the place in a list. How a version goes out 🚀 Versions wait.";
        assert_eq!(marked("how do i ship a new version", text), ["version", "Versions"]);
        assert_eq!(
            marked("releases", "Releasing a release, released"),
            ["Releasing", "release", "released"]
        );
        assert_eq!(marked("deploy", "A deployment and Deploys"), ["deployment", "Deploys"]);
        assert_eq!(marked("notify", "Notifications"), ["Notifications"]);
        assert_eq!(marked("stopped run ", "Stop running it at runtime"), ["Stop", "running"]);
        // Only what was typed of a longer word, also when it is not complete yet.
        assert_eq!(marked("sett", "Settings"), ["Sett"]);
        assert_eq!(marked("map ve", "the Mapped map version"), ["Mapped", "map", "ve"]);
        assert_eq!(marked("boarding", "the onboarding"), ["boarding"]);
        assert_eq!(marked("api", "The API of rapid"), ["API"]);
        // Accents and other scripts.
        assert_eq!(marked("duong dan", "🚀 Đường dẫn mới"), ["Đường", "dẫn"]);
        assert_eq!(marked("đườ", "Con đường"), ["đườ"]);
        assert_eq!(marked("消す", "通知の音を消す設定"), ["消す"]);
        assert_eq!(marked("ตั้งค่า", "อยู่ในหน้าตั้งค่า"), ["ตั้งค่า"]);
        assert_eq!(marked("nothing", ""), [""; 0]);
    }
    #[test]
    fn the_part_has_most_of_the_words() {
        let q = Question::new("release friday", false);
        let far = "Nothing here says it. ".repeat(12);
        let text = format!("Release notes come first. {far}No releases on Fridays, please.");
        assert!(q.part(&[&text]).starts_with('…'));
        assert!(q.part(&[&text]).ends_with("No releases on Fridays, please."));
        assert_eq!(q.part(&["About the team", "No word"]), "About the team");
        assert_eq!(q.part(&["About the team", "On friday"]), "On friday");
        assert_eq!(q.part(&["", "Only this"]), "Only this");
        assert_eq!(q.part(&[]), "");
    }
}
