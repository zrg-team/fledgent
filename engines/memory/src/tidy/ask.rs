//! What a model is asked about the notes of one place, and what may come of its answers. Nothing here
//! changes a note.
//!
//! The way of asking goes back to agentdream, see NOTICE.md. Added to it is what the program can tell
//! by itself: a change is only safe when nothing gets lost and everything new in it is proven.
use super::{
    facts::{self, Text},
    near::Near,
    parts::{apart, edited, whole, Edit},
    Asked, Fact, New, Proposal, What,
};
use fledgent_secret::Secrets;
use crate::{model::Head, text::hash};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Deserializer, Value};
use std::{
    collections::{BTreeSet, HashMap, HashSet},
    sync::LazyLock,
};

/// The rules that go with each question.
pub const FIND: &str = include_str!("find.md");
const CHECK: &str = include_str!("check.md");
/// So many letters at most go into one question. A model overlooks more in a longer one.
pub const QUESTION: usize = 160_000;
/// So many questions at most for one look. What does not fit comes first the next time.
pub const QUESTIONS: usize = 6;
/// A smaller store is always read as a whole. In a larger one, only the closest notes go with a new one.
const SMALL: usize = 24_000;
const NEAR: usize = 10;
/// A shorter quote proves nothing.
const QUOTE: usize = 8;
/// Below this, a change is never made without the user.
const SURE: f64 = 0.75;

#[derive(Debug, Serialize)]
pub struct Request {
    /// The same question always has the same one.
    pub id: String,
    pub prompt: String,
}
#[derive(Debug)]
pub enum Step<T> {
    /// What has to be asked now, and how many questions can come after it.
    Ask {
        requests: Vec<Request>,
        more: usize,
    },
    Done(T),
}
impl<T> Step<T> {
    /// The questions of this step.
    pub fn open(self) -> (Vec<Request>, usize) {
        match self {
            Self::Ask { requests, more } => (requests, more),
            Self::Done(_) => (vec![], 0),
        }
    }
}
/// What is known so far, and the language in which the user reads.
pub struct Said<'a> {
    pub language: &'a str,
    /// Each question and its answer. One that nobody can read is none, so its question comes again.
    pub answers: &'a HashMap<String, String>,
    /// These never get an answer, and then the others have to do.
    pub skipped: &'a HashSet<String>,
}
/// What came of all answers.
#[derive(Debug, Default)]
pub struct Found {
    /// The notes that were compared.
    pub looked: Vec<String>,
    /// Those that were not, because a question about them stayed without an answer.
    pub missed: Vec<String>,
    /// What can be better.
    pub proposals: Vec<Proposal>,
}

/// A note without its secrets.
pub struct Entry<'a> {
    pub id: &'a str,
    at: &'a str,
    new: bool,
    pub title: String,
    head: Head,
    text: String,
    /// All of it, as the model sees it.
    pub all: String,
}
impl<'a> Entry<'a> {
    /// None when it cannot be shown to a model.
    pub fn of(note: &'a Asked, secrets: &mut Secrets) -> Option<Self> {
        let mut hide = |t: Option<&str>| t.map(|t| secrets.hide(t).ok_or(())).transpose().ok();
        let [title, line, about] = note.head.parts();
        let head = Head { title: hide(title)?, line: hide(line)?, about: hide(about)? };
        let (title, text) = (hide(Some(&note.title))??, hide(Some(&note.text))??);
        let all = whole(&head, &text);
        let fits = !text.trim().is_empty() && all.chars().count() < QUESTION / 2;
        fits.then_some(Self { id: &note.id, at: &note.at, new: note.new, title, head, text, all })
    }
    fn letters(&self) -> usize {
        self.all.chars().count() + self.id.len() + 40
    }
    /// The day and the minute.
    fn when(&self) -> String {
        let at: String = self.at.chars().take(16).collect();
        if at.is_empty() {
            "unknown".into()
        } else {
            at.replace('T', " ")
        }
    }
}
/// A change with the numbers of its notes.
struct Draft {
    kind: What,
    /// The first one stays.
    sides: Vec<usize>,
    /// All of it, as it will be.
    all: String,
    new: Option<New>,
    summary: String,
    reason: String,
    proof: Vec<(usize, String)>,
    gone: Vec<Fact>,
    added: Vec<Fact>,
    checked: bool,
    sure: f64,
}

