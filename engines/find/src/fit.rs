//! How well the words of a search fit many names at once. Each word has to fit, in any order. A word
//! can leave letters out, like `sesslist` for `SessionList`, and when nothing fits, it can have a typo.
use fledgent_js::words::{fold, plain, Folded, Marks};
use frizbee::{CaseMatching, Config, Matcher, Matching, SortStrategy};
use rayon::prelude::*;
use std::{borrow::Cow, collections::BTreeMap};

/// More words than this say nothing new, and a long text can have come from the clipboard.
const WORDS: usize = 8;
const LETTERS: usize = 60;
/// So many names are compared in one go.
const PIECE: usize = 4096;
/// Below this share of the best score, the letters are only there by chance.
const LEAST: f32 = 0.66;
/// With a typo less is left of the word.
const LEAST_TYPO: f32 = 0.6;
/// From here on, a hit is what was meant. Below it, a word with a typo can be the better one.
const SURE: f32 = 0.8;
/// What is left of a hit when many of its letters stand alone in the middle of words.
const STRAY: f32 = 0.85;
/// How much it counts that a word is most of a name.
const WHOLE: f32 = 0.25;
/// What is left of a hit in one of the words that the user does not see, except in the first one.
const LATER: f32 = 0.95;

/// Texts in which a word can be, one for each thing.
pub struct Side<'a> {
    pub texts: Vec<Cow<'a, str>>,
    pub weight: f32,
    /// It is a name: a word can leave letters out, and one that is most of the name counts more.
    pub name: bool,
    /// Only the start of a word counts. The user does not see these texts, and would not understand
    /// why the middle of one was found. What stands first is the most likely one.
    start: bool,
}
impl<'a> Side<'a> {
    pub fn new(texts: impl Iterator<Item = &'a str>, weight: f32, name: bool) -> Self {
        Side { texts: texts.map(plain).collect(), weight, name, start: false }
    }
    pub fn from_start(self) -> Self {
        Side { start: true, ..self }
    }
}
struct Word {
    text: String,
    typos: u16,
}
pub struct Query {
    words: Vec<Word>,
}
/// How well the thing with this number fits. 1 is a good hit, and more is even better.
#[derive(Clone, Copy)]
pub struct Fit {
    pub at: u32,
    pub score: f32,
    /// Only when a letter of the search is taken for a typo.
    pub loose: bool,
}

