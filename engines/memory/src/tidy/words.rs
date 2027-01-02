//! The question for words that somebody could type who looks for a note, and what comes of the answer.
//!
//! A search compares words, so it finds a note about a "beep" for "sound" only when somebody has
//! written that down. An agent can do this for all notes at once.
use super::{
    ask::{request, rows, Entry, Said, Step, QUESTIONS},
    facts,
    Asked, Effort,
};
use fledgent_secret::{has, Secrets};
use crate::{notes::searched, text::plain};
use serde::Deserialize;
use serde_json::Value;

const ASK: &str = include_str!("words.md");
/// So many notes go into one question. The answer has a line for each of them.
const NOTES: usize = 80;
/// What a note is about stands at its start.
const LETTERS: usize = 1_400;
/// About so many letters an answer has for one note.
const ANSWER: usize = 280;

/// What came of all answers.
#[derive(Debug, Default)]
pub struct Named {
    /// The notes of the questions that have an answer, also those that it has no words for.
    pub asked: Vec<String>,
    /// Those of the others.
    pub missed: usize,
    /// A note and its words.
    pub words: Vec<(String, String)>,
}

/// What it takes to ask about notes with so many letters each.
pub fn effort(letters: impl Iterator<Item = usize>) -> Effort {
    let all: Vec<usize> = letters.map(|n| n.min(LETTERS) + ANSWER).collect();
    let questions = all.len().div_ceil(NOTES).min(QUESTIONS);
    let sent: usize = all.iter().take(questions * NOTES).sum();
    Effort { notes: all.len(), questions, tokens: (sent + questions * ASK.len()) / 4 }
}

/// The next step, as for the comparison: the same notes and answers always lead to the same one.
pub fn next(notes: &[Asked], said: &Said) -> Step<Named> {
    let mut secrets = Secrets::of(notes.iter().flat_map(texts));
    let (mut named, mut open) = (Named::default(), vec![]);
    for part in notes.chunks(NOTES).take(QUESTIONS) {
        let entries: Vec<Entry> = part.iter().filter_map(|n| Entry::of(n, &mut secrets)).collect();
        // One that cannot be shown stays as it is.
        let question = (!entries.is_empty()).then(|| request(ask(&entries, said.language)));
        match question {
            Some(q) => match said.answers.get(&q.id).and_then(|answer| rows(answer, "notes")) {
                Some(rows) => {
                    let words = rows.into_iter().filter_map(|row| take(part, &entries, row));
                    named.words.extend(words);
                }
                None if said.skipped.contains(&q.id) => {
                    named.missed += part.len();
                    continue;
                }
                None => {
                    open.push(q);
                    continue;
                }
            },
            None => {}
        }
        named.asked.extend(part.iter().map(|n| n.id.clone()));
    }
    if open.is_empty() {
        Step::Done(named)
    } else {
        Step::Ask { requests: open, more: 0 }
    }
}
/// All that a note says, with its secrets.
fn texts(note: &Asked) -> impl Iterator<Item = &str> {
    note.head.parts().into_iter().flatten().chain([&*note.text, &*note.title])
}
fn ask(entries: &[Entry], language: &str) -> String {
    let own = super::ask::language(language);
    let many = if own.is_empty() || own.to_lowercase().contains("english") {
        "Give 8 to 14 words in English for each note.".to_owned()
    } else {
        format!("Give 6 to 10 words in English and 4 to 8 words in {own} for each note.")
    };
    let mut out = ASK.replace("{how many}", &many) + "\n# The notes\n";
    for e in entries {
        let text: String = e.all.chars().take(LETTERS).collect();
        let more = if text.len() < e.all.len() { " …" } else { "" };
        out += &format!("\n[{}] {}{more}\n", e.id, text.trim().replace('\n', "\n    "));
    }
    out + "\nAnswer with the JSON object now."
}
/// The words for one note, as far as they add something to it.
fn take(notes: &[Asked], entries: &[Entry], row: Value) -> Option<(String, String)> {
    #[derive(Deserialize)]
    struct Row {
        id: String,
        words: Vec<String>,
    }
    let row: Row = serde_json::from_value(row).ok()?;
    let id = facts::named(entries.iter().map(|e| e.id), &row.id).map(|i| entries[i].id)?;
    let note = notes.iter().find(|n| n.id == id)?;
    // A password that somebody has guessed is in here, too.
    let own = apart(&texts(note).collect::<Vec<_>>().join(" "));
    let fine = |word: &&str| {
        // It has a number for a password, or something that looks like one.
        let known = word.contains("[SECRET") || has(word);
        !known && !own.contains(&apart(word))
    };
    let words: Vec<&str> =
        row.words.iter().flat_map(|w| w.split([',', ';', '\n'])).filter(fine).collect();
    Some((id.to_owned(), searched(&words.join(",")))).filter(|(_, words)| !words.is_empty())
}
/// Its words with a space around each, so that "art" is not in "start".
fn apart(text: &str) -> String {
    let text = plain(text);
    let words = text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty());
    words.fold(" ".to_owned(), |out, word| out + word + " ")
}
#[cfg(test)]
mod tests;