/// The next step. The same notes and answers always lead to the same one, so nobody has to remember
/// anything between two questions.
pub fn next(notes: &[Asked], near: bool, all: &Said) -> Step<Found> {
    let Said { language, answers, skipped } = *all;
    let texts = |n: &'_ Asked| {
        let own = n.head.parts().into_iter().flatten().chain([&*n.text, &*n.title]);
        own.map(str::to_owned).collect::<Vec<_>>()
    };
    let texts: Vec<String> = notes.iter().flat_map(texts).collect();
    let mut secrets = Secrets::of(texts.iter().map(String::as_str));
    let entries: Vec<Entry> = notes.iter().filter_map(|n| Entry::of(n, &mut secrets)).collect();
    // One alone has nothing that it could be compared with.
    let (parts, alone): (Vec<_>, Vec<_>) =
        parts(&entries, near).into_iter().partition(|p| p.len() > 1);
    let few = parts.len() > 1;
    let questions: Vec<_> =
        parts.iter().map(|p| request(find(&entries, p, few, language))).collect();
    let mut looked: BTreeSet<usize> = alone.into_iter().flatten().collect();
    let mut missed: BTreeSet<usize> = BTreeSet::new();
    let mut drafts: Vec<Draft> = Vec::new();
    let mut open = Vec::new();
    let said = |q: &Request| answers.get(&q.id).and_then(|answer| rows(answer, "changes"));
    for (part, question) in parts.iter().zip(questions) {
        if let Some(rows) = said(&question) {
            looked.extend(part);
            rows.into_iter().for_each(|row| take(&mut drafts, &entries, part, row));
        } else if skipped.contains(&question.id) {
            missed.extend(part);
        } else {
            open.push(question);
        }
    }
    if !open.is_empty() {
        return Step::Ask { requests: open, more: 1 };
    }
    let names = |all: &BTreeSet<usize>| all.iter().map(|i| entries[*i].id.to_owned()).collect();
    let asked: usize = parts.iter().map(Vec::len).sum();
    if asked > 0 && missed.len() == asked {
        // Nobody has answered anything, so nobody has looked at any of them.
        return Step::Done(Found { missed: names(&missed), ..Found::default() });
    }
    drafts.retain_mut(|d| compare(d, &entries));
    let mut unsure: Vec<&mut Draft> = drafts.iter_mut().filter(|d| !d.checked).collect();
    if !unsure.is_empty() {
        let question = request(check(&unsure, &entries));
        if let Some(rows) = said(&question) {
            mark(&mut unsure, rows);
        } else if skipped.contains(&question.id) {
            // The user can still read both versions. Without that, somebody has to look again.
            for d in &unsure {
                missed.extend(d.sides.iter().chain(d.proof.iter().map(|(i, _)| i)));
            }
        } else {
            return Step::Ask { requests: vec![question], more: 0 };
        }
    }
    looked.retain(|i| !missed.contains(i));
    let shown: BTreeSet<&str> = entries.iter().map(|e| e.id).collect();
    let (mut looked, missed): (Vec<String>, _) = (names(&looked), names(&missed));
    looked.extend(notes.iter().filter(|n| !shown.contains(&*n.id)).map(|n| n.id.clone()));
    let proposals = drafts.into_iter().map(|d| proposal(d, &entries, &secrets)).collect();
    Step::Done(Found { looked, missed, proposals })
}
pub fn request(prompt: String) -> Request {
    Request { id: hash(&[&prompt]), prompt }
}