fn config(word: &Word, name: bool, typos: bool) -> Config {
    let mut c = Config::default()
        .casing(CaseMatching::Ignore)
        .sort(SortStrategy::IndexAsc)
        .max_typos(Some(if typos { word.typos } else { 0 }))
        .matching(if name { Matching::Fuzzy } else { Matching::Substring });
    // Nobody types large letters in a search.
    c.scoring.matching_case_bonus = 0;
    c
}
impl Word {
    /// The most that it can get, apart from the bonus for a whole name.
    fn full(&self) -> f32 {
        (self.text.len() * 12 + 12) as f32
    }
    /// How much of a hit is left when its letters do not stand together. In a sentence or a path,
    /// they are easily found one here and one there. Whoever leaves some out means one word or two
    /// that stand side by side, or a part of each folder.
    fn holds(&self, text: &str, typos: bool) -> f32 {
        if text.to_lowercase().contains(&*self.text) {
            return 1.0;
        }
        let found =
            Matcher::new(&*self.text, &config(self, true, typos)).match_one_indices(text, 0);
        let mut places = found.filter(|_| text.is_ascii()).map(|m| m.indices).unwrap_or_default();
        places.sort_unstable();
        let missing = if typos { self.typos as usize } else { 0 };
        let (Some(from), Some(to)) = (places.first(), places.last()) else { return 0.0 };
        if places.len() + missing < self.text.len() {
            return 0.0;
        }
        let bytes = text.as_bytes();
        let part = &bytes[*from as usize..=*to as usize];
        let has = |c: u8| part.iter().filter(|b| **b == c).count();
        let begins = |i: &usize| *i == 0 || places[i - 1] + 1 != places[*i];
        let parts = (0..places.len()).filter(begins).count();
        let folders = !typos && (self.text.contains('/') || places.len() >= parts * 3);
        if has(b' ') > 1 || (has(b'/') > 0 && !folders) {
            return 0.0;
        }
        // The start of each word is easy to remember, and letters in the middle of one are not.
        let starts = |i: &usize| {
            let at = places[*i] as usize;
            at == 0
                || !bytes[at - 1].is_ascii_alphanumeric()
                || (bytes[at].is_ascii_uppercase() && !bytes[at - 1].is_ascii_uppercase())
        };
        let stray = (0..places.len()).filter(|i| begins(i) && !starts(i)).count();
        if stray * 3 > places.len() {
            STRAY
        } else {
            1.0
        }
    }
    /// How well it fits some of the texts, by their place in `some`.
    fn rate(&self, sides: &[Side], some: &[u32], typos: bool) -> Vec<f32> {
        let mut best = vec![0.0f32; some.len()];
        for side in sides {
            let texts: Vec<&str> = some.iter().map(|i| &*side.texts[*i as usize]).collect();
            let mut matcher = Matcher::new(&*self.text, &config(self, side.name, typos));
            for m in matcher.match_list(&texts) {
                let (at, share) = (m.index as usize, (m.score as f32 / self.full()).min(1.0));
                if share < if typos { LEAST_TYPO } else { LEAST } {
                    continue;
                }
                let holds = match (side.start, side.name) {
                    (true, _) => begins(&texts[at].to_lowercase(), &self.text),
                    (_, true) => self.holds(texts[at], typos),
                    _ => 1.0,
                };
                if holds == 0.0 {
                    continue;
                }
                let whole = match side.name {
                    true => (self.text.len() as f32 / texts[at].len() as f32).min(1.0) * WHOLE,
                    false => 0.0,
                };
                best[at] = best[at].max((share + whole) * holds * side.weight);
            }
        }
        best
    }
}
impl Query {
    pub fn new(text: &str) -> Option<Self> {
        let word = |w: &str| {
            let text: String = w.chars().take(LETTERS).collect();
            let typos = match text.chars().count() {
                0..=3 => 0,
                4..=7 => 1,
                _ => 2,
            };
            Word { text, typos }
        };
        let all = fold(text).replace('\\', "/");
        let words: Vec<Word> = all.split_whitespace().take(WORDS).map(word).collect();
        (!words.is_empty()).then_some(Query { words })
    }
    /// Whether a text has all words as they are.
    pub fn is_in(&self, text: &str) -> bool {
        let text = fold(text);
        self.words.iter().all(|w| text.contains(&w.text))
    }
    /// Whether a word says this, such as the kind of a file.
    pub fn says(&self, text: &str) -> bool {
        self.words.iter().any(|w| w.text.ends_with(text))
    }
    /// All that fit, in the order of the texts.
    pub fn fits(&self, sides: &[Side]) -> Vec<Fit> {
        let exact = self.run(sides, false);
        if sure(&exact) || self.words.iter().all(|w| w.typos == 0) {
            return exact;
        }
        let mut all: BTreeMap<u32, Fit> =
            self.run(sides, true).into_iter().map(|x| (x.at, x)).collect();
        for x in exact {
            let old = all.get(&x.at).map_or(0.0, |old| old.score);
            all.insert(x.at, Fit { score: old.max(x.score), ..x });
        }
        all.into_values().collect()
    }
    fn run(&self, sides: &[Side], typos: bool) -> Vec<Fit> {
        let all: Vec<u32> = (0..sides[0].texts.len() as u32).collect();
        let share = self.words.len() as f32;
        let piece = |some: &[u32]| {
            let mut left: Vec<(u32, f32)> = some.iter().map(|i| (*i, 0.0)).collect();
            for word in &self.words {
                let some: Vec<u32> = left.iter().map(|x| x.0).collect();
                let rates = word.rate(sides, &some, typos);
                let both = left.into_iter().zip(rates).filter(|(_, r)| *r > 0.0);
                left = both.map(|((i, n), r)| (i, n + r)).collect();
                if left.is_empty() {
                    break;
                }
            }
            let fit = move |(at, sum)| Fit { at, score: sum / share, loose: typos };
            left.into_iter().map(fit)
        };
        all.par_chunks(PIECE).flat_map_iter(piece).collect()
    }
    /// The letters of a text that a search has found.
    pub fn marks(&self, text: &str, name: bool) -> Marks {
        let (folded, bare) = (Folded::new(text), plain(text));
        let mut parts = Vec::new();
        for word in &self.words {
            if let Some(at) = folded.text.find(&*word.text) {
                // The start of a word is more likely meant than its middle.
                let starts = |i: &usize| {
                    let before = folded.text[..*i].chars().next_back();
                    before.is_none_or(|c| !c.is_alphanumeric())
                };
                let all = || folded.text.match_indices(&*word.text).map(|(i, _)| i);
                let at = all().find(starts).unwrap_or(at);
                parts.push((at, at + word.text.len()));
                continue;
            }
            // The places of other letters are not told in bytes.
            if !name || !bare.is_ascii() {
                continue;
            }
            let found = [false, true].into_iter().find_map(|typos| {
                Matcher::new(&*word.text, &config(word, true, typos)).match_one_indices(&*bare, 0)
            });
            let places = found.map(|m| m.indices).unwrap_or_default();
            parts.extend(places.into_iter().map(|i| (i as usize, i as usize + 1)));
        }
        folded.marks(text, parts)
    }
}