/// Which notes go into which question.
fn parts(entries: &[Entry], near: bool) -> Vec<Vec<usize>> {
    let mut all: BTreeSet<usize> = (0..entries.len()).collect();
    let new: Vec<usize> = all.iter().copied().filter(|i| entries[*i].new).collect();
    let letters: usize = entries.iter().map(Entry::letters).sum();
    let some = near && !new.is_empty() && letters > SMALL;
    let mut groups = vec![all.iter().copied().collect()];
    if some || letters > QUESTION {
        let texts: Vec<_> = entries.iter().map(|e| (e.id, &*e.all)).collect();
        let close = Near::new(&texts);
        if some {
            all = close.around(&new, NEAR);
        }
        groups = close.groups(&all);
        // What does not fit any more is still new the next time, and then it is the first.
        groups.sort_by_key(|g| !g.iter().any(|i| entries[*i].new));
    }
    let (mut out, mut used) = (vec![vec![]], 0);
    for group in groups {
        // Those about the same thing stay together, unless they are too many for one question.
        let mut left: usize = group.iter().map(|i| entries[*i].letters()).sum();
        for i in group {
            let own = entries[i].letters();
            if used > 0 && (used + own > QUESTION || left <= QUESTION && used + left > QUESTION) {
                out.push(vec![]);
                used = 0;
            }
            if let Some(part) = out.last_mut() {
                part.push(i);
            }
            used += own;
            left -= own;
        }
    }
    out.truncate(QUESTIONS);
    out
}
/// The name of a language as it can stand in a question.
pub fn language(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric() || " ()-".contains(*c)).take(40).collect()
}
fn find(entries: &[Entry], part: &[usize], few: bool, own: &str) -> String {
    let mut out = FIND.replace("{language}", &language(own)) + "\n# The notes\n";
    let own = || part.iter().map(|i| &entries[*i]);
    if few {
        out += "\nThese are not all notes. The others are looked at in a question of their own.\n";
    }
    let new: Vec<&str> = own().filter(|e| e.new).map(|e| e.id).collect();
    if !new.is_empty() && new.len() < part.len() {
        out += &format!(
            "\nNew or changed since the last time: {}. Start with them: what do they repeat, and what do they make outdated?\n",
            new.join(", ")
        );
    }
    for e in own() {
        let all = e.all.replace('\n', "\n    ");
        out += &format!("\n[{}] {all}\n    (written: {})\n", e.id, e.when());
    }
    out + "\nAnswer with the JSON object now."
}