/// How much of a hit is left: only a word that begins with this counts, and the first one the most.
fn begins(text: &str, word: &str) -> f32 {
    let mut starts =
        text.match_indices(word).filter(|(at, _)| !text[..*at].ends_with(char::is_alphanumeric));
    match starts.next() {
        Some((0, _)) => 1.0,
        Some(_) => LATER,
        None => 0.0,
    }
}
fn sure(all: &[Fit]) -> bool {
    all.iter().any(|x| !x.loose && x.score >= SURE)
}
/// Whoever has found something does not look for something that is written differently.
pub fn settle(all: &mut Vec<Fit>) {
    if sure(all) {
        all.retain(|x| !x.loose);
    }
}
/// The best ones, the best first. Those that are equal keep the order that `near` gives them.
pub fn best<K: Ord>(mut all: Vec<Fit>, count: usize, near: impl Fn(u32) -> K) -> Vec<Fit> {
    let order =
        |a: &Fit, b: &Fit| b.score.total_cmp(&a.score).then_with(|| near(a.at).cmp(&near(b.at)));
    if all.len() > count && count > 0 {
        all.select_nth_unstable_by(count - 1, order);
        all.truncate(count);
    }
    all.sort_unstable_by(order);
    all.truncate(count);
    all
}

#[cfg(test)]
mod tests {
    use super::*;
    fn find<'a>(names: &[&'a str], text: &str) -> Vec<&'a str> {
        let side = [Side::new(names.iter().copied(), 1.0, true)];
        let fits = Query::new(text).map(|q| q.fits(&side)).unwrap_or_default();
        best(fits, 9, |i| i).into_iter().map(|x| names[x.at as usize]).collect()
    }
    #[test]
    fn words_come_in_any_order_and_can_leave_letters_out() {
        let names = ["SessionList.tsx", "session.rs", "Sessions of today", "list.ts", "Slot.tsx"];
        assert_eq!(find(&names, "sesslist"), ["SessionList.tsx"]);
        assert_eq!(find(&names, "list session"), ["SessionList.tsx"]);
        assert_eq!(find(&names, "session")[0], "session.rs", "most of the name");
        assert_eq!(find(&names, "list")[0], "list.ts");
        assert_eq!(find(&names, "xyz"), Vec::<&str>::new());
        assert_eq!(find(&names, "  "), Vec::<&str>::new());
    }
    #[test]
    fn a_typo_counts_only_when_nothing_fits() {
        let names = ["PERFORMANCE.md", "Performer.ts", "daylight.ts", "search.ts"];
        assert_eq!(find(&names, "preformance"), ["PERFORMANCE.md"]);
        assert_eq!(find(&names, "daylihgt"), ["daylight.ts"]);
        assert_eq!(find(&names, "performance"), ["PERFORMANCE.md"]);
        assert_eq!(find(&names, "xyz"), Vec::<&str>::new(), "too short for a typo");
    }
    #[test]
    fn a_typo_is_better_than_letters_by_chance() {
        let names = ["docs/sports-current.html", "lang/en/street.js"];
        assert_eq!(find(&names, "strret en")[0], "lang/en/street.js");
    }
    #[test]
    fn letters_from_many_folders_do_not_count() {
        let names =
            ["ui/src/apps/PartList.tsx", "engines/find/src/fit.rs", "engines/wait/rust.toml"];
        assert_eq!(find(&names, "sesslist"), Vec::<&str>::new());
        assert_eq!(find(&names, "walrus"), Vec::<&str>::new());
        assert_eq!(find(&names, "engn/fit"), ["engines/find/src/fit.rs"], "typed as a path");
        assert_eq!(find(&names, "engfindfit"), ["engines/find/src/fit.rs"], "a part of each");
    }
    #[test]
    fn accents_do_not_matter_and_letters_by_chance_do_not_count() {
        let names = ["Sửa trang Đăng nhập", "Ghi nhớ", "my early morning on the moon"];
        assert_eq!(find(&names, "dang nhap"), ["Sửa trang Đăng nhập"]);
        assert_eq!(find(&names, "đăng"), ["Sửa trang Đăng nhập"]);
        assert_eq!(find(&names, "memo"), Vec::<&str>::new());
        assert_eq!(find(&["New session", "Now some session"], "newses"), ["New session"]);
    }
    #[test]
    fn marks_show_what_was_found() {
        let marks = |q: &str, text: &str| {
            let units: Vec<u16> = text.encode_utf16().collect();
            let part = |(a, b): (usize, usize)| String::from_utf16(&units[a..b]).unwrap();
            Query::new(q).unwrap().marks(text, true).into_iter().map(part).collect::<Vec<_>>()
        };
        assert_eq!(marks("nhap dang", "Sửa Đăng nhập"), ["Đăng", "nhập"]);
        assert_eq!(marks("sesslist", "SessionList.tsx"), ["Sess", "List"]);
        assert_eq!(marks("list", "mylist list"), ["list"]);
        assert_eq!(marks("nhập", "🎉 nhap 🎉"), ["nhap"]);
        assert!(marks("ab", "🎉 a b").is_empty());
    }
}