/// The list with this name in an answer, whatever stands around it.
pub fn rows(answer: &str, name: &str) -> Option<Vec<Value>> {
    static COMMA: LazyLock<Regex> = LazyLock::new(|| Regex::new(r",(\s*[}\]])").unwrap());
    let read = |text: &str| {
        text.match_indices('{').take(20).find_map(|(at, _)| {
            let mut all = Deserializer::from_str(&text[at..]).into_iter::<Value>();
            match all.next()?.ok()?.get_mut(name)?.take() {
                Value::Array(rows) => Some(rows),
                _ => None,
            }
        })
    };
    read(answer).or_else(|| read(&COMMA.replace_all(answer, "$1")))
}
#[derive(Deserialize)]
struct Row {
    #[serde(rename = "type")]
    kind: String,
    targets: Vec<String>,
    edits: Option<Vec<Edit>>,
    evidence: Option<Vec<Quote>>,
    summary: Option<String>,
    reason: Option<String>,
    confidence: Option<Value>,
}
#[derive(Deserialize)]
struct Quote {
    entry: String,
    quote: String,
}
/// Takes in one change of an answer, as far as it holds. A mistake costs only that one.
fn take(drafts: &mut Vec<Draft>, entries: &[Entry], part: &[usize], row: Value) {
    let Ok(row) = serde_json::from_value::<Row>(row) else { return };
    let entry = |id: &str| facts::named(part.iter().map(|i| entries[*i].id), id).map(|n| part[n]);
    let Some(mut sides) = row.targets.iter().map(|t| entry(t)).collect::<Option<Vec<_>>>() else {
        return;
    };
    let mut seen = BTreeSet::new();
    sides.retain(|i| seen.insert(*i));
    let kind = match &*row.kind {
        "merge" if sides.len() > 1 => What::Merge,
        "update" if !sides.is_empty() => What::Update,
        "conflict" if sides.len() > 1 => What::Conflict,
        _ => return,
    };
    let quote = |q: Quote| {
        let (i, said) = (entry(&q.entry)?, facts::words(&q.quote));
        let there = facts::words(&entries[i].all).windows(said.len().max(1)).any(|w| w == said);
        let long = said.join(" ").chars().count() >= QUOTE;
        (there && long).then(|| (i, q.quote.trim().to_owned()))
    };
    let proof: Vec<_> = row.evidence.into_iter().flatten().filter_map(quote).collect();
    let edits = row.edits.unwrap_or_default();
    let said = |t: Option<String>| t.unwrap_or_default().trim().to_owned();
    let (summary, reason) = (said(row.summary), said(row.reason));
    let sure = match row.confidence {
        Some(Value::String(t)) => t.trim().parse().unwrap_or(0.0),
        Some(v) => v.as_f64().unwrap_or(0.0),
        None => 0.0,
    };
    if kind != What::Conflict {
        let used = drafts
            .iter_mut()
            .find(|d| d.kind != What::Conflict && d.sides.iter().any(|i| sides.contains(i)));
        if let Some(d) = used {
            // Two sentences of the same note belong into one change. Anything else would be made
            // to a note that is not there any more.
            if (d.kind, kind) == (What::Update, What::Update) && d.sides == sides {
                if let Some(all) = edited(&d.all, &edits) {
                    d.all = all;
                    d.proof.extend(proof);
                    d.summary = format!("{} {summary}", d.summary).trim().to_owned();
                    d.reason = format!("{} {reason}", d.reason).trim().to_owned();
                    d.sure = d.sure.min(sure);
                }
            }
            return;
        }
    }
    let Some(all) = edited(&entries[sides[0]].all, &edits) else { return };
    let (gone, added) = (vec![], vec![]);
    let checked = true;
    drafts.push(Draft {
        kind,
        sides,
        all,
        new: None,
        summary,
        reason,
        proof,
        gone,
        added,
        checked,
        sure,
    });
}

/// Finds every statement that a change takes away or adds. False when it changes nothing.
fn compare(d: &mut Draft, entries: &[Entry]) -> bool {
    if d.kind == What::Conflict {
        return true;
    }
    let new = apart(&d.all, &entries[d.sides[0]].head);
    let own: BTreeSet<String> = d.sides.iter().map(|i| facts::name(entries[*i].id)).collect();
    // The title of a note that goes is no statement.
    let old = d.sides.iter().enumerate().map(|(n, i)| {
        let e = &entries[*i];
        Text::new(&e.head, &e.text, n == 0)
    });
    let old: Vec<Text> = old.collect();
    let now = Text::new(&new.head, &new.text, true);
    let fact = |note, (part, text): &(&str, String)| Fact {
        note,
        part: (*part).to_owned(),
        text: text.clone(),
        doubt: false,
    };
    for (n, text) in old.iter().enumerate() {
        let gone = text.facts.iter().filter(|(_, f)| !now.says(f, &own));
        d.gone.extend(gone.map(|f| fact(Some(n), f)));
    }
    let added = now.facts.iter().filter(|(_, f)| !old.iter().any(|t| t.says(f, &own)));
    d.added.extend(added.map(|f| fact(None, f)));
    let empty = new.text.is_empty();
    d.new = Some(new);
    d.checked = d.gone.is_empty() && d.added.is_empty();
    !empty && (!d.checked || d.sides.len() > 1)
}
fn check(changes: &[&mut Draft], entries: &[Entry]) -> String {
    let mut out = CHECK.to_owned();
    let list = |rows: Vec<String>| match rows.is_empty() {
        true => "    (nothing)\n".to_owned(),
        false => rows.iter().map(|r| format!("    {r}\n")).collect(),
    };
    let from = |i: usize| format!("(from \"{}\", {})", entries[i].title, entries[i].when());
    for (n, d) in changes.iter().enumerate() {
        let new = d.new.as_ref().map(|n| whole(&n.head, &n.text)).unwrap_or_default();
        let rows = |facts: &[Fact]| {
            let row = |(i, f): (usize, &Fact)| {
                let from = f.note.map(|n| " ".to_owned() + &from(d.sides[n])).unwrap_or_default();
                format!("{}. {}{from}", i + 1, f.text)
            };
            list(facts.iter().enumerate().map(row).collect())
        };
        let proof = d.proof.iter().map(|(i, quote)| format!("\"{quote}\" {}", from(*i)));
        out += &format!(
            "\n## Change {}\nNEW:\n    {}\nGONE:\n{}ADDED:\n{}PROOF:\n{}",
            n + 1,
            new.replace('\n', "\n    "),
            rows(&d.gone),
            rows(&d.added),
            list(proof.collect()),
        );
    }
    out + "\nAnswer with the JSON object now."
}
/// Takes in the second answer. A change that it does not name, or not in the right way, stays unchecked.
fn mark(changes: &mut [&mut Draft], rows: Vec<Value>) {
    #[derive(Deserialize)]
    struct Row {
        change: usize,
        lost: Vec<usize>,
        unproven: Vec<usize>,
    }
    for row in rows {
        let Ok(Row { change, lost, unproven }) = serde_json::from_value(row) else { continue };
        let Some(d) = change.checked_sub(1).and_then(|n| changes.get_mut(n)) else { continue };
        let fits = |all: &[usize], of: &[Fact]| all.iter().all(|n| (1..=of.len()).contains(n));
        d.checked = fits(&lost, &d.gone) && fits(&unproven, &d.added);
        if d.checked {
            lost.iter().for_each(|n| d.gone[n - 1].doubt = true);
            unproven.iter().for_each(|n| d.added[n - 1].doubt = true);
        }
    }
}
/// Whether it can be made without the user.
fn is_safe(d: &Draft, entries: &[Entry]) -> bool {
    let doubt = d.gone.iter().chain(&d.added).any(|f| f.doubt);
    if d.kind == What::Conflict || d.sure < SURE || !d.checked || doubt {
        return false;
    }
    // Only a note that is not older can make another one outdated.
    let newer = |n: &usize| {
        let old = d.sides[*n];
        d.proof.iter().any(|(i, _)| *i != old && entries[*i].at >= entries[old].at)
    };
    let mut changed: BTreeSet<usize> = d.gone.iter().filter_map(|f| f.note).collect();
    if changed.is_empty() {
        changed.insert(0);
    }
    d.kind == What::Merge || changed.iter().all(newer)
}
/// The change with the names of its notes, and with the secrets that only this computer knows.
fn proposal(d: Draft, entries: &[Entry], secrets: &Secrets) -> Proposal {
    let safe = is_safe(&d, entries);
    let show = |t: &str| secrets.show(t);
    let part = |p: Option<&str>| p.map(show);
    let facts =
        |all: Vec<Fact>| all.into_iter().map(|f| Fact { text: show(&f.text), ..f }).collect();
    Proposal {
        kind: d.kind,
        notes: d.sides.iter().map(|i| entries[*i].id.to_owned()).collect(),
        new: d.new.map(|n| {
            let [title, line, about] = n.head.parts().map(part);
            New { head: Head { title, line, about }, text: show(&n.text) }
        }),
        summary: show(&d.summary),
        reason: show(&d.reason),
        gone: facts(d.gone),
        added: facts(d.added),
        proof: d.proof.iter().map(|(i, q)| (entries[*i].id.to_owned(), show(q))).collect(),
        checked: d.checked,
        safe,
    }
}
#[cfg(test)]
mod tests;
